import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHIVE_CACHE_PATH, ArchiveCacheRepository } from '../src/archive/cache.ts';

const validRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  chamber: 'oracle',
  type: 'oracle-draw',
  at: '2026-07-13T12:00:00.000Z',
  summary: 'The Moon',
  path: 'archive/oracle/moon.json',
  favorite: false,
  hidden: false,
  tags: ['moon'],
  collections: [],
  relation_ids: [],
  relation_kinds: [],
};

class MemoryCacheTransport {
  text = null;

  async readText(path) {
    assert.equal(path, ARCHIVE_CACHE_PATH);
    return this.text;
  }

  async writeArchiveCache(name, bytes) {
    assert.equal(name, 'archive-index-v1.json');
    this.text = new TextDecoder().decode(bytes);
    return ARCHIVE_CACHE_PATH;
  }

  async clearArchiveCache() {
    this.text = null;
    return 1;
  }
}

function snapshot(record = validRecord) {
  return {
    schema: 'sortilune.archive-index-cache',
    schema_version: 1,
    generated_at: '2026-07-13T12:00:00.000Z',
    source_count: 1,
    records: [record],
  };
}

test('cache accepts a bounded compact snapshot and returns a defensive clone', async () => {
  const transport = new MemoryCacheTransport();
  transport.text = JSON.stringify(snapshot());
  const repository = new ArchiveCacheRepository(transport);
  const loaded = await repository.load();
  assert.deepEqual(loaded, snapshot());
  loaded.records[0].summary = 'mutated';
  assert.equal((await repository.load()).records[0].summary, 'The Moon');
});

test('cache discards unknown, private, and incorrectly typed compact fields', async () => {
  const transport = new MemoryCacheTransport();
  const repository = new ArchiveCacheRepository(transport);
  for (const record of [
    { ...validRecord, unknown: true },
    { ...validRecord, private_search_text: 'never persist this' },
    { ...validRecord, favorite: 'yes' },
    { ...validRecord, path: 'archive/../outside.json' },
    { ...validRecord, at: 'not-a-date' },
  ]) {
    transport.text = JSON.stringify(snapshot(record));
    assert.equal(await repository.load(), null);
  }
});

test('cache save strips in-memory private search material before transport', async () => {
  const transport = new MemoryCacheTransport();
  const repository = new ArchiveCacheRepository(transport);
  await repository.save([{ ...validRecord, private_search_text: 'diary secret' }], 1);
  assert.doesNotMatch(transport.text, /diary secret|private_search_text/u);
  assert.equal((await repository.load()).records.length, 1);
});
