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

import { SYMPHONY_ATMOSPHERE } from '../../symphony/score.js';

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
    const fundamental = SYMPHONY_ATMOSPHERE.fundamental_hz;
    const detunes = [-7, +7];
    this.padOscs = [];
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0;
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = SYMPHONY_ATMOSPHERE.filter_hz;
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
    this.padGain.gain.linearRampToValueAtTime(SYMPHONY_ATMOSPHERE.gain, t + 6);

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

  /** Consume a complete deterministic SymphonyScore event. */
  playScoreEvent(event) {
    if (!this.running || !this.ctx || !this.bus || !event) return false;
    if (event.modulation?.filter_hz != null) this.setFilterFrequency(event.modulation.filter_hz);
    for (const voice of event.voices || []) this.playVoice(voice);
    return true;
  }

  playVoice(voice) {
    if (!this.running || !this.ctx || !this.bus) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + Math.max(0, voice.offset_ms || 0) / 1000;
    const duration = Math.max(0.001, voice.duration_ms / 1000);
    const attack = Math.min(duration, Math.max(0.001, voice.attack_ms / 1000));
    const oscillator = ctx.createOscillator();
    oscillator.type = voice.waveform || 'sine';
    oscillator.frequency.value = voice.frequency_hz;
    oscillator.detune.value = voice.detune_cents || 0;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) panner.pan.value = Math.max(-1, Math.min(1, voice.pan || 0));
    oscillator.connect(gain);
    if (panner) { gain.connect(panner); panner.connect(this.bus); }
    else gain.connect(this.bus);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, voice.gain), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  setFilterFrequency(target) {
    if (!this.running || !this.padFilter) return;
    const t = this.ctx.currentTime;
    this.padFilter.frequency.cancelScheduledValues(t);
    this.padFilter.frequency.linearRampToValueAtTime(Math.max(20, Math.min(24000, target)), t + 2);
  }
}
