/**
 * Convert raw entropy bytes into the requested kind.
 * Uses rejection sampling so integer draws are uniformly distributed across the
 * requested range — no modulo bias. If a draw exhausts its byte budget, the
 * caller must request more (the engine handles that).
 */

import { bytesToHex } from '../format.js';

/** Compute how many bytes are needed for a request of (kind, count, range, choices). */
export function neededBytes({ kind, count = 1, range, choices }) {
  switch (kind) {
    case 'bytes':
      return Math.max(1, count | 0);
    case 'float':
      return 8 * count;
    case 'integer': {
      const [lo, hi] = range || [0, 1];
      const span = BigInt(hi) - BigInt(lo) + 1n;
      const bpd = bytesPerDraw(span);
      // Allow up to 8× headroom for rejection sampling worst-case retries.
      return bpd * count * 8;
    }
    case 'choice': {
      const n = (choices && choices.length) || 0;
      if (n <= 0) return 0;
      const span = BigInt(n);
      return bytesPerDraw(span) * count * 8;
    }
    case 'permutation': {
      const n = (range && range[0]) || (choices && choices.length) || 0;
      // Fisher-Yates: n-1 random ints, max value n-1 → n
      let total = 0;
      for (let i = n - 1; i >= 1; i--) total += bytesPerDraw(BigInt(i + 1));
      return Math.max(8, total * 8);
    }
    default:
      throw new Error(`Unknown kind: ${kind}`);
  }
}

function bytesPerDraw(span) {
  if (span <= 1n) return 1;
  let n = 0;
  let v = span - 1n;
  while (v > 0n) { v >>= 8n; n++; }
  return Math.max(1, n);
}

/** Convert a byte stream into the requested kind. Returns { value, used }
 *  where `used` is the number of bytes consumed. */
export function convert(bytes, { kind, count = 1, range, choices }) {
  const reader = new ByteReader(bytes);

  if (kind === 'bytes') {
    const out = bytes.slice(0, count);
    return { value: count === 1 && out.length === 1 ? out[0] : Array.from(out), used: count };
  }

  if (kind === 'float') {
    const vals = [];
    for (let i = 0; i < count; i++) {
      const u = reader.readUint64();
      // Keep the top 53 bits so every representable result remains in [0, 1).
      const f = Number(u >> 11n) / 9007199254740992;
      vals.push(f);
    }
    return finalize(vals, count, reader);
  }

  if (kind === 'integer') {
    const [lo, hi] = range || [0, 1];
    const span = BigInt(hi) - BigInt(lo) + 1n;
    if (span <= 0n) throw new Error('integer range must have hi >= lo');
    const vals = [];
    for (let i = 0; i < count; i++) {
      const v = drawInt(reader, span);
      vals.push(Number(BigInt(lo) + v));
    }
    return finalize(vals, count, reader);
  }

  if (kind === 'choice') {
    if (!choices || !choices.length) throw new Error('choice requires non-empty choices');
    const span = BigInt(choices.length);
    const vals = [];
    for (let i = 0; i < count; i++) {
      const idx = Number(drawInt(reader, span));
      vals.push(choices[idx]);
    }
    return finalize(vals, count, reader);
  }

  if (kind === 'permutation') {
    const items = choices ? choices.slice() : Array.from({ length: range[0] || 0 }, (_, i) => i);
    for (let i = items.length - 1; i >= 1; i--) {
      const j = Number(drawInt(reader, BigInt(i + 1)));
      const t = items[i]; items[i] = items[j]; items[j] = t;
    }
    return { value: items, used: reader.consumed() };
  }

  throw new Error(`Unknown kind: ${kind}`);
}

function finalize(vals, count, reader) {
  return { value: count === 1 ? vals[0] : vals, used: reader.consumed() };
}

/** Rejection-sampled integer in [0, span). */
function drawInt(reader, span) {
  if (span <= 1n) return 0n;
  const bpd = bytesPerDrawBig(span);
  const max = 1n << BigInt(bpd * 8);
  const limit = max - (max % span); // largest multiple of span ≤ max
  // Up to ~32 retries before we declare insufficient entropy.
  for (let i = 0; i < 32; i++) {
    if (!reader.canRead(bpd)) throw new Error('insufficient entropy bytes');
    let v = 0n;
    for (let k = 0; k < bpd; k++) v = (v << 8n) | BigInt(reader.read());
    if (v < limit) return v % span;
  }
  throw new Error('rejection-sampling retry budget exhausted');
}

function bytesPerDrawBig(span) {
  let n = 0;
  let v = span - 1n;
  while (v > 0n) { v >>= 8n; n++; }
  return Math.max(1, n);
}

class ByteReader {
  constructor(bytes) { this.bytes = bytes; this.pos = 0; }
  read() {
    if (this.pos >= this.bytes.length) throw new Error('byte underflow');
    return this.bytes[this.pos++];
  }
  canRead(n) { return this.pos + n <= this.bytes.length; }
  readUint64() {
    if (!this.canRead(8)) throw new Error('byte underflow (uint64)');
    let v = 0n;
    for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(this.bytes[this.pos++]);
    return v;
  }
  consumed() { return this.pos; }
}

/** Convenience: format a Uint8Array as hex. */
export function asHex(bytes) { return bytesToHex(bytes); }
