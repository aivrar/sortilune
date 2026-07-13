/**
 * Symphony audio engine — revised for gentleness.
 *
 * Design goals:
 *  - Sparse, consonant, *quiet*. Default master ≤ 0.45.
 *  - Pad: two sine oscillators in detuned unison (±7 cents). Warm, not buzzy.
 *  - Quake tones: sine, ADSR with slow attack + long release; pitch within a
 *    narrow two-octave window inside the audible-but-soft band.
 *  - Chime: integer-multiple harmonic stack with a clean exponential decay.
 *  - Soft master compressor catches peaks so simultaneous events don't clip.
 *
 * Everything quantized to D Dorian.
 */

const D_DORIAN_HZ = (() => {
  const semis = [-9, -7, -6, -4, -2, 0, 1, 3]; // relative to A4=440
  const out = [];
  for (let oct = -2; oct <= 1; oct++) {
    for (const s of semis) out.push(440 * Math.pow(2, (s + 12 * oct) / 12));
  }
  return out;
})();

function nearestScalePitch(target) {
  let best = D_DORIAN_HZ[0], bestD = Infinity;
  for (const p of D_DORIAN_HZ) {
    const d = Math.abs(Math.log2(p / target));
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

export class Engine {
  constructor() {
    this.ctx = null;
    this.master = null;        // master gain (volume slider)
    this.bus = null;           // limiter/compressor before master
    this.padFilter = null;
    this.padGain = null;
    this.padOscs = [];
    this.running = false;
    this.volume = 0.45;
    // Throttle quake events so they don't pile up
    this._lastQuakeAt = 0;
  }

  start() {
    if (this.running) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio API not available');
    this.ctx = new Ctor();

    // Master chain: output → compressor → master gain → destination
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    this.bus = this.ctx.createDynamicsCompressor();
    // Gentle, transparent — just catches peaks above -10 dBFS
    this.bus.threshold.value = -10;
    this.bus.knee.value = 24;
    this.bus.ratio.value = 4;
    this.bus.attack.value = 0.01;
    this.bus.release.value = 0.25;
    this.bus.connect(this.master);

    // Pad: two sine oscillators on the same fundamental, detuned ±7 cents
    const fundamental = nearestScalePitch(98); // ~G2
    const detunes = [-7, +7];
    this.padOscs = [];
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0;
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 600;
    this.padFilter.Q.value = 0.4;
    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.bus);
    for (const cents of detunes) {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = fundamental;
      o.detune.value = cents;
      o.connect(this.padFilter);
      o.start();
      this.padOscs.push(o);
    }
    // Add a soft octave-up sine for body
    const upper = this.ctx.createOscillator();
    upper.type = 'sine';
    upper.frequency.value = fundamental * 2;
    upper.detune.value = -3;
    const upperGain = this.ctx.createGain();
    upperGain.gain.value = 0.25;
    upper.connect(upperGain);
    upperGain.connect(this.padFilter);
    upper.start();
    this.padOscs.push(upper);

    // Pad swells in over 6 s; final pad level is modest
    const t = this.ctx.currentTime;
    this.padGain.gain.setValueAtTime(0, t);
    this.padGain.gain.linearRampToValueAtTime(0.07, t + 6);

    this.running = true;
  }

  stop() {
    if (!this.running) return;
    const t = this.ctx.currentTime;
    try { this.padGain.gain.cancelScheduledValues(t); this.padGain.gain.linearRampToValueAtTime(0, t + 1.2); } catch { /* audio context may already be closed */ }
    const oldCtx = this.ctx;
    setTimeout(() => { try { oldCtx.close(); } catch { /* already closed */ } }, 1400);
    this.running = false;
    this.ctx = null;
    this.master = null;
    this.bus = null;
    this.padFilter = null;
    this.padGain = null;
    this.padOscs = [];
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  /** Soft quake tone. Sine wave; narrow audible-but-warm band; long release. */
  playQuake({ mag = 4, depth = 30, lon = 0 } = {}) {
    if (!this.running || !this.ctx) return;
    const now = Date.now();
    if (now - this._lastQuakeAt < 1200) return; // throttle so events don't pile up
    this._lastQuakeAt = now;

    const ctx = this.ctx;
    // Narrow pitch range: 196–523 Hz (G3 to C5). Deeper = lower.
    const baseHz = 196 + (Math.max(0, Math.min(700, depth))) * (-1) * (196 - 196) // keep base
      + Math.max(0, Math.min(700, 700 - depth)) * (523 - 196) / 700;
    const hz = nearestScalePitch(Math.max(196, Math.min(523, baseHz)));
    // Loudness: small range, never harsh. Capped at 0.22 even for huge quakes.
    const loud = Math.max(0.03, Math.min(0.22, (mag - 1.5) / 8));
    const pan = Math.max(-1, Math.min(1, lon / 180));

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz;
    // A touch of detune so it doesn't sound sterile
    osc.detune.value = (Math.random() - 0.5) * 4;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1400;
    filt.Q.value = 0.3;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = pan;
    osc.connect(filt); filt.connect(gain);
    if (panner) { gain.connect(panner); panner.connect(this.bus); }
    else { gain.connect(this.bus); }

    const t = ctx.currentTime;
    const ATTACK = 0.6;
    const DUR = 8;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(loud, t + ATTACK);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + DUR);
    osc.start(t);
    osc.stop(t + DUR + 0.1);
  }

  /** Beacon chime. Integer harmonics → bell-like, in tune. */
  playChime() {
    if (!this.running || !this.ctx) return;
    const ctx = this.ctx;
    const fundamental = nearestScalePitch(523); // ~C5
    // True integer harmonics: f, 2f, 3f, 4f, weighted with decaying amplitude
    const partials = [
      { mult: 1, amp: 0.10, dur: 6 },
      { mult: 2, amp: 0.05, dur: 4.5 },
      { mult: 3, amp: 0.025, dur: 3 },
      { mult: 4, amp: 0.012, dur: 2.5 },
    ];
    const t = ctx.currentTime;
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = fundamental * p.mult;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(g);
      g.connect(this.bus);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(p.amp, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);
      osc.start(t);
      osc.stop(t + p.dur + 0.05);
    }
  }

  /** Play a bounded deterministic motif supplied by Today. */
  playMotif({ tempo = 68, notes = [], durations = [] } = {}) {
    if (!this.running || !this.ctx || !this.bus) return false;
    if (
      !Number.isSafeInteger(tempo)
      || tempo < 54
      || tempo > 84
      || !Array.isArray(notes)
      || notes.length !== 8
      || notes.some((note) => !Number.isSafeInteger(note) || note < 0 || note > 127)
      || !Array.isArray(durations)
      || durations.length !== 8
      || durations.some((duration) => !Number.isSafeInteger(duration) || duration < 1 || duration > 4)
    ) return false;

    const ctx = this.ctx;
    const beatSeconds = 60 / tempo;
    let cursor = ctx.currentTime + 0.04;
    for (let index = 0; index < notes.length; index++) {
      const frequency = 440 * Math.pow(2, (notes[index] - 69) / 12);
      const duration = durations[index] * beatSeconds;
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      oscillator.connect(gain);
      gain.connect(this.bus);
      gain.gain.setValueAtTime(0, cursor);
      gain.gain.linearRampToValueAtTime(0.055, cursor + Math.min(0.08, duration / 4));
      gain.gain.exponentialRampToValueAtTime(0.0001, cursor + Math.max(0.12, duration - 0.02));
      oscillator.start(cursor);
      oscillator.stop(cursor + duration);
      cursor += duration;
    }
    return true;
  }

  /** Wind modulates pad filter frequency. Wind in m/s. Subtle. */
  setWindLevel(metersPerSec) {
    if (!this.running || !this.padFilter) return;
    const norm = Math.max(0, Math.min(1, metersPerSec / 20));
    // Modest range: 400–1100 Hz so pad stays warm
    const target = 400 + norm * 700;
    const t = this.ctx.currentTime;
    this.padFilter.frequency.cancelScheduledValues(t);
    this.padFilter.frequency.linearRampToValueAtTime(target, t + 2);
  }
}
