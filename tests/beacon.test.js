import test from 'node:test';
import assert from 'node:assert/strict';

import { computeEntryHash, verifyEntry } from '../src/chambers/beacon/verify.js';

const pulse = 'ab'.repeat(64);

test('Beacon checksum recipe is deterministic', async () => {
  const first = await computeEntryHash('hello', [], pulse);
  const second = await computeEntryHash('hello', [], pulse);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(first, second);
});

test('Beacon verifier rejects malformed objects without throwing', async () => {
  const malformed = await verifyEntry({ entry_hash: 123, pulse: {} });
  assert.equal(malformed.ok, false);
  assert.match(malformed.reason, /entry_hash/);

  const badFiles = await verifyEntry({
    entry_hash: '00'.repeat(32),
    entry_text: 'hello',
    file_hashes: {},
    pulse: { chainIndex: 2, pulseIndex: 1, outputValue: pulse },
  });
  assert.equal(badFiles.ok, false);
  assert.match(badFiles.reason, /file_hashes/);

  const zeroPulse = await verifyEntry({
    entry_hash: '00'.repeat(32),
    entry_text: 'hello',
    file_hashes: [],
    pulse: { chainIndex: 0, pulseIndex: 0, outputValue: pulse },
  });
  assert.equal(zeroPulse.ok, false);
  assert.match(zeroPulse.reason, /pulse reference/);
});

test('checksum input types are validated', async () => {
  await assert.rejects(computeEntryHash({}, [], pulse), /entry text/);
  await assert.rejects(computeEntryHash('hello', {}, pulse), /file hashes/);
  await assert.rejects(computeEntryHash('hello', ['not-a-sha256'], pulse), /file hashes/);
  await assert.rejects(computeEntryHash('hello', [], 'bad'), /pulse output/);
});
