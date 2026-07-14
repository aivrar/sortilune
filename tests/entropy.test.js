import test from 'node:test';
import assert from 'node:assert/strict';

import { convert, neededBytes } from '../src/lib/entropy/convert.js';

test('float conversion always remains in [0, 1)', () => {
  const value = convert(new Uint8Array(8).fill(255), { kind: 'float', count: 1 }).value;
  assert.ok(value >= 0);
  assert.ok(value < 1);
});

test('integer conversion stays inside an inclusive range', () => {
  const value = convert(Uint8Array.from([42, 7, 9, 11, 13, 15, 17, 19]), {
    kind: 'integer', count: 1, range: [10, 20],
  }).value;
  assert.ok(value >= 10 && value <= 20);
});

test('permutation conversion preserves every item exactly once', () => {
  const choices = ['a', 'b', 'c', 'd', 'e'];
  const bytes = Uint8Array.from({ length: neededBytes({ kind: 'permutation', choices }) }, (_, i) => i * 17 % 256);
  const value = convert(bytes, { kind: 'permutation', choices }).value;
  assert.deepEqual([...value].sort(), [...choices].sort());
});

test('explicit sources do not silently fall back when disabled', async () => {
  globalThis.window = { fetch: globalThis.fetch };
  const entropy = await import('../src/lib/entropy/index.js');
  entropy.setEnabled({
    'nist-beacon': false,
    'anu-quantum': false,
    'random-org': false,
    'usgs-seismic': false,
    'open-meteo': false,
    system: true,
  });
  await assert.rejects(
    entropy.request({ kind: 'integer', range: [0, 1], source: 'nist-beacon' }),
    /no requested sources are enabled/,
  );
  const system = await entropy.request({ kind: 'integer', range: [0, 1], source: 'system' });
  assert.equal(system.provenance.source_id, 'system');
});

test('unsafe integer ranges and oversized counts are rejected', async () => {
  globalThis.window = { fetch: globalThis.fetch };
  const entropy = await import('../src/lib/entropy/index.js');
  await assert.rejects(
    entropy.request({ kind: 'integer', range: [0, Number.MAX_SAFE_INTEGER + 1], source: 'system' }),
    /safe integers/,
  );
  await assert.rejects(
    entropy.request({ kind: 'bytes', count: 65_537, source: 'system' }),
    /65,536/,
  );
  await assert.rejects(
    entropy.request({ kind: 'integer', range: '01', source: 'system' }),
    /requires range/,
  );
  await assert.rejects(
    entropy.request({ kind: 'permutation', source: 'system' }),
    /choices array/,
  );
  await assert.rejects(
    entropy.request({ kind: 'permutation', choices: ['a', 'b'], count: 2, source: 'system' }),
    /do not accept count/,
  );
});

test('local system randomness remains available during repeated personal use', async () => {
  globalThis.window = { fetch: globalThis.fetch };
  const entropy = await import('../src/lib/entropy/index.js');
  entropy.reset();
  const draws = await Promise.all(Array.from({ length: 40 }, () => (
    entropy.request({ kind: 'bytes', count: 64, source: 'system' })
  )));
  assert.equal(draws.length, 40);
  assert.ok(draws.every((draw) => draw.provenance.source_id === 'system'));
  assert.equal(new Set(draws.map((draw) => draw.provenance.raw)).size, draws.length);
});
