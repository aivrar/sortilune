/**
 * random.org plaintext integer endpoint. Atmospheric radio noise.
 * No API key; ~1000 reqs/day per IP (politely cached upstream).
 */

import { fetchText } from '../../http.js';

export const id = 'random-org';
export const displayName = 'random.org Atmospheric Noise';
export const flavor = 'atmospheric';

export async function fetchRaw(byteCount, { signal } = {}) {
  const n = Math.max(1, byteCount | 0);
  const url = `https://www.random.org/integers/?num=${n}&min=0&max=255&col=1&base=10&format=plain&rnd=new`;
  const text = await fetchText(url, { signal });
  if (/Error/i.test(text)) {
    throw new Error(`random.org returned an error response: ${text.slice(0, 80)}`);
  }
  const lines = text.split(/\s+/).filter(Boolean);
  if (lines.length < n) {
    throw new Error(`random.org returned ${lines.length} values, wanted ${n}`);
  }
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = parseInt(lines[i], 10);
    if (Number.isNaN(v) || v < 0 || v > 255) {
      throw new Error(`random.org: non-byte value at index ${i}: ${lines[i]}`);
    }
    bytes[i] = v;
  }
  return {
    bytes,
    extra: {
      source_url: url,
      fetched_count: n,
    },
  };
}

export function describe(extra) {
  return 'random.org atmospheric radio noise; ' +
    `${extra?.fetched_count ?? '?'} byte${extra?.fetched_count === 1 ? '' : 's'} sampled from a radio-noise antenna in Dublin.`;
}
