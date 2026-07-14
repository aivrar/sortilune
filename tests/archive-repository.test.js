import assert from 'node:assert/strict';
import test from 'node:test';
import { ArchiveRepository } from '../src/archive/repository.ts';

class MemoryArchiveTransport {
  files = new Map();
  batches = [];

  async writeBatch(files) {
    if (files.some((file) => this.files.has(file.rel))) throw new Error('archive destination already exists');
    this.batches.push(files);
    for (const file of files) this.files.set(file.rel, Uint8Array.from(file.bytes));
    return files.map((file) => file.rel);
  }

  async writeBytes(rel, bytes) {
    this.files.set(rel, Uint8Array.from(bytes));
    return rel;
  }

  async readText(path) {
    const bytes = this.files.get(path);
    return bytes ? new TextDecoder().decode(bytes) : null;
  }

  async listDir(path) {
    const prefix = `${path}/`;
    return [...this.files.keys()]
      .filter((candidate) => candidate.startsWith(prefix) && !candidate.slice(prefix.length).includes('/'))
      .map((candidate) => ({ name: candidate.slice(prefix.length), isFile: true }));
  }

  async isAvailable() { return true; }
  async revealArchive() { return 'memory/archive'; }
}

test('repository writes a validated record and its asset in one batch', async () => {
  const transport = new MemoryArchiveTransport();
  const repository = new ArchiveRepository(transport);
  const saved = await repository.save({
    chamber: 'canvas',
    type: 'canvas-work',
    createdAt: '2026-07-10T12:00:00.000Z',
    summary: 'A fixture canvas',
    payload: { title: 'Cafe\u0301', source_result_id: 'legacy-short-id' },
    provenance: {
      source_id: 'system',
      source_name: 'System CSPRNG',
      fetched_at: '2026-07-10T12:00:00.000Z',
      raw: '00ff',
    },
    assets: [{
      role: 'artwork',
      mediaType: 'image/svg+xml',
      extension: 'svg',
      content: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      width: 1600,
      height: 1000,
    }],
  });

  assert.equal(transport.batches.length, 1);
  assert.equal(transport.batches[0].length, 2);
  assert.match(saved.path, /^archive\/canvas\/2026-07-10T12-00-00-000Z__canvas-work_[0-9a-f-]+\.json$/);
  assert.equal(saved.record.schema_version, 1);
  assert.equal(saved.record.payload.title, 'Cafe\u0301', 'repository must not normalize already-stored user text');
  assert.equal(saved.record.assets.length, 1);
  assert.match(saved.record.assets[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(saved.record.assets[0].path.endsWith('.svg'), true);
  assert.equal(saved.record.provenance[0].source.kind, 'system');
});

test('repository rejects invalid drafts before invoking the transport', async () => {
  const transport = new MemoryArchiveTransport();
  const repository = new ArchiveRepository(transport);
  await assert.rejects(() => repository.save({
    chamber: 'oracle',
    type: 'Bad Type',
    summary: 'bad',
    payload: {},
  }), /identifier/);
  await assert.rejects(() => repository.save({
    chamber: 'canvas',
    type: 'canvas-work',
    summary: 'bad asset',
    payload: {},
    assets: [{ role: 'art', mediaType: 'image/png', extension: 'svg', content: '<svg/>' }],
  }), /does not match/);
  await assert.rejects(() => repository.save({
    chamber: 'oracle',
    type: 'too-many-assets',
    summary: 'too many assets',
    payload: {},
    assets: Array.from({ length: 64 }, (_, index) => ({
      role: `asset-${index}`,
      mediaType: 'image/svg+xml',
      extension: 'svg',
      content: '<svg/>',
    })),
  }), /at most 63 assets/);
  assert.equal(transport.batches.length, 0);
});

test('repository pins imported pack identity and selected content snapshot', async () => {
  const transport = new MemoryArchiveTransport();
  const repository = new ArchiveRepository(transport);
  const pack = {
    id: 'example.small-oracles',
    version: '1.0.0',
    digest: 'a'.repeat(64),
    item_id: 'threshold',
    content_snapshot: { id: 'threshold', name: 'Threshold', meaning: 'A frozen meaning.' },
  };
  const saved = await repository.save({
    chamber: 'oracle', type: 'oracle-draw', summary: 'Pinned custom card',
    payload: { card: 'Threshold' }, pack,
  });
  assert.deepEqual(saved.record.pack, pack);
  const loaded = await repository.readPath(saved.path);
  assert.equal(loaded.status, 'ok');
  assert.deepEqual(loaded.record.pack, pack);

  await assert.rejects(() => repository.save({
    chamber: 'oracle', type: 'oracle-draw', summary: 'Bad pack version', payload: {},
    pack: { ...pack, version: 'v1' },
  }), /archive record is invalid/);
});

test('repository returns malformed files as recoverable errors without mutation', async () => {
  const transport = new MemoryArchiveTransport();
  transport.files.set('archive/oracle/broken.json', new TextEncoder().encode('{broken'));
  transport.files.set('archive/diary/2024-01-01.md', new TextEncoder().encode('Legacy diary bytes'));
  const before = new Map([...transport.files].map(([path, bytes]) => [path, Uint8Array.from(bytes)]));
  const repository = new ArchiveRepository(transport);

  const items = await repository.list();
  const broken = items.find((item) => item.path.endsWith('broken.json'));
  const diary = items.find((item) => item.path.endsWith('.md'));
  assert.equal(broken.status, 'error');
  assert.match(broken.error, /JSON/);
  assert.equal(diary.status, 'ok');
  assert.equal(diary.legacy, true);
  assert.match(diary.id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual([...transport.files], [...before]);
});

test('repository treats a malformed directory adapter response as empty', async () => {
  const transport = new MemoryArchiveTransport();
  transport.listDir = async () => undefined;
  const repository = new ArchiveRepository(transport);
  assert.deepEqual(await repository.list(), []);
});

test('logical-key saves overwrite one stable versioned record for Diary autosave', async () => {
  const transport = new MemoryArchiveTransport();
  const repository = new ArchiveRepository(transport);
  const base = {
    chamber: 'diary',
    type: 'diary-entry',
    createdAt: '2026-07-10T12:00:00.000Z',
    summary: 'Diary fixture',
    logicalKey: '2026-07-10',
  };
  const first = await repository.save({ ...base, payload: { body: 'first' } });
  const second = await repository.save({ ...base, payload: { body: 'second' } });
  assert.equal(first.path, second.path);
  assert.equal(first.record.id, second.record.id);
  assert.equal(transport.files.size, 1);
  const bytes = transport.files.get(second.path);
  assert.equal(new TextDecoder().decode(bytes), `${JSON.stringify(second.record, null, 2)}\n`);
});

test('every current chamber saves and reloads through the versioned repository contract', async () => {
  const transport = new MemoryArchiveTransport();
  const repository = new ArchiveRepository(transport);
  const chambers = ['today', 'oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon', 'lottery'];
  for (const chamber of chambers) {
    await repository.save({
      chamber,
      type: `${chamber}-fixture`,
      createdAt: '2026-07-10T12:00:00.000Z',
      summary: `${chamber} round-trip`,
      payload: { chamber, marker: `payload-${chamber}` },
    });
  }

  const items = await repository.list();
  assert.equal(items.length, chambers.length);
  for (const chamber of chambers) {
    const item = items.find((candidate) => candidate.chamber === chamber);
    assert.equal(item.status, 'ok');
    assert.equal(item.legacy, false);
    assert.equal(item.record.schema, 'sortilune.archive-record');
    assert.deepEqual(item.payload, { chamber, marker: `payload-${chamber}` });
  }
});
