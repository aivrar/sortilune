/** SHA-256 helpers using crypto.subtle. */

import { bytesToHex } from './format.js';

export async function sha256(input) {
  let bytes;
  if (input instanceof Uint8Array) bytes = input;
  else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else bytes = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return new Uint8Array(digest);
}

export async function sha256Hex(input) {
  return bytesToHex(await sha256(input));
}

/** Convenience: hash an arbitrary list of strings/bytes concatenated with a separator. */
export async function sha256Concat(parts, sep = '\x00') {
  const enc = new TextEncoder();
  const pieces = [];
  for (const p of parts) {
    if (p instanceof Uint8Array) pieces.push(p);
    else if (p instanceof ArrayBuffer) pieces.push(new Uint8Array(p));
    else pieces.push(enc.encode(String(p)));
    pieces.push(enc.encode(sep));
  }
  const total = pieces.reduce((n, b) => n + b.length, 0);
  const buf = new Uint8Array(total);
  let o = 0;
  for (const b of pieces) { buf.set(b, o); o += b.length; }
  return sha256Hex(buf);
}
