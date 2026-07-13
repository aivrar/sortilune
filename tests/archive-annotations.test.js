import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANNOTATION_PATH,
  ArchiveAnnotationRepository,
  emptyAnnotationStore,
} from '../src/archive/annotations.ts';

const RECORD_ID = '11111111-1111-4111-8111-111111111111';

class MemoryAnnotationTransport {
  text = null;
  writes = [];

  async readText(path) {
    assert.equal(path, ANNOTATION_PATH);
    return this.text;
  }

  async writeArchiveAnnotations(bytes) {
    const text = new TextDecoder().decode(bytes);
    JSON.parse(text);
    this.writes.push(text);
    this.text = text;
    return ANNOTATION_PATH;
  }
}

test('annotation repository creates, validates, and round-trips record metadata', async () => {
  const transport = new MemoryAnnotationTransport();
  const repository = new ArchiveAnnotationRepository(transport);
  const empty = await repository.load();
  assert.deepEqual(empty.records, {});

  const saved = await repository.update(RECORD_ID, {
    title: '  Caf\u0065\u0301 moon  ',
    tags: [' lunar ', 'lunar', 'x'.repeat(80), `x${'x'.repeat(79)}`],
    favorite: true,
  });
  assert.equal(saved.records[RECORD_ID].title, 'Café moon');
  assert.deepEqual(saved.records[RECORD_ID].tags, ['lunar', 'x'.repeat(64)]);
  assert.equal(saved.records[RECORD_ID].favorite, true);
  assert.equal(transport.writes.length, 1);
  assert.deepEqual(await repository.load(), saved);
});

test('annotation mutations serialize so concurrent patches cannot lose data', async () => {
  const transport = new MemoryAnnotationTransport();
  const repository = new ArchiveAnnotationRepository(transport);
  await Promise.all([
    repository.update(RECORD_ID, { favorite: true }),
    repository.update(RECORD_ID, { tags: ['kept'] }),
  ]);
  const stored = await repository.load();
  assert.equal(stored.records[RECORD_ID].favorite, true);
  assert.deepEqual(stored.records[RECORD_ID].tags, ['kept']);
});

test('new collection creation and record assignment use one atomic store write', async () => {
  const transport = new MemoryAnnotationTransport();
  const repository = new ArchiveAnnotationRepository(transport);
  const result = await repository.updateWithNewCollection(RECORD_ID, { tags: ['kept'] }, 'Night signals');
  assert.equal(transport.writes.length, 1);
  assert.equal(result.collection.name, 'Night signals');
  assert.deepEqual(result.store.records[RECORD_ID].collections, [result.collection.id]);
  assert.equal(result.store.collections[result.collection.id].name, 'Night signals');
});

test('corrupt annotations fail visibly and are never overwritten during load', async () => {
  const transport = new MemoryAnnotationTransport();
  transport.text = '{broken';
  const repository = new ArchiveAnnotationRepository(transport);
  await assert.rejects(() => repository.load(), /not valid JSON/);
  assert.equal(transport.writes.length, 0);

  transport.text = JSON.stringify({ ...emptyAnnotationStore(), unknown: true });
  await assert.rejects(() => repository.load(), /failed validation/);
  assert.equal(transport.writes.length, 0);
});

test('annotation schema rejects invalid record IDs before transport write', async () => {
  const transport = new MemoryAnnotationTransport();
  const repository = new ArchiveAnnotationRepository(transport);
  await assert.rejects(() => repository.update('not-an-id', { favorite: true }), /failed validation/);
  assert.equal(transport.writes.length, 0);
});
