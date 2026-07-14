/**
 * NIST Randomness Beacon v2.0.
 * Returns a cryptographically signed 512-bit (64-byte) pulse every 60 seconds.
 * Best provenance of all sources — signed by NIST, archived forever.
 */

import { fetchJSON } from '../../http.js';
import { hexToBytes } from '../../format.js';

export const id = 'nist-beacon';
export const displayName = 'NIST Randomness Beacon';
export const flavor = 'beacon';

const LAST_PULSE_URL = 'https://beacon.nist.gov/beacon/2.0/pulse/last';

export async function fetchRaw(byteCount, { signal } = {}) {
  const data = await fetchJSON(LAST_PULSE_URL, { signal });
  const pulse = data?.pulse;
  if (!pulse || !pulse.outputValue) {
    throw new Error('NIST Beacon: missing pulse.outputValue in response');
  }
  const pulseBytes = hexToBytes(pulse.outputValue);
  const bytes = await expand(pulseBytes, byteCount);
  return {
    bytes,
    extra: {
      pulse_index: pulse.pulseIndex,
      pulse_uri: pulse.uri,
      pulse_time: pulse.timeStamp,
      output_value: pulse.outputValue,
      signature: pulse.signatureValue || null,
      chain_index: pulse.chainIndex,
      expanded: byteCount > pulseBytes.length,
    },
  };
}

async function expand(seed, n) {
  if (n <= seed.length) return seed.slice(0, n);
  const out = new Uint8Array(n);
  out.set(seed, 0);
  let offset = seed.length;
  let counter = 0;
  while (offset < n) {
    const buf = new Uint8Array(seed.length + 4);
    buf.set(seed, 0);
    new DataView(buf.buffer).setUint32(seed.length, counter, false);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
    const take = Math.min(32, n - offset);
    out.set(digest.subarray(0, take), offset);
    offset += take;
    counter++;
  }
  return out;
}

export function describe(extra) {
  if (!extra) return 'NIST Randomness Beacon';
  const t = extra.pulse_time ? new Date(extra.pulse_time).toUTCString() : 'unknown time';
  const tag = extra.expanded ? ' (output extended via SHA-256 expansion)' : '';
  return `NIST pulse #${extra.pulse_index} generated ${t}; cryptographically signed by NIST${tag}.`;
}
