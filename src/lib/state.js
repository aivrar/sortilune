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

const CHAMBER_IDS = new Set(['oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon', 'lottery']);
const THEME_IDS = new Set(['cosmic-dark', 'cosmic-light', 'high-contrast']);
const DECK_IDS = new Set(['tarot', 'i-ching', 'runes', 'cosmic']);
const SOURCE_IDS = new Set(['preferred', ...Object.keys(defaults.enabledSources)]);

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return normalize(defaults);
    return normalize(JSON.parse(raw));
  } catch {
    return normalize(defaults);
  }
}

function normalize(candidate) {
  const input = candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate : {};
  const enabledInput = input.enabledSources && typeof input.enabledSources === 'object' && !Array.isArray(input.enabledSources)
    ? input.enabledSources
    : {};
  const enabledSources = {};
  for (const [id, defaultValue] of Object.entries(defaults.enabledSources)) {
    enabledSources[id] = typeof enabledInput[id] === 'boolean' ? enabledInput[id] : defaultValue;
  }
  const normalized = {
    currentChamber: CHAMBER_IDS.has(input.currentChamber) ? input.currentChamber : defaults.currentChamber,
    theme: THEME_IDS.has(input.theme) ? input.theme : defaults.theme,
    lastUsedDeck: DECK_IDS.has(input.lastUsedDeck) ? input.lastUsedDeck : defaults.lastUsedDeck,
    preferredEntropySource: SOURCE_IDS.has(input.preferredEntropySource) ? input.preferredEntropySource : defaults.preferredEntropySource,
    enabledSources: Object.freeze(enabledSources),
    starfield: typeof input.starfield === 'boolean' ? input.starfield : defaults.starfield,
  };
  return Object.freeze(normalized);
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
  state = normalize({ ...state, ...patch });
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
