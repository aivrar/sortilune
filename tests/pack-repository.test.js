import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { PackRepository } from '../src/packs/repository.ts';

class MemoryPackTransport {
  registry = null;
  content = new Map();
  selected = [];
  exports = [];
  availableValue = true;
  failRegistryWrite = false;
  failContentDelete = false;

  available() { return this.availableValue; }
  async selectPackFile() { return this.selected.shift() ?? null; }
  async readRegistry() { return this.registry; }
  async writeRegistry(json) {
    if (this.failRegistryWrite) throw new Error('injected registry write failure');
    this.registry = json;
    return 'packs/registry.json';
  }
  async readContent(key) { return this.content.get(key) ?? null; }
  async writeContent(key, json) {
    const existing = this.content.get(key);
    if (existing != null && existing !== json) throw new Error('content conflict');
    this.content.set(key, json);
    return `packs/content/${key}.json`;
  }
  async deleteContent(key) {
    if (this.failContentDelete) throw new Error('injected content delete failure');
    return this.content.delete(key);
  }
  async exportPackFile(name, json) { this.exports.push({ name, json }); return `C:\\Temp\\${name}.sortilune-pack.json`; }
}

async function fixture(name) {
  const json = await readFile(path.join(process.cwd(), 'docs', 'packs', 'examples', name), 'utf8');
  return { source_name: name, json_text: json, bytes: Buffer.byteLength(json) };
}

test('repository imports, reloads, disables, enables, and uninstalls a pack', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  transport.selected.push(await fixture('small-oracles.sortilune-pack.json'));
  const installed = await repository.importFromDialog();
  assert.equal(installed.status, 'installed');
  assert.equal(installed.effective, true);
  assert.equal(transport.content.size, 1);
  assert.equal(JSON.parse(transport.registry).entries.length, 1);

  await repository.setEnabled(installed.pack.pack_id, installed.pack.version, false);
  assert.equal(repository.snapshot.versions[0].status, 'disabled');
  await repository.setEnabled(installed.pack.pack_id, installed.pack.version, true);
  assert.equal(repository.snapshot.versions[0].status, 'installed');

  const reloaded = new PackRepository(transport);
  await reloaded.load();
  assert.equal(reloaded.snapshot.versions[0].pack.content.cards.length, 3);
  await reloaded.uninstall(installed.pack.pack_id, installed.pack.version);
  assert.equal(reloaded.snapshot.versions.length, 0);
  assert.equal(transport.content.size, 0);
});

test('uninstall refreshes repository state when unused content cleanup fails', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  transport.selected.push(await fixture('small-oracles.sortilune-pack.json'));
  const installed = await repository.importFromDialog();
  transport.failContentDelete = true;

  await assert.rejects(
    () => repository.uninstall(installed.pack.pack_id, installed.pack.version),
    /was uninstalled.*could not be removed/u,
  );
  assert.equal(repository.snapshot.versions.length, 0);
  assert.equal(JSON.parse(transport.registry).entries.length, 0);
  assert.equal(transport.content.size, 1);
});

test('repository is idempotent but rejects changed content at the same version', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  const selected = await fixture('gentle-constraints.sortilune-pack.json');
  transport.selected.push(selected, selected);
  await repository.importFromDialog();
  await repository.importFromDialog();
  assert.equal(repository.snapshot.versions.length, 1);
  const changed = JSON.stringify({ ...JSON.parse(selected.json_text), name: 'Changed without a version bump' });
  transport.selected.push({ ...selected, json_text: changed });
  await assert.rejects(() => repository.importFromDialog(), /different content/);
  assert.equal(repository.snapshot.versions.length, 1);
});

test('side-by-side versions expose a local update state', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  const first = await fixture('small-oracles.sortilune-pack.json');
  const nextObject = { ...JSON.parse(first.json_text), version: '1.1.0', name: 'Small Oracles' };
  transport.selected.push(first, { ...first, source_name: 'small-oracles-1.1.0.sortilune-pack.json', json_text: JSON.stringify(nextObject) });
  await repository.importFromDialog();
  await repository.importFromDialog();
  const old = repository.snapshot.versions.find((item) => item.pack.version === '1.0.0');
  const next = repository.snapshot.versions.find((item) => item.pack.version === '1.1.0');
  assert.equal(old.status, 'update-available');
  assert.equal(next.status, 'installed');
});

test('missing and disabled exact dependencies make a pack ineffective', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  const dependency = await fixture('gentle-constraints.sortilune-pack.json');
  const dependentObject = {
    ...JSON.parse(dependency.json_text),
    pack_id: 'example.dependent',
    version: '2.0.0',
    name: 'Dependent constraints',
    dependencies: [{ pack_id: 'example.gentle-constraints', version: '1.0.0' }],
  };
  transport.selected.push({ ...dependency, source_name: 'dependent.sortilune-pack.json', json_text: JSON.stringify(dependentObject) });
  await repository.importFromDialog();
  assert.equal(repository.snapshot.versions[0].status, 'missing-dependency');
  transport.selected.push(dependency);
  await repository.importFromDialog();
  assert.equal(repository.snapshot.versions.find((item) => item.pack.pack_id === 'example.dependent').status, 'installed');
  await repository.setEnabled('example.gentle-constraints', '1.0.0', false);
  assert.equal(repository.snapshot.versions.find((item) => item.pack.pack_id === 'example.dependent').status, 'missing-dependency');
});

test('an ineffective dependency propagates through the complete local dependency chain', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  const fixturePack = await fixture('gentle-constraints.sortilune-pack.json');
  const middle = {
    ...JSON.parse(fixturePack.json_text),
    pack_id: 'example.middle',
    name: 'Middle dependency',
    dependencies: [{ pack_id: 'example.missing-root', version: '1.0.0' }],
  };
  const leaf = {
    ...JSON.parse(fixturePack.json_text),
    pack_id: 'example.leaf',
    name: 'Leaf dependency',
    dependencies: [{ pack_id: 'example.middle', version: '1.0.0' }],
  };
  transport.selected.push(
    { ...fixturePack, source_name: 'middle.sortilune-pack.json', json_text: JSON.stringify(middle) },
    { ...fixturePack, source_name: 'leaf.sortilune-pack.json', json_text: JSON.stringify(leaf) },
  );
  await repository.importFromDialog();
  await repository.importFromDialog();
  assert.equal(repository.snapshot.versions.find((item) => item.pack.pack_id === 'example.middle').status, 'missing-dependency');
  assert.equal(repository.snapshot.versions.find((item) => item.pack.pack_id === 'example.leaf').status, 'missing-dependency');
  assert.equal(repository.snapshot.versions.find((item) => item.pack.pack_id === 'example.leaf').effective, false);
});

test('integrity mismatch is visible and registry corruption is preserved', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  transport.selected.push(await fixture('evening-pages.sortilune-pack.json'));
  const installed = await repository.importFromDialog();
  transport.content.set(installed.storage_key, '{}');
  await repository.recheck();
  assert.equal(repository.snapshot.versions[0].status, 'invalid');
  assert.match(repository.snapshot.versions[0].errors[0], /digest/);

  const before = transport.registry;
  transport.registry = '{broken';
  await repository.load();
  assert.match(repository.snapshot.registry_error, /unreadable/);
  await assert.rejects(() => repository.setEnabled('x', '1.0.0', true), /unreadable/);
  assert.equal(transport.registry, '{broken');
  assert.notEqual(before, transport.registry);
});

test('failed registry commit rolls back newly written content', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  await repository.load();
  transport.failRegistryWrite = true;
  transport.selected.push(await fixture('observatory-palettes.sortilune-pack.json'));
  await assert.rejects(() => repository.importFromDialog(), /injected/);
  assert.equal(transport.content.size, 0);
  assert.equal(transport.registry, null);
});

test('starter export is a complete re-importable local pack', async () => {
  const transport = new MemoryPackTransport();
  const repository = new PackRepository(transport);
  const pathResult = await repository.exportStarter({
    kind: 'lottery-presets',
    name: 'Lunch options',
    content: { presets: [{ id: 'lunch-options', name: 'Lunch options', tool: 'wheel', items: ['Soup', 'Salad'] }] },
  });
  assert.match(pathResult, /lunch-options/);
  const exported = JSON.parse(transport.exports[0].json);
  assert.equal(exported.schema, 'sortilune.pack');
  assert.equal(exported.license.type, 'custom');
  transport.selected.push({ source_name: 'lunch.sortilune-pack.json', json_text: transport.exports[0].json, bytes: transport.exports[0].json.length });
  await repository.load();
  const installed = await repository.importFromDialog();
  assert.equal(installed.pack.content.presets[0].items[0], 'Soup');
});
