import { frequencyToMidi, type SymphonyScore, type SymphonyScoreEvent, type SymphonyVoice } from './score.js';

export const WAV_SAMPLE_RATE = 22_050;
export const MAX_WAV_DURATION_MS = 5 * 60 * 1000;
const MAX_EXPORT_VOICES = 4_000;

interface TimedVoice {
  startMs: number;
  voice: SymphonyVoice;
  event: SymphonyScoreEvent;
}

export function encodeSymphonyWav(score: SymphonyScore): Uint8Array {
  assertExportable(score);
  if (score.duration_ms > MAX_WAV_DURATION_MS) throw new RangeError('WAV export supports sessions up to five minutes.');
  const sampleCount = Math.max(1, Math.ceil(score.duration_ms * WAV_SAMPLE_RATE / 1_000));
  const samples = new Float32Array(sampleCount);
  renderAtmosphere(samples, score);
  for (const entry of timedVoices(score)) renderVoice(samples, entry.startMs, entry.voice);

  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  const normalization = peak > 0.92 ? 0.92 / peak : 1;
  const output = new Uint8Array(44 + sampleCount * 2);
  const view = new DataView(output.buffer);
  ascii(output, 0, 'RIFF');
  view.setUint32(4, output.length - 8, true);
  ascii(output, 8, 'WAVE');
  ascii(output, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, WAV_SAMPLE_RATE, true);
  view.setUint32(28, WAV_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(output, 36, 'data');
  view.setUint32(40, sampleCount * 2, true);
  for (let index = 0; index < sampleCount; index++) {
    const value = Math.max(-1, Math.min(1, samples[index]! * normalization));
    view.setInt16(44 + index * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return output;
}

export function encodeSymphonyMidi(score: SymphonyScore): Uint8Array {
  assertExportable(score);
  const events: Array<{ tick: number; priority: number; bytes: number[] }> = [];
  events.push({ tick: 0, priority: 0, bytes: [0xff, 0x03, ...textBytes('Sortilune Symphony')] });
  events.push({ tick: 0, priority: 0, bytes: [0xff, 0x51, 0x03, 0x0f, 0x42, 0x40] }); // 60 BPM
  events.push({ tick: 0, priority: 0, bytes: [0xff, 0x01, ...textBytes(score.exact ? score.synthesis : 'approximate legacy score')] });

  const atmosphereNote = frequencyToMidi(score.atmosphere.fundamental_hz);
  addMidiNote(events, 0, score.duration_ms, atmosphereNote, 16, 3);
  for (const entry of timedVoices(score)) {
    const channel = entry.event.kind === 'quake' ? 0 : entry.event.kind === 'beacon' ? 1 : 2;
    addMidiNote(
      events,
      entry.startMs,
      entry.startMs + entry.voice.duration_ms,
      entry.voice.midi_note,
      Math.max(8, Math.min(110, Math.round(entry.voice.gain * 480))),
      channel,
    );
  }
  events.sort((left, right) => left.tick - right.tick || left.priority - right.priority);
  const track: number[] = [];
  let previous = 0;
  for (const event of events) {
    track.push(...variableLength(event.tick - previous), ...event.bytes);
    previous = event.tick;
  }
  track.push(0x00, 0xff, 0x2f, 0x00);

  const output = new Uint8Array(14 + 8 + track.length);
  const view = new DataView(output.buffer);
  ascii(output, 0, 'MThd');
  view.setUint32(4, 6, false);
  view.setUint16(8, 0, false);
  view.setUint16(10, 1, false);
  view.setUint16(12, 480, false);
  ascii(output, 14, 'MTrk');
  view.setUint32(18, track.length, false);
  output.set(track, 22);
  return output;
}

function timedVoices(score: SymphonyScore): TimedVoice[] {
  const voices = score.events.flatMap((event) => event.voices.map((voice) => ({
    startMs: event.at_ms + voice.offset_ms,
    voice,
    event,
  })));
  if (voices.length > MAX_EXPORT_VOICES) throw new RangeError('Symphony score has too many voices to export.');
  return voices;
}

function renderAtmosphere(samples: Float32Array, score: SymphonyScore): void {
  const base = score.atmosphere.fundamental_hz;
  for (let index = 0; index < samples.length; index++) {
    const time = index / WAV_SAMPLE_RATE;
    const fadeIn = Math.min(1, time / 6);
    const fadeOut = Math.min(1, (samples.length - index) / (WAV_SAMPLE_RATE * 1.2));
    const envelope = Math.max(0, Math.min(fadeIn, fadeOut));
    samples[index] = envelope * score.atmosphere.gain * (
      Math.sin(2 * Math.PI * base * time) * 0.44
      + Math.sin(2 * Math.PI * base * 2 ** (-7 / 1200) * time) * 0.36
      + Math.sin(2 * Math.PI * score.atmosphere.upper_hz * time) * 0.20
    );
  }
}

function renderVoice(samples: Float32Array, startMs: number, voice: SymphonyVoice): void {
  const start = Math.max(0, Math.floor(startMs * WAV_SAMPLE_RATE / 1_000));
  const length = Math.max(1, Math.ceil(voice.duration_ms * WAV_SAMPLE_RATE / 1_000));
  const attack = Math.max(1, Math.ceil(voice.attack_ms * WAV_SAMPLE_RATE / 1_000));
  const frequency = voice.frequency_hz * 2 ** (voice.detune_cents / 1200);
  for (let offset = 0; offset < length && start + offset < samples.length; offset++) {
    const attackEnvelope = Math.min(1, offset / attack);
    const releaseEnvelope = Math.max(0, 1 - offset / length) ** 2;
    const time = offset / WAV_SAMPLE_RATE;
    const index = start + offset;
    samples[index] = samples[index]! + Math.sin(2 * Math.PI * frequency * time) * voice.gain * attackEnvelope * releaseEnvelope;
  }
}

function addMidiNote(
  events: Array<{ tick: number; priority: number; bytes: number[] }>,
  startMs: number,
  endMs: number,
  note: number,
  velocity: number,
  channel: number,
): void {
  const start = millisecondsToTicks(startMs);
  const end = Math.max(start + 1, millisecondsToTicks(endMs));
  events.push({ tick: start, priority: 2, bytes: [0x90 | channel, note, velocity] });
  events.push({ tick: end, priority: 1, bytes: [0x80 | channel, note, 0] });
}

function millisecondsToTicks(milliseconds: number): number {
  return Math.max(0, Math.round(milliseconds * 0.48));
}

function textBytes(value: string): number[] {
  const bytes = [...new TextEncoder().encode(value)].slice(0, 127);
  return [bytes.length, ...bytes];
}

function variableLength(value: number): number[] {
  let buffer = value & 0x7f;
  const output: number[] = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    output.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return output;
}

function assertExportable(score: SymphonyScore): void {
  if (score.schema !== 'sortilune.symphony-score' || score.schema_version !== 1) throw new TypeError('Unsupported Symphony score.');
  if (!Number.isSafeInteger(score.duration_ms) || score.duration_ms < 1_000) throw new TypeError('Symphony score duration is invalid.');
}

function ascii(target: Uint8Array, offset: number, value: string): void {
  for (let index = 0; index < value.length; index++) target[offset + index] = value.charCodeAt(index);
}
