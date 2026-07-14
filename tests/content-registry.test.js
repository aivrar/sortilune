import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { ContentRegistry } from '../src/packs/content-registry.ts';
import { PackRepository } from '../src/packs/repository.ts';

class MemoryTransport {
  registry = null;
  content = new Map();
  selected = [];
  available() { return true; }
  async selectPackFile() { return this.selected.shift() ?? null; }
  async readRegistry() { return this.registry; }
  async writeRegistry(json) { this.registry = json; return 'packs/registry.json'; }
  async readContent(key) { return this.content.get(key) ?? null; }
  async writeContent(key, json) { this.content.set(key, json); return key; }
  async deleteContent(key) { return this.content.delete(key); }
  async exportPackFile() { return null; }
}

async function install(repository, transport, filename) {
  const json = await readFile(path.join(process.cwd(), 'docs', 'packs', 'examples', filename), 'utf8');
  transport.selected.push({ source_name: filename, json_text: json, bytes: json.length });
  return repository.importFromDialog();
}

test('built-in content is exposed through the read-only registry contract', async () => {
  const repository = new PackRepository(new MemoryTransport());
  const registry = new ContentRegistry(repository);
  const decks = registry.oracleDecks();
  assert.deepEqual(decks.map((deck) => [deck.id, deck.count]), [['tarot', 78], ['i-ching', 64], ['runes', 24], ['cosmic', 36]]);
  assert.equal((await decks[3].load()).length, 36);
  const libraries = registry.constraintLibraries();
  assert.deepEqual(libraries.map((library) => library.id), ['creative', 'behavioral', 'perceptual', 'linguistic', 'whimsical']);
  assert.equal((await libraries[0].load())[0].category, 'creative');
  const diary = await registry.diaryLibraries()[0].load();
  assert.equal(diary.prompts.length, 206);
  assert.equal(diary.words.length, 658);
  assert.equal(registry.canvasPalettes()[0].colors.length, 8);
  registry.dispose();
});

test('effective imported content appears in every supported registry view', async () => {
  const transport = new MemoryTransport();
  const repository = new PackRepository(transport);
  const registry = new ContentRegistry(repository);
  await repository.load();
  await install(repository, transport, 'small-oracles.sortilune-pack.json');
  await install(repository, transport, 'gentle-constraints.sortilune-pack.json');
  await install(repository, transport, 'evening-pages.sortilune-pack.json');
  await install(repository, transport, 'everyday-picks.sortilune-pack.json');
  await install(repository, transport, 'observatory-palettes.sortilune-pack.json');

  const customDeck = registry.oracleDecks().find((deck) => deck.source.type === 'pack');
  assert.equal(customDeck.count, 3);
  assert.equal(customDeck.label, 'Small Oracles 1.0.0');
  assert.equal((await customDeck.load())[0].name, 'Threshold');
  const customConstraints = registry.constraintLibraries().find((library) => library.source.type === 'pack');
  assert.equal((await customConstraints.load()).length, 3);
  const customDiary = registry.diaryLibraries().find((library) => library.source.type === 'pack');
  assert.equal((await customDiary.load()).prompts[0].id, 'unexpected-detail');
  assert.equal(registry.lotteryPresets('wheel')[0].items.length, 4);
  assert.equal(registry.canvasPalettes().find((palette) => palette.source.type === 'pack').colors[0], '#152238');

  const reference = registry.reference(customDeck.source, 'threshold', (await customDeck.load())[0]);
  assert.equal(reference.id, 'example.small-oracles');
  assert.equal(reference.version, '1.0.0');
  assert.match(reference.digest, /^[0-9a-f]{64}$/);
  assert.equal(reference.content_snapshot.name, 'Threshold');
  registry.dispose();
});

test('disabled and invalid packs disappear without mutating completed snapshots', async () => {
  const transport = new MemoryTransport();
  const repository = new PackRepository(transport);
  const registry = new ContentRegistry(repository);
  await repository.load();
  const installed = await install(repository, transport, 'small-oracles.sortilune-pack.json');
  const deck = registry.oracleDecks().find((item) => item.source.type === 'pack');
  const selected = (await deck.load())[0];
  const pinned = registry.reference(deck.source, selected.id, selected);
  await repository.setEnabled(installed.pack.pack_id, installed.pack.version, false);
  assert.equal(registry.oracleDecks().some((item) => item.source.type === 'pack'), false);
  assert.equal(pinned.content_snapshot.name, 'Threshold');
  registry.dispose();
});
