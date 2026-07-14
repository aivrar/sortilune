import assert from 'node:assert/strict';
import test from 'node:test';
import { CHAMBERS } from '../src/chambers/manifest.js';
import { routes } from '../src/lib/nav.ts';
import { RouteRegistry } from '../src/lib/routes.ts';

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

test('application route registry covers chambers and Archive exactly once', () => {
  const definitions = routes.list();
  assert.equal(new Set(definitions.map((route) => route.id)).size, definitions.length);
  assert.deepEqual(
    definitions.filter((route) => route.kind === 'chamber').map((route) => route.id).sort(),
    CHAMBERS.map((chamber) => chamber.id).sort(),
  );
  assert.equal(routes.get('today').kind, 'workspace');
  assert.equal(routes.get('projects').kind, 'workspace');
  assert.equal(routes.get('archive').kind, 'system');
});

test('route registry supports workspaces and nested destinations with bounded params', () => {
  const module = { id: 'fixture', mount() {} };
  const registry = new RouteRegistry()
    .register({ id: 'workspace', kind: 'workspace', load: async () => module })
    .register({ id: 'workspace-detail', kind: 'workspace', parent: 'workspace', load: async () => module });
  assert.deepEqual(registry.lineage('workspace-detail').map((route) => route.id), ['workspace', 'workspace-detail']);
  assert.deepEqual(registry.resolve('workspace-detail', { id: 'abc' }), {
    destination: 'workspace-detail',
    params: { id: 'abc' },
  });
  assert.throws(() => registry.register({ id: 'workspace', kind: 'workspace', load: async () => module }), /duplicate/);
  assert.throws(() => registry.resolve('missing'), /Unknown/);
  assert.throws(() => registry.resolve('workspace', Object.fromEntries(Array.from({ length: 17 }, (_, index) => [`p${index}`, 'x']))), /16/);
});
