/**
 * Central app state with simple pub/sub.
 * Chambers should mutate via setState(patch) — never assign directly to the
 * returned getState() result. The store is intentionally tiny; the universe is
 * not, but the app's local memory is.
 */

const KEY = 'sortilune.state.v1';

const defaults = {
  currentChamber: 'oracle',
  theme: 'cosmic-dark',
  lastUsedDeck: 'cosmic',
  preferredEntropySource: 'preferred',
  enabledSources: {
    'nist-beacon': true,
    'anu-quantum': true,
    'random-org': true,
    'usgs-seismic': true,
    'open-meteo': true,
    'system': true,
  },
  starfield: true,
};

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...defaults };
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return { ...defaults };
  }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage may be unavailable; the app must still run */
  }
}

export function getState() {
  return state;
}

export function setState(patch) {
  const before = state;
  state = { ...state, ...patch };
  persist();
  for (const fn of listeners) {
    try { fn(state, before); } catch (e) { console.error('state listener failed', e); }
  }
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const DEFAULTS = defaults;
