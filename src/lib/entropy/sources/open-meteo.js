/**
 * Open-Meteo current weather → derived entropy.
 * Concatenates current temperature, wind speed, pressure, and humidity from
 * several rotating world cities; hashes into SHA-256 bytes. No API key.
 */

import { fetchJSON } from '../../http.js';

export const id = 'open-meteo';
export const displayName = 'Open-Meteo Planetary Weather';
export const flavor = 'weather';

const CITIES = [
  { name: 'Reykjavík',   lat: 64.13,  lon: -21.94 },
  { name: 'Ulaanbaatar', lat: 47.92,  lon: 106.92 },
  { name: 'Quito',       lat: -0.18,  lon: -78.47 },
  { name: 'Wellington',  lat: -41.29, lon: 174.78 },
  { name: 'Tromsø',      lat: 69.65,  lon: 18.96  },
];

const FIELDS = 'temperature_2m,wind_speed_10m,pressure_msl,relative_humidity_2m';

export async function fetchRaw(byteCount, { signal } = {}) {
  const results = await Promise.all(CITIES.map((city) => fetchCity(city, signal)));
  const okCities = results.filter((r) => r);
  if (okCities.length === 0) throw new Error('Open-Meteo: all city requests failed');

  const enc = new TextEncoder();
  const lines = okCities.map(cityLine).join('\n');
  const seed = new Uint8Array(enc.encode(lines));
  const bytes = await expand(seed, byteCount);

  return {
    bytes,
    extra: {
      cities: okCities.map((c) => ({
        name: c.name,
        temperature_c: c.current.temperature_2m,
        wind_speed: c.current.wind_speed_10m,
        pressure: c.current.pressure_msl,
        humidity: c.current.relative_humidity_2m,
      })),
      generated: okCities[0]?.current?.time || null,
    },
  };
}

async function fetchCity(city, signal) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=${FIELDS}`;
    const data = await fetchJSON(url, { signal });
    if (!data?.current) return null;
    return { name: city.name, current: data.current };
  } catch {
    return null;
  }
}

function cityLine(c) {
  const v = c.current;
  return `${c.name}|${v.temperature_2m}|${v.wind_speed_10m}|${v.pressure_msl}|${v.relative_humidity_2m}|${v.time}`;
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
  if (!extra || !extra.cities?.length) return 'Open-Meteo planetary weather';
  const names = extra.cities.map((c) => c.name);
  const list = names.length > 1
    ? `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`
    : names[0];
  return `Derived from current weather in ${list}.`;
}
