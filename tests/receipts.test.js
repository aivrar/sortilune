import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalJson, createReceipt, verifyReceipt } from '../src/receipts/receipt.ts';

test('canonical JSON is stable across property order and preserves array order', () => {
  const left = canonicalJson({ z: [3, 2, 1], a: { '€': true, alpha: 'moon' } });
  const right = canonicalJson({ a: { alpha: 'moon', '€': true }, z: [3, 2, 1] });
  assert.equal(left, right);
  assert.equal(left, '{"a":{"alpha":"moon","€":true},"z":[3,2,1]}');
});

test('portable receipts verify and expose a one-value change', async () => {
  const receipt = await createReceipt({
    sourceKind: 'archive-record',
    sourceId: 'record-1',
    title: 'Moon result',
    content: { summary: 'Albedo', values: [1, 2, 3] },
  });
  assert.equal((await verifyReceipt(receipt)).status, 'valid');
  const changed = structuredClone(receipt);
  changed.content.summary = 'Changed';
  assert.equal((await verifyReceipt(changed)).status, 'changed');
});

test('receipt verification distinguishes unsupported and malformed input', async () => {
  assert.equal((await verifyReceipt({ schema: 'sortilune.receipt', schema_version: 2 })).status, 'unsupported');
  assert.equal((await verifyReceipt({ schema: 'sortilune.receipt', schema_version: 1 })).status, 'invalid');
  assert.throws(() => canonicalJson({ bad: '\ud800' }), /unpaired Unicode surrogate/u);
});
