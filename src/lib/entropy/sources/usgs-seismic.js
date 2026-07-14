/**
 * USGS earthquakes feed → derived entropy.
 * Hashes the concatenated (time, magnitude, longitude, latitude, depth) of all
 * earthquakes in the past hour into SHA-256 bytes. Always available.
 */

import { fetchJSON } from '../../http.js';

export const id = 'usgs-seismic';
export const displayName = 'USGS Earthquake Feed';
export const flavor = 'seismic';

const FEED_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson';

export async function fetchRaw(byteCount, { signal } = {}) {
  const data = await fetchJSON(FEED_URL, { signal });
  const features = Array.isArray(data?.features) ? data.features : [];
  if (features.length === 0) throw new Error('USGS feed returned no earthquakes');

  const enc = new TextEncoder();
  const lines = features.map(featureLine).join('\n');
  const seed = new Uint8Array(enc.encode(lines));

  const bytes = await expand(seed, byteCount);

  const highlight = pickHighlight(features);

  return {
    bytes,
    extra: {
      feed_url: FEED_URL,
      count: features.length,
      generated: data.metadata?.generated,
      highlight,
      ids: features.slice(0, 8).map((f) => f.id),
    },
  };
}

function featureLine(f) {
  const p = f.properties || {};
  const c = f.geometry?.coordinates || [];
  return [p.time ?? '', p.mag ?? '', c[0] ?? '', c[1] ?? '', c[2] ?? ''].join('|');
}

function pickHighlight(features) {
  let best = null;
  for (const f of features) {
    const m = f.properties?.mag;
    if (typeof m !== 'number') continue;
    if (!best || m > best.mag) {
      const c = f.geometry?.coordinates || [];
      best = { mag: m, lon: c[0], lat: c[1], place: f.properties.place || '' };
    }
  }
  return best;
}

async function expand(seed, n) {
  const out = new Uint8Array(n);
  let offset = 0;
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
  if (!extra) return 'USGS earthquake feed';
  const h = extra.highlight;
  const big = h && typeof h.mag === 'number'
    ? `, including a M${h.mag.toFixed(1)} ${h.place || `at ${h.lat?.toFixed(1)}°N, ${h.lon?.toFixed(1)}°E`}`
    : '';
  return `Derived from ${extra.count} earthquake${extra.count === 1 ? '' : 's'} worldwide in the past hour${big}.`;
}
