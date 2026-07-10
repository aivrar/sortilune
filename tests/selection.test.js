import assert from 'node:assert/strict';
import test from 'node:test';
import { weightedIndex } from '../src/chambers/decider/index.js';
import { selectSpreadIndices, spreadSelectionByteCount } from '../src/chambers/oracle/selection.js';

test('Oracle spread selection produces unique in-range cards from one entropy block', () => {
  const required = spreadSelectionByteCount(78);
  const bytes = Uint8Array.from({ length: required }, (_, index) => (index * 73 + 19) % 256);
  const selected = selectSpreadIndices(bytes, 78, 12);
  assert.equal(selected.length, 12);
  assert.equal(new Set(selected).size, 12);
  assert.equal(selected.every((index) => index >= 0 && index < 78), true);
  assert.deepEqual(selected, selectSpreadIndices(bytes, 78, 12));
});

test('Oracle spread selection rejects short entropy and oversized spreads', () => {
  assert.throws(() => selectSpreadIndices(new Uint8Array(1), 78, 3), /at least/);
  assert.throws(() => selectSpreadIndices(new Uint8Array(100), 3, 4), /deck length/);
});

test('weighted decision tickets map to cumulative option ranges without expansion', () => {
  const options = [{ weight: 2 }, { weight: 1 }, { weight: 3 }];
  assert.equal(weightedIndex(options, 1), 0);
  assert.equal(weightedIndex(options, 2), 0);
  assert.equal(weightedIndex(options, 3), 1);
  assert.equal(weightedIndex(options, 4), 2);
  assert.equal(weightedIndex(options, 6), 2);
  assert.throws(() => weightedIndex(options, 7), /outside/);
});
