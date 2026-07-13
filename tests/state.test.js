import test from 'node:test';
import assert from 'node:assert/strict';

test('persisted state is validated and normalized', async () => {
  const writes = new Map();
  globalThis.localStorage = {
    getItem: (key) => key === 'sortilune.state.v1' ? JSON.stringify({
      currentChamber: 'not-a-chamber',
      theme: 'broken-theme',
      lastUsedDeck: '../escape',
      preferredEntropySource: 'unknown-source',
      enabledSources: { 'nist-beacon': false, system: 'not-a-boolean' },
      starfield: 'yes',
    }) : null,
    setItem: (key, value) => writes.set(key, value),
  };
  const state = await import(`../src/lib/state.js?test=${Date.now()}`);
  const value = state.getState();
  assert.equal(value.currentChamber, 'oracle');
  assert.equal(value.theme, 'cosmic-dark');
  assert.equal(value.lastUsedDeck, 'cosmic');
  assert.equal(value.preferredEntropySource, 'preferred');
  assert.equal(value.enabledSources['nist-beacon'], false);
  assert.equal(value.enabledSources.system, true);
  assert.equal(value.starfield, true);
  assert.ok(Object.isFrozen(value));
  assert.ok(Object.isFrozen(value.enabledSources));
  const migrated = JSON.parse(writes.get('sortilune.settings.v2'));
  assert.equal(migrated.schema, 'sortilune.settings');
  assert.equal(migrated.schema_version, 2);
  assert.equal(migrated.route.destination, 'oracle');
  assert.equal(migrated.chambers.last_used_deck, 'cosmic');
});

test('valid settings v2 loads without consulting legacy state', async () => {
  const settings = {
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: 'diary', params: {} },
    navigation: { rail_mode: 'compact' },
    theme: 'cosmic-light',
    entropy: { preferred_source: 'system', enabled_sources: { system: true } },
    visual: { starfield: false, reduce_motion: 'reduce' },
    chambers: { last_used_deck: 'tarot' },
  };
  globalThis.localStorage = {
    getItem: (key) => key === 'sortilune.settings.v2' ? JSON.stringify(settings) : (() => { throw new Error('legacy read'); })(),
    setItem: () => {},
  };
  const state = await import(`../src/lib/state.js?test=v2-${Date.now()}`);
  assert.equal(state.getState().route.destination, 'diary');
  assert.equal(state.getState().railMode, 'compact');
  assert.equal(state.getState().theme, 'cosmic-light');
  assert.equal(state.getState().reduceMotion, 'reduce');
  assert.equal(state.getState().lastUsedDeck, 'tarot');
});

test('schema-valid settings cannot restore an unregistered route', async () => {
  const settings = {
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: 'removed-future-route', params: { unsafe: 'ignored with route' } },
    theme: 'cosmic-dark',
    entropy: { preferred_source: 'system', enabled_sources: { system: true } },
    visual: { starfield: true, reduce_motion: 'system' },
    chambers: { last_used_deck: 'cosmic' },
  };
  globalThis.localStorage = {
    getItem: (key) => key === 'sortilune.settings.v2' ? JSON.stringify(settings) : null,
    setItem: () => {},
  };
  const state = await import(`../src/lib/state.js?test=route-${Date.now()}`);
  assert.deepEqual(state.getState().route, { destination: 'oracle', params: {} });
  assert.equal(state.getState().currentChamber, 'oracle');
});

test('settings preserve the registered Practices workspace route', async () => {
  const settings = {
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: 'practices', params: {} },
    theme: 'cosmic-dark',
    entropy: { preferred_source: 'system', enabled_sources: { system: true } },
    visual: { starfield: true, reduce_motion: 'system' },
    chambers: { last_used_deck: 'cosmic' },
  };
  globalThis.localStorage = {
    getItem: (key) => key === 'sortilune.settings.v2' ? JSON.stringify(settings) : null,
    setItem: () => {},
  };
  const state = await import(`../src/lib/state.js?test=practices-${Date.now()}`);
  assert.deepEqual(state.getState().route, { destination: 'practices', params: {} });
  assert.equal(state.getState().currentChamber, 'oracle');
});

test('state startup survives a denied localStorage getter', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('denied', 'SecurityError'); },
  });
  const state = await import(`../src/lib/state.js?test=denied-${Date.now()}`);
  assert.equal(state.getState().route.destination, 'today');
  assert.equal(state.getState().theme, 'cosmic-dark');
});

test('a genuinely new installation starts on Today while a legacy install keeps its chamber', async () => {
  const writes = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      getItem: () => null,
      setItem: (key, value) => writes.set(key, value),
    },
  });
  const fresh = await import(`../src/lib/state.js?test=fresh-${Date.now()}`);
  assert.equal(fresh.getState().route.destination, 'today');
  assert.equal(JSON.parse(writes.get('sortilune.settings.v2')).route.destination, 'today');

  globalThis.localStorage = {
    getItem: (key) => key === 'sortilune.state.v1' ? JSON.stringify({ currentChamber: 'canvas' }) : null,
    setItem: () => {},
  };
  const upgraded = await import(`../src/lib/state.js?test=upgrade-${Date.now()}`);
  assert.equal(upgraded.getState().route.destination, 'canvas');
});
