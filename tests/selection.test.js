import assert from 'node:assert/strict';
import test from 'node:test';
import { decisionVerificationHash, weightedIndex } from '../src/chambers/decider/index.js';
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

test('Decider receipt hash commits every decision and provenance input', async () => {
  const decision = {
    verification_algorithm: 'sha256:sortilune-decider-receipt-v2',
    question: 'Which path?',
    options: [{ text: 'A', weight: 1 }, { text: 'B', weight: 1 }],
    chosen: 'A',
    chosen_index: 0,
    stakes: 'casual',
    weighted: true,
    requested_source: 'preferred',
    source: 'system',
    drawn_at: '2026-07-13T00:00:00.000Z',
    provenance: {
      source_id: 'system',
      fetched_at: '2026-07-13T00:00:00.000Z',
      raw: '00'.repeat(64),
      signature: null,
    },
  };
  const baseline = await decisionVerificationHash(decision);
  for (const mutation of [
    { weighted: false },
    { requested_source: 'system' },
    { stakes: 'high' },
    { chosen_index: 1 },
    { provenance: { ...decision.provenance, raw: '01'.repeat(64) } },
    { rerolled_from: { id: 'prior', chosen: 'B', drawn_at: '2026-07-12T00:00:00.000Z' } },
  ]) {
    assert.notEqual(await decisionVerificationHash({ ...decision, ...mutation }), baseline);
  }
});
