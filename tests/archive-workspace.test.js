import assert from 'node:assert/strict';
import test from 'node:test';
import { ArchiveAnnotationRepository } from '../src/archive/annotations.ts';
import { ArchiveCacheRepository } from '../src/archive/cache.ts';
import { CompactArchiveIndex } from '../src/archive/compact-index.ts';
import { ArchiveRepository } from '../src/archive/repository.ts';
import { ArchiveWorkspace, safePayloadSearchText } from '../src/archive/workspace.ts';
import { normalizeArchiveWatchPath } from '../src/lib/fs.ts';

class MemoryArchiveTransport {
  files = new Map();

  async writeBatch(files) {
    for (const file of files) {
      if (this.files.has(file.rel)) throw new Error('archive destination already exists');
      this.files.set(file.rel, Uint8Array.from(file.bytes));
    }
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

  async exists(path) { return this.files.has(path); }
  async isAvailable() { return true; }
  async revealArchive() { return 'memory/archive'; }
}

class MemoryAnnotationTransport {
  text = null;
  async readText() { return this.text; }
  async writeArchiveAnnotations(bytes) {
    this.text = new TextDecoder().decode(bytes);
    return 'archive/_sortilune/annotations.json';
  }
}

class MemoryCacheTransport {
  text = null;
  clears = 0;
  writeError = null;
  async readText() { return this.text; }
  async writeArchiveCache(name, bytes) {
    assert.equal(name, 'archive-index-v1.json');
    if (this.writeError) throw this.writeError;
    this.text = new TextDecoder().decode(bytes);
    return `archive/_sortilune/cache/${name}`;
  }
  async clearArchiveCache() { this.text = null; this.clears += 1; return 1; }
}

async function fixtureWorkspace() {
  const source = new MemoryArchiveTransport();
  const repository = new ArchiveRepository(source);
  const diary = await repository.save({
    chamber: 'diary',
    type: 'diary-entry',
    logicalKey: '2026-07-13',
    createdAt: '2026-07-13T12:00:00.000Z',
    summary: 'Daily reflection',
    payload: { prompt: { question: 'What felt luminous?', word: 'moon' }, body: 'ultrasecret private sentence' },
  });
  const oracle = await repository.save({
    chamber: 'oracle',
    type: 'oracle-draw',
    createdAt: '2026-07-12T12:00:00.000Z',
    summary: 'The Moon',
    payload: { card: { title: 'The Moon' }, unsafe_blob: 'should-never-index' },
    relations: [{ kind: 'derived-from', target_id: diary.record.id }],
  });
  const annotationTransport = new MemoryAnnotationTransport();
  const cacheTransport = new MemoryCacheTransport();
  let watcherCallback = null;
  let unwatchCount = 0;
  const workspace = new ArchiveWorkspace({
    repository,
    annotations: new ArchiveAnnotationRepository(annotationTransport),
    cache: new ArchiveCacheRepository(cacheTransport),
    watcher: async (callback) => {
      watcherCallback = callback;
      return () => { unwatchCount += 1; };
    },
  });
  return {
    source, repository, diary, oracle, annotationTransport, cacheTransport, workspace,
    getWatcher: () => watcherCallback,
    getUnwatchCount: () => unwatchCount,
  };
}

test('workspace keeps Diary body private by default and never persists it in cache', async () => {
  const fixture = await fixtureWorkspace();
  await fixture.workspace.load();
  assert.equal(fixture.workspace.health.status, 'ready');
  assert.equal(fixture.workspace.health.watcher, 'active');
  assert.equal(fixture.workspace.search('ultrasecret').length, 0);
  assert.equal(fixture.workspace.search('luminous').length, 1);
  assert.doesNotMatch(fixture.cacheTransport.text, /ultrasecret/);

  fixture.workspace.setSearchDiaryBody(true);
  assert.equal(fixture.workspace.search('ultrasecret').length, 1);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.doesNotMatch(fixture.cacheTransport.text, /ultrasecret/);
  fixture.workspace.stop();
  assert.equal(fixture.getUnwatchCount(), 1);
});

test('annotations change search and visibility without modifying source records', async () => {
  const fixture = await fixtureWorkspace();
  const sourceBefore = new Map([...fixture.source.files].map(([path, bytes]) => [path, Uint8Array.from(bytes)]));
  await fixture.workspace.load();
  await fixture.workspace.updateAnnotation(fixture.oracle.record.id, {
    title: 'Night compass', tags: ['favorite-symbol'], favorite: true, hidden: true,
  });
  assert.equal(fixture.workspace.search('favorite-symbol').length, 0);
  assert.equal(fixture.workspace.search('favorite-symbol', 'all', true)[0].path, fixture.oracle.path);
  assert.equal(fixture.workspace.annotationFor(fixture.oracle.record.id).title, 'Night compass');
  assert.deepEqual([...fixture.source.files], [...sourceBefore]);
  assert.match(fixture.annotationTransport.text, /Night compass/);
});

test('incremental paths add malformed, restored, changed, and removed records without a reset', async () => {
  const fixture = await fixtureWorkspace();
  await fixture.workspace.load();
  const selectedReference = fixture.workspace.search('The Moon')[0];
  fixture.source.files.set(fixture.oracle.path, new TextEncoder().encode('{broken'));
  await fixture.workspace.applyPaths([fixture.oracle.path]);
  assert.equal(fixture.workspace.items.find((item) => item.path === fixture.oracle.path).status, 'error');
  assert.equal(fixture.workspace.health.error_count, 1);

  const originalBytes = fixture.source.files.get(fixture.diary.path);
  const oracleRecord = { ...fixture.oracle.record, summary: 'Restored moon signal' };
  fixture.source.files.set(fixture.oracle.path, new TextEncoder().encode(JSON.stringify(oracleRecord)));
  await fixture.workspace.applyPaths([fixture.oracle.path]);
  assert.equal(fixture.workspace.search('restored signal').length, 1);
  assert.equal(fixture.workspace.health.error_count, 0);
  assert.equal(selectedReference.path, fixture.oracle.path, 'existing UI references remain path-stable');

  fixture.source.files.delete(fixture.oracle.path);
  await fixture.workspace.applyPaths([fixture.oracle.path]);
  assert.equal(fixture.workspace.items.some((item) => item.path === fixture.oracle.path), false);

  fixture.source.files.set(fixture.diary.path, originalBytes);
  const watcher = fixture.getWatcher();
  assert.equal(typeof watcher, 'function');
  await watcher([fixture.diary.path], { type: 'any', paths: [fixture.diary.path], attrs: {} });
  assert.equal(fixture.workspace.search('luminous').length, 1);
});

test('path-based index retains two files that contain the same record ID', async () => {
  const fixture = await fixtureWorkspace();
  const copyPath = fixture.oracle.path.replace('.json', '-copy.json');
  fixture.source.files.set(copyPath, Uint8Array.from(fixture.source.files.get(fixture.oracle.path)));
  await fixture.workspace.load();
  assert.equal(fixture.workspace.search('The Moon').filter((item) => item.status === 'ok').length, 2);

  const index = CompactArchiveIndex.fromItems(fixture.workspace.items);
  assert.equal(index.size, 3);
  assert.equal(index.getById(fixture.oracle.record.id).length, 2);
});

test('safe payload extraction and watch path normalization reject private and unrelated material', () => {
  assert.equal(safePayloadSearchText({ question: 'kept', body: 'secret', raw: 'certificate', nested: { label: 'also kept' } }), 'kept also kept');
  assert.equal(normalizeArchiveWatchPath('C:\\Users\\me\\AppData\\archive\\oracle\\one.json'), 'archive/oracle/one.json');
  assert.equal(normalizeArchiveWatchPath('/tmp/unrelated/file.json'), null);
  assert.equal(normalizeArchiveWatchPath('archive/../outside.json'), null);
});

test('workspace clears a transient cache error after a successful rebuild', async () => {
  const fixture = await fixtureWorkspace();
  await fixture.workspace.load();
  fixture.cacheTransport.writeError = new Error('disk temporarily busy');
  await fixture.workspace.updateAnnotation(fixture.oracle.record.id, { favorite: true });
  assert.equal(fixture.workspace.health.cache, 'error');
  assert.equal(fixture.workspace.health.status, 'degraded');
  assert.match(fixture.workspace.health.last_error, /disk temporarily busy/u);

  fixture.cacheTransport.writeError = null;
  await fixture.workspace.rebuild(false);
  assert.equal(fixture.workspace.health.cache, 'rebuilt');
  assert.equal(fixture.workspace.health.status, 'ready');
  assert.equal(fixture.workspace.health.last_error, null);
});
