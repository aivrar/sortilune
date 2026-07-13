import type { MotionPreference, RailMode, RouteReference, SettingsV2, ThemeId } from '../domain/settings.js';
import { validateSettingsV2 } from '../schemas/validate.js';

const SETTINGS_KEY = 'sortilune.settings.v2';
const LEGACY_KEY = 'sortilune.state.v1';

const CHAMBER_IDS = new Set(['oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon', 'lottery']);
const ROUTE_IDS = new Set([...CHAMBER_IDS, 'today', 'projects', 'practices', 'journal', 'archive']);
const THEME_IDS = new Set<ThemeId>(['cosmic-dark', 'cosmic-light', 'high-contrast']);
const DECK_IDS = new Set(['tarot', 'i-ching', 'runes', 'cosmic'] as const);
const DEFAULT_ENABLED_SOURCES: Readonly<Record<string, boolean>> = Object.freeze({
  'nist-beacon': true,
  'anu-quantum': true,
  'random-org': true,
  'usgs-seismic': true,
  'open-meteo': true,
  system: true,
});
const SOURCE_IDS = new Set(['preferred', ...Object.keys(DEFAULT_ENABLED_SOURCES)]);
const RAIL_MODES = new Set<RailMode>(['auto', 'expanded', 'compact']);

export interface AppState {
  route: RouteReference;
  railMode: RailMode;
  currentChamber: string;
  theme: ThemeId;
  lastUsedDeck: 'tarot' | 'i-ching' | 'runes' | 'cosmic';
  preferredEntropySource: string;
  enabledSources: Readonly<Record<string, boolean>>;
  starfield: boolean;
  reduceMotion: MotionPreference;
  searchDiaryBody: boolean;
  onThisDay: boolean;
}

const DEFAULT_STATE: AppState = freezeState({
  route: { destination: 'oracle', params: {} },
  railMode: 'auto',
  currentChamber: 'oracle',
  theme: 'cosmic-dark',
  lastUsedDeck: 'cosmic',
  preferredEntropySource: 'preferred',
  enabledSources: DEFAULT_ENABLED_SOURCES,
  starfield: true,
  reduceMotion: 'system',
  searchDiaryBody: false,
  onThisDay: true,
});

const FRESH_STATE: AppState = freezeState({
  ...DEFAULT_STATE,
  route: { destination: 'today', params: {} },
});

type StateListener = (state: AppState, previous: AppState) => void;

let state = loadState();
const listeners = new Set<StateListener>();

export function migrateSettings(candidate: unknown): SettingsV2 {
  const input = objectRecord(candidate);
  const enabledInput = objectRecord(input.enabledSources);
  const enabledSources: Record<string, boolean> = {};
  for (const [id, defaultValue] of Object.entries(DEFAULT_ENABLED_SOURCES)) {
    enabledSources[id] = typeof enabledInput[id] === 'boolean' ? enabledInput[id] : defaultValue;
  }
  const currentChamber = typeof input.currentChamber === 'string' && CHAMBER_IDS.has(input.currentChamber)
    ? input.currentChamber
    : DEFAULT_STATE.currentChamber;
  const theme = typeof input.theme === 'string' && THEME_IDS.has(input.theme as ThemeId)
    ? input.theme as ThemeId
    : DEFAULT_STATE.theme;
  const preferredSource = typeof input.preferredEntropySource === 'string' && SOURCE_IDS.has(input.preferredEntropySource)
    ? input.preferredEntropySource
    : DEFAULT_STATE.preferredEntropySource;
  const lastUsedDeck = typeof input.lastUsedDeck === 'string' && DECK_IDS.has(input.lastUsedDeck as AppState['lastUsedDeck'])
    ? input.lastUsedDeck as AppState['lastUsedDeck']
    : DEFAULT_STATE.lastUsedDeck;
  return {
    schema: 'sortilune.settings',
    schema_version: 2,
    route: { destination: currentChamber, params: {} },
    navigation: { rail_mode: 'auto' },
    theme,
    entropy: { preferred_source: preferredSource, enabled_sources: enabledSources },
    visual: {
      starfield: typeof input.starfield === 'boolean' ? input.starfield : DEFAULT_STATE.starfield,
      reduce_motion: 'system',
    },
    archive: { search_diary_body: false, on_this_day: true },
    chambers: { last_used_deck: lastUsedDeck },
  };
}

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>): void {
  const before = state;
  state = normalizeState({ ...state, ...patch });
  persist(state);
  for (const listener of listeners) {
    try {
      listener(state, before);
    } catch (error) {
      console.error('state listener failed', error);
    }
  }
}

export function subscribe(listener: StateListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function loadState(): AppState {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return FRESH_STATE;
    const rawV2 = storage.getItem(SETTINGS_KEY);
    if (rawV2) {
      const parsed: unknown = JSON.parse(rawV2);
      if (validateSettingsV2(parsed)) return settingsToState(parsed as SettingsV2);
    }
    const legacyRaw = storage.getItem(LEGACY_KEY);
    const migrated = legacyRaw ? migrateSettings(JSON.parse(legacyRaw)) : stateToSettings(FRESH_STATE);
    storage.setItem(SETTINGS_KEY, JSON.stringify(migrated));
    return settingsToState(migrated);
  } catch {
    return FRESH_STATE;
  }
}

function persist(value: AppState): void {
  try {
    globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify(stateToSettings(value)));
  } catch {
    // Storage can be unavailable; in-memory state must continue to work.
  }
}

function normalizeState(candidate: AppState): AppState {
  const currentChamber = CHAMBER_IDS.has(candidate.currentChamber) ? candidate.currentChamber : DEFAULT_STATE.currentChamber;
  const route = normalizeRoute(candidate.route, currentChamber);
  const enabledSources: Record<string, boolean> = {};
  for (const [id, defaultValue] of Object.entries(DEFAULT_ENABLED_SOURCES)) {
    enabledSources[id] = typeof candidate.enabledSources?.[id] === 'boolean' ? candidate.enabledSources[id] : defaultValue;
  }
  return freezeState({
    route,
    railMode: RAIL_MODES.has(candidate.railMode) ? candidate.railMode : DEFAULT_STATE.railMode,
    currentChamber,
    theme: THEME_IDS.has(candidate.theme) ? candidate.theme : DEFAULT_STATE.theme,
    lastUsedDeck: DECK_IDS.has(candidate.lastUsedDeck) ? candidate.lastUsedDeck : DEFAULT_STATE.lastUsedDeck,
    preferredEntropySource: SOURCE_IDS.has(candidate.preferredEntropySource)
      ? candidate.preferredEntropySource
      : DEFAULT_STATE.preferredEntropySource,
    enabledSources,
    starfield: typeof candidate.starfield === 'boolean' ? candidate.starfield : DEFAULT_STATE.starfield,
    reduceMotion: ['system', 'reduce', 'allow'].includes(candidate.reduceMotion) ? candidate.reduceMotion : 'system',
    searchDiaryBody: typeof candidate.searchDiaryBody === 'boolean' ? candidate.searchDiaryBody : false,
    onThisDay: typeof candidate.onThisDay === 'boolean' ? candidate.onThisDay : true,
  });
}

function normalizeRoute(route: RouteReference | undefined, fallback: string): RouteReference {
  const isRegistered = typeof route?.destination === 'string' && ROUTE_IDS.has(route.destination);
  const destination = isRegistered ? route.destination : fallback;
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(objectRecord(isRegistered ? route.params : null)).slice(0, 16)) {
    if (key.length <= 64 && typeof value === 'string' && value.length <= 256) params[key] = value;
  }
  return { destination, params };
}

function settingsToState(settings: SettingsV2): AppState {
  const currentChamber = CHAMBER_IDS.has(settings.route.destination)
    ? settings.route.destination
    : DEFAULT_STATE.currentChamber;
  return normalizeState({
    route: settings.route,
    railMode: settings.navigation?.rail_mode ?? DEFAULT_STATE.railMode,
    currentChamber,
    theme: settings.theme,
    lastUsedDeck: settings.chambers.last_used_deck,
    preferredEntropySource: settings.entropy.preferred_source,
    enabledSources: settings.entropy.enabled_sources,
    starfield: settings.visual.starfield,
    reduceMotion: settings.visual.reduce_motion,
    searchDiaryBody: settings.archive?.search_diary_body ?? false,
    onThisDay: settings.archive?.on_this_day ?? true,
  });
}

function stateToSettings(value: AppState): SettingsV2 {
  return {
    schema: 'sortilune.settings',
    schema_version: 2,
    route: value.route,
    navigation: { rail_mode: value.railMode },
    theme: value.theme,
    entropy: {
      preferred_source: value.preferredEntropySource,
      enabled_sources: { ...value.enabledSources },
    },
    visual: { starfield: value.starfield, reduce_motion: value.reduceMotion },
    archive: { search_diary_body: value.searchDiaryBody, on_this_day: value.onThisDay },
    chambers: { last_used_deck: value.lastUsedDeck },
  };
}

function freezeState(value: AppState): AppState {
  return Object.freeze({
    ...value,
    route: Object.freeze({ ...value.route, params: Object.freeze({ ...value.route.params }) }),
    enabledSources: Object.freeze({ ...value.enabledSources }),
  });
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export const DEFAULTS = DEFAULT_STATE;
