import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  beaconScoreEvent,
  buildSymphonyScore,
  motifScoreEvent,
  quakeScoreEvent,
  scoreFromSessionPayload,
  windScoreEvent,
} from '../src/symphony/score.ts';
import { encodeSymphonyMidi, encodeSymphonyWav, MAX_WAV_DURATION_MS, WAV_SAMPLE_RATE } from '../src/symphony/export.ts';
import { validateSymphonyScore } from '../src/schemas/validate.ts';

function goldenScore() {
  const events = [
    quakeScoreEvent({
      atMs: 0,
      sourceId: 'us7000gold',
      label: 'M4.2 Golden Coast',
      magnitude: 4.2,
      depth: 12,
      lat: 34.5,
      lon: -120.25,
    }),
    beaconScoreEvent({ atMs: 250, sourceId: '12345', label: 'beacon pulse 12345' }),
    motifScoreEvent({
      atMs: 500,
      sourceId: 'daily-1',
      label: 'Today motif 60 BPM',
      tempo: 60,
      notes: [62, 64, 65, 67, 69, 71, 72, 74],
      durations: [1, 1, 1, 1, 1, 1, 1, 1],
    }),
    windScoreEvent({ atMs: 750, sourceId: 'wind-1', label: 'wind average 4.0', windMps: 4 }),
  ];
  return buildSymphonyScore('2026-07-13T00:00:00.000Z', events, '2026-07-13T00:00:02.000Z');
}

test('Symphony v1 maps source events to a stable complete score', () => {
  const score = goldenScore();
  assert.equal(validateSymphonyScore(score), true, JSON.stringify(validateSymphonyScore.errors));
  assert.deepEqual(score.events[0], {
    id: 'quake-0-53982a90',
    at_ms: 0,
    kind: 'quake',
    source: 'usgs',
    source_id: 'us7000gold',
    label: 'M4.2 Golden Coast',
    mapping: 'sortilune.symphony-mapping/v1',
    voices: [{
      frequency_hz: 523.251131,
      midi_note: 72,
      offset_ms: 0,
      duration_ms: 8000,
      attack_ms: 600,
      gain: 0.22,
      pan: -0.668056,
      detune_cents: 0.35,
      waveform: 'sine',
    }],
    location: { lat: 34.5, lon: -120.25, magnitude: 4.2 },
  });
  assert.deepEqual(goldenScore(), score);
  assert.equal(score.duration_ms, 8500);
});

test('session opening motif is recordable without pretending to come from Today', () => {
  const event = motifScoreEvent({
    atMs: 350, sourceId: 'opening-1', source: 'session', label: 'opening phrase',
    tempo: 72, notes: [62, 65, 69, 72, 69, 65, 64, 62], durations: [1, 1, 1, 2, 1, 1, 1, 2],
  });
  assert.equal(event.kind, 'motif');
  assert.equal(event.source, 'session');
  assert.equal(event.voices.length, 8);
});

test('bounded WAV and MIDI encoders emit deterministic standard headers', () => {
  const score = goldenScore();
  const wav = encodeSymphonyWav(score);
  const wavView = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), 'RIFF');
  assert.equal(new TextDecoder().decode(wav.slice(8, 12)), 'WAVE');
  assert.equal(wavView.getUint16(22, true), 1);
  assert.equal(wavView.getUint32(24, true), WAV_SAMPLE_RATE);
  assert.equal(wavView.getUint16(34, true), 16);
  assert.equal(createHash('sha256').update(wav).digest('hex'), '5b9ec328fb1edff46ef557af7ee5efdb7bf0e77cb222964f700214d94d2b2f99');

  const midi = encodeSymphonyMidi(score);
  assert.equal(new TextDecoder().decode(midi.slice(0, 4)), 'MThd');
  assert.equal(new TextDecoder().decode(midi.slice(14, 18)), 'MTrk');
  assert.equal(createHash('sha256').update(midi).digest('hex'), '81870956aad25b7dfc0cf2d40d09c56b712fcb05fbe3100559c420b9ba77bf81');

  assert.throws(() => encodeSymphonyWav({ ...score, duration_ms: MAX_WAV_DURATION_MS + 1 }), /five minutes/u);
});

test('older prose-only sessions are explicitly approximate and silent', () => {
  const score = scoreFromSessionPayload({
    started_at: '2024-01-01T00:00:00.000Z',
    stopped_at: '2024-01-01T00:00:05.000Z',
    events: [{ time: '2024-01-01T00:00:01.000Z', text: 'old quake prose' }],
  });
  assert.ok(score);
  assert.equal(score.exact, false);
  assert.equal(score.synthesis, 'legacy-approximate');
  assert.equal(score.events[0].mapping, 'legacy-approximate');
  assert.deepEqual(score.events[0].voices, []);
  assert.equal(validateSymphonyScore(score), true, JSON.stringify(validateSymphonyScore.errors));
});
