export const SYMPHONY_MAPPING = 'sortilune.symphony-mapping/v1' as const;
export const SYMPHONY_SYNTHESIS = 'sortilune.symphony-synthesis/v1' as const;
export const MAX_SCORE_MS = 30 * 60 * 1000;

export type SymphonyEventKind = 'marker' | 'quake' | 'beacon' | 'wind' | 'motif';

export interface SymphonyVoice {
  frequency_hz: number;
  midi_note: number;
  offset_ms: number;
  duration_ms: number;
  attack_ms: number;
  gain: number;
  pan: number;
  detune_cents: number;
  waveform: 'sine';
}

export interface SymphonyScoreEvent {
  id: string;
  at_ms: number;
  kind: SymphonyEventKind;
  source: 'session' | 'usgs' | 'nist' | 'weather' | 'today' | 'legacy';
  source_id: string;
  label: string;
  mapping: typeof SYMPHONY_MAPPING | 'legacy-approximate';
  voices: SymphonyVoice[];
  modulation?: { wind_mps: number; filter_hz: number };
  location?: { lat: number; lon: number; magnitude: number };
}

export interface SymphonyScore {
  schema: 'sortilune.symphony-score';
  schema_version: 1;
  synthesis: typeof SYMPHONY_SYNTHESIS | 'legacy-approximate';
  exact: boolean;
  started_at: string;
  duration_ms: number;
  atmosphere: {
    fundamental_hz: number;
    upper_hz: number;
    gain: number;
    filter_hz: number;
  };
  events: SymphonyScoreEvent[];
}

interface BaseEventInput {
  atMs: number;
  sourceId: string;
  label: string;
}

const D_DORIAN_MIDI = Array.from({ length: 61 }, (_, index) => 36 + index)
  .filter((note) => [0, 2, 3, 5, 7, 9, 10].includes(((note - 2) % 12 + 12) % 12));

export const SYMPHONY_ATMOSPHERE = Object.freeze({
  fundamental_hz: round(nearestDorianFrequency(98)),
  upper_hz: round(nearestDorianFrequency(98) * 2),
  gain: 0.07,
  filter_hz: 600,
});

export function quakeScoreEvent(input: BaseEventInput & {
  magnitude?: number;
  depth?: number;
  lat?: number;
  lon?: number;
}): SymphonyScoreEvent {
  const magnitude = clamp(finite(input.magnitude, 0), -10, 20);
  const depth = clamp(finite(input.depth, 30), 0, 700);
  const lon = clamp(finite(input.lon, 0), -180, 180);
  const lat = clamp(finite(input.lat, 0), -90, 90);
  const targetHz = 196 + (700 - depth) * (523 - 196) / 700;
  const frequency = nearestDorianFrequency(clamp(targetHz, 196, 523));
  const gain = clamp((magnitude - 1.5) / 8, 0.03, 0.22);
  const detune = (hash32(input.sourceId) % 401) / 100 - 2;
  return baseEvent(input, 'quake', 'usgs', [{
    frequency_hz: round(frequency),
    midi_note: frequencyToMidi(frequency),
    offset_ms: 0,
    duration_ms: 8_000,
    attack_ms: 600,
    gain: round(gain),
    pan: round(lon / 180),
    detune_cents: round(detune),
    waveform: 'sine',
  }], { location: { lat: round(lat), lon: round(lon), magnitude: round(magnitude) } });
}

export function beaconScoreEvent(input: BaseEventInput): SymphonyScoreEvent {
  const fundamental = nearestDorianFrequency(523);
  const partials = [
    { multiplier: 1, gain: 0.10, duration: 6_000 },
    { multiplier: 2, gain: 0.05, duration: 4_500 },
    { multiplier: 3, gain: 0.025, duration: 3_000 },
    { multiplier: 4, gain: 0.012, duration: 2_500 },
  ];
  return baseEvent(input, 'beacon', 'nist', partials.map((partial) => ({
    frequency_hz: round(fundamental * partial.multiplier),
    midi_note: frequencyToMidi(fundamental * partial.multiplier),
    offset_ms: 0,
    duration_ms: partial.duration,
    attack_ms: 20,
    gain: partial.gain,
    pan: 0,
    detune_cents: 0,
    waveform: 'sine' as const,
  })));
}

export function motifScoreEvent(input: BaseEventInput & {
  tempo: number;
  notes: number[];
  durations: number[];
  source?: 'today' | 'session';
}): SymphonyScoreEvent {
  assertMotif(input.tempo, input.notes, input.durations);
  const beatMs = 60_000 / input.tempo;
  let cursor = 0;
  const voices = input.notes.map((note, index) => {
    const duration = Math.round(input.durations[index]! * beatMs);
    const voice: SymphonyVoice = {
      frequency_hz: round(midiToFrequency(note)),
      midi_note: note,
      offset_ms: Math.round(cursor),
      duration_ms: duration,
      attack_ms: Math.min(80, Math.round(duration / 4)),
      gain: 0.055,
      pan: 0,
      detune_cents: 0,
      waveform: 'sine',
    };
    cursor += duration;
    return voice;
  });
  return baseEvent(input, 'motif', input.source ?? 'today', voices);
}

export function windScoreEvent(input: BaseEventInput & { windMps: number }): SymphonyScoreEvent {
  const wind = clamp(finite(input.windMps, 0), 0, 100);
  const filter = 400 + clamp(wind / 20, 0, 1) * 700;
  return baseEvent(input, 'wind', 'weather', [], {
    modulation: { wind_mps: round(wind), filter_hz: round(filter) },
  });
}

export function markerScoreEvent(input: BaseEventInput & {
  source?: SymphonyScoreEvent['source'];
}): SymphonyScoreEvent {
  return baseEvent(input, 'marker', input.source ?? 'session', []);
}

export function buildSymphonyScore(
  startedAt: string,
  events: readonly SymphonyScoreEvent[],
  stoppedAt?: string | null,
): SymphonyScore {
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) throw new TypeError('Symphony score start time is invalid.');
  const ordered = structuredClone([...events]).sort((left, right) => left.at_ms - right.at_ms || left.id.localeCompare(right.id));
  const eventEnd = ordered.reduce((latest, event) => Math.max(latest, event.at_ms, ...event.voices.map((voice) => event.at_ms + voice.offset_ms + voice.duration_ms)), 0);
  const stoppedDuration = stoppedAt && Number.isFinite(Date.parse(stoppedAt)) ? Math.max(0, Date.parse(stoppedAt) - started) : 0;
  return {
    schema: 'sortilune.symphony-score',
    schema_version: 1,
    synthesis: SYMPHONY_SYNTHESIS,
    exact: true,
    started_at: new Date(started).toISOString(),
    duration_ms: clamp(Math.ceil(Math.max(1_000, eventEnd, stoppedDuration)), 1_000, MAX_SCORE_MS),
    atmosphere: { ...SYMPHONY_ATMOSPHERE },
    events: ordered,
  };
}

export function scoreFromSessionPayload(payload: unknown): SymphonyScore | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const value = payload as Record<string, unknown>;
  if (isScoreShape(value.score)) return structuredClone(value.score);
  if (!Array.isArray(value.events)) return null;
  const startedAt = typeof value.started_at === 'string' && Number.isFinite(Date.parse(value.started_at))
    ? value.started_at : new Date(0).toISOString();
  const started = Date.parse(startedAt);
  const events = value.events.slice(0, 500).map((candidate, index) => {
    const item = candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate as Record<string, unknown> : {};
    const time = typeof item.time === 'number' ? item.time
      : typeof item.time === 'string' ? Date.parse(item.time) : Number.NaN;
    const atMs = Number.isFinite(time) ? clamp(time - started, 0, MAX_SCORE_MS) : index * 1_000;
    const label = typeof item.text === 'string' && item.text.trim() ? item.text.slice(0, 500) : `Legacy event ${index + 1}`;
    const event = markerScoreEvent({ atMs, sourceId: `legacy-${index + 1}`, label, source: 'legacy' });
    event.mapping = 'legacy-approximate';
    return event;
  });
  const score = buildSymphonyScore(startedAt, events, typeof value.stopped_at === 'string' ? value.stopped_at : null);
  score.synthesis = 'legacy-approximate';
  score.exact = false;
  return score;
}

export function midiToFrequency(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

export function frequencyToMidi(frequency: number): number {
  return clamp(Math.round(69 + 12 * Math.log2(frequency / 440)), 0, 127);
}

export function nearestDorianFrequency(target: number): number {
  let best = midiToFrequency(D_DORIAN_MIDI[0]!);
  let distance = Number.POSITIVE_INFINITY;
  for (const note of D_DORIAN_MIDI) {
    const frequency = midiToFrequency(note);
    const candidate = Math.abs(Math.log2(frequency / target));
    if (candidate < distance) {
      best = frequency;
      distance = candidate;
    }
  }
  return best;
}

function baseEvent(
  input: BaseEventInput,
  kind: SymphonyEventKind,
  source: SymphonyScoreEvent['source'],
  voices: SymphonyVoice[],
  extra: Pick<SymphonyScoreEvent, 'modulation' | 'location'> = {},
): SymphonyScoreEvent {
  const atMs = clamp(Math.round(finite(input.atMs, 0)), 0, MAX_SCORE_MS);
  const sourceId = String(input.sourceId).normalize('NFC').trim().slice(0, 200) || 'unknown';
  const label = String(input.label).normalize('NFC').trim().slice(0, 500) || kind;
  return {
    id: `${kind}-${atMs}-${hash32(`${sourceId}\0${label}`).toString(16).padStart(8, '0')}`,
    at_ms: atMs,
    kind,
    source,
    source_id: sourceId,
    label,
    mapping: SYMPHONY_MAPPING,
    voices,
    ...extra,
  };
}

function assertMotif(tempo: number, notes: number[], durations: number[]): void {
  if (!Number.isSafeInteger(tempo) || tempo < 54 || tempo > 84
    || notes.length !== 8 || notes.some((note) => !Number.isSafeInteger(note) || note < 0 || note > 127)
    || durations.length !== 8 || durations.some((duration) => !Number.isSafeInteger(duration) || duration < 1 || duration > 4)) {
    throw new TypeError('Symphony motif is invalid.');
  }
}

function isScoreShape(value: unknown): value is SymphonyScore {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value)
    && (value as SymphonyScore).schema === 'sortilune.symphony-score'
    && (value as SymphonyScore).schema_version === 1
    && Array.isArray((value as SymphonyScore).events));
}

function hash32(value: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function round(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
