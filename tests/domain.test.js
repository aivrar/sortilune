import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createStableId,
  isRfc3339Timestamp,
  isSha256Hex,
  isStableId,
  parseRfc3339Timestamp,
} from '../src/domain/identifiers.ts';
import { normalizeImportedText, preserveStoredText } from '../src/domain/text.ts';

test('stable IDs and RFC 3339 timestamps have strict runtime guards', () => {
  assert.equal(isStableId(createStableId()), true);
  assert.equal(isStableId('not-an-id'), false);
  assert.equal(isRfc3339Timestamp('2026-07-11T04:45:00.000Z'), true);
  assert.equal(isRfc3339Timestamp('2026-07-11 04:45:00'), false);
  assert.throws(() => parseRfc3339Timestamp('2026-02-30T00:00:00Z'), /RFC 3339/);
  assert.equal(isSha256Hex('ab'.repeat(32)), true);
  assert.equal(isSha256Hex('AB'.repeat(32)), false);
});

test('imported text normalizes to NFC only at the explicit boundary', () => {
  const decomposed = 'Cafe\u0301';
  assert.equal(normalizeImportedText(decomposed), 'Café');
  assert.equal(preserveStoredText(decomposed), decomposed);
  assert.throws(() => normalizeImportedText('\uD800'), /unpaired/);
  assert.throws(() => normalizeImportedText('four', { maxCodeUnits: 3 }), /exceeds/);
});
