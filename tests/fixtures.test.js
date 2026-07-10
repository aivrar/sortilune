import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { generateArchive, syntheticRecord } from '../scripts/archive-fixtures.mjs';
import { fixtureArchive, inspectCommittedFixtures, verifyBackupRestore } from '../scripts/fixture-integrity.mjs';
import { normalizeLegacyDiary, normalizeLegacyJson } from '../src/archive/legacy.js';

test('committed legacy fixtures cover valid, malformed, duplicate, paired, and orphan states', async () => {
  const tree = await inspectCommittedFixtures();
  assert.equal(tree.entries.length, 13);
});

test('fixture archive survives a byte-for-byte backup and restore', async () => {
  const result = await verifyBackupRestore(async (restored) => {
    let readable = 0;
    let expectedErrors = 0;
    for (const chamber of await readdir(restored, { withFileTypes: true })) {
      if (!chamber.isDirectory()) continue;
      for (const entry of await readdir(join(restored, chamber.name), { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const full = join(restored, chamber.name, entry.name);
        try {
          if (entry.name.endsWith('.json')) {
            normalizeLegacyJson(chamber.name, entry.name, full, JSON.parse(await readFile(full, 'utf8')));
            readable += 1;
          } else if (entry.name.endsWith('.md') && chamber.name === 'diary') {
            normalizeLegacyDiary(entry.name, full, await readFile(full, 'utf8'));
            readable += 1;
          }
        } catch {
          expectedErrors += 1;
        }
      }
    }
    assert.equal(readable, 10);
    assert.equal(expectedErrors, 2);
  });
  assert.equal(result.entries.length, 13);
  assert.match(result.digest, /^[a-f0-9]{64}$/);
});

test('synthetic fixture records are deterministic and bounded', async () => {
  assert.deepEqual(syntheticRecord(42), syntheticRecord(42));
  assert.notEqual(syntheticRecord(42).value.id, syntheticRecord(43).value.id);
  await assert.rejects(() => generateArchive(join('.tmp', 'archive-fixtures', 'invalid'), 10_001), /count/);
  await assert.rejects(() => generateArchive(join('tests', 'unsafe-output'), 1), /must remain inside/);
});

test('generated archive count and manifest digest are reproducible', async () => {
  const root = join('.tmp', 'archive-fixtures', `test-100-${process.pid}`);
  const first = await generateArchive(root, 100);
  const firstManifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
  const second = await generateArchive(root, 100);
  assert.deepEqual(first, second);
  assert.deepEqual(firstManifest, second);
  assert.equal(second.count, 100);
  assert.match(second.tree_digest_sha256, /^[a-f0-9]{64}$/);
  assert.equal(fixtureArchive.endsWith(join('source', 'archive')), true);
});
