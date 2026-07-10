import assert from 'node:assert/strict';
import test from 'node:test';
import { CHAMBERS } from '../src/chambers/manifest.js';

const modules = {
  oracle: () => import('../src/chambers/oracle/index.js'),
  decider: () => import('../src/chambers/decider/index.js'),
  diary: () => import('../src/chambers/diary/index.js'),
  constraint: () => import('../src/chambers/constraint/index.js'),
  canvas: () => import('../src/chambers/canvas/index.js'),
  symphony: () => import('../src/chambers/symphony/index.js'),
  beacon: () => import('../src/chambers/beacon/index.js'),
  lottery: () => import('../src/chambers/lottery/index.js'),
  archive: () => import('../src/archive/browser.js'),
};

test('every manifest chamber has exactly one loadable lifecycle module', async () => {
  const manifestIds = CHAMBERS.map((chamber) => chamber.id);
  assert.equal(new Set(manifestIds).size, manifestIds.length);
  assert.deepEqual(manifestIds.slice().sort(), Object.keys(modules).filter((id) => id !== 'archive').sort());
  for (const [id, load] of Object.entries(modules)) {
    const module = await load();
    assert.equal(module.id, id);
    assert.equal(typeof module.mount, 'function');
    assert.equal(typeof module.unmount, 'function');
  }
});
