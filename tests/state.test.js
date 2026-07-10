import test from 'node:test';
import assert from 'node:assert/strict';

test('persisted state is validated and normalized', async () => {
  globalThis.localStorage = {
    getItem: () => JSON.stringify({
      currentChamber: 'not-a-chamber',
      theme: 'broken-theme',
      lastUsedDeck: '../escape',
      preferredEntropySource: 'unknown-source',
      enabledSources: { 'nist-beacon': false, system: 'not-a-boolean' },
      starfield: 'yes',
    }),
    setItem: () => {},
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
});
