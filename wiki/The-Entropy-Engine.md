# The Entropy Engine

> *The whole point.*

The Entropy Engine is the single source of every random value used by every chamber in Sortilune. It is one file (`src/lib/entropy/index.js`), six source adapters (`src/lib/entropy/sources/*.js`), and one conversion module (`src/lib/entropy/convert.js`).

This page is the technical reference. For the chamber-by-chamber view, see each chamber's wiki page.

---

## Public API

```js
import entropy from './lib/entropy/index.js';

await entropy.request({
  kind: 'integer',          // 'integer' | 'float' | 'bytes' | 'choice' | 'permutation'
  range: [min, max],        // for integer
  count: 1,                 // how many values
  source: 'preferred',      // 'preferred' | 'nist-beacon' | 'usgs-seismic' | ...
  choices: [...],           // for kind='choice' / 'permutation'
});
```

Returns:

```js
{
  value: 42,                // or array, or chosen item, or permuted array
  provenance: {
    source_id: 'nist-beacon',
    source_name: 'NIST Randomness Beacon',
    flavor: 'beacon',
    description: 'NIST pulse #1786351 generated Wed, 13 May 2026 22:21:00 GMT; cryptographically signed by NIST.',
    fetched_at: '2026-05-13T22:23:31.790Z',
    raw: '878ad5cfa6a93859',                  // the exact bytes that produced your value
    signature: '5C7A7F2AE598...E1B2087CE3DA', // when the source provides one
    extra: { pulse_index: 1786351, pulse_uri: 'https://beacon.nist.gov/...', ... }
  }
}
```

The `provenance` field is what every chamber displays in its results, and what gets archived alongside every saved item.

Other functions:

- `entropy.getSourceStatus()` — returns the health of all six sources (last success, last error, last error message)
- `entropy.testAllSources()` — fires one request at each source in parallel; returns OK/ERR + latency
- `entropy.setEnabled({ 'nist-beacon': true, 'anu-quantum': false, ... })` — restrict the fallback chain
- `entropy.reset()` — clear caches (for the test page)

---

## The six sources

In **priority order** for `source: 'preferred'`:

### 1. NIST Randomness Beacon — `beacon`

- URL: `https://beacon.nist.gov/beacon/2.0/pulse/last`
- Returns: a 512-bit signed pulse, published every 60 seconds
- Best provenance of all sources. Each pulse is signed by NIST, archived forever, and the chain is public.
- For requests larger than 64 bytes, Sortilune extends the pulse using SHA-256 with a 32-bit counter (`SHA-256(pulse || u32(counter))`) and concatenates. Honestly flagged in provenance: `extra.expanded = true`.

### 2. USGS Earthquakes — `seismic`

- URL: `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson`
- Derives entropy from the past-hour feed: each feature's `(time, mag, lon, lat, depth)` is concatenated into a string, hashed with SHA-256, and expanded as needed.
- Provenance string reads, e.g., *"Derived from 4 earthquakes worldwide in the past hour, including a M5.3 65 km N of Namuac, Philippines."*
- Always-available fallback for chambers that need entropy when NIST is down.

### 3. Open-Meteo — `weather`

- URL: `https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lon>&current=temperature_2m,wind_speed_10m,pressure_msl,relative_humidity_2m`
- Fetched in parallel for 5 rotating world cities: Reykjavík, Ulaanbaatar, Quito, Wellington, Tromsø.
- Concatenates each city's four current readings, hashes, expands.
- Provenance string reads, e.g., *"Derived from current weather in Reykjavík, Ulaanbaatar, Quito, Wellington, and Tromsø."*

### 4. random.org — `atmospheric`

- URL: `https://www.random.org/integers/?num=<n>&min=0&max=255&col=1&base=10&format=plain&rnd=new`
- Returns N random bytes in plain text from a radio-noise antenna in Dublin.
- Free, no API key. Rate-limited per IP (~1000 reqs/day — more than enough for personal use).

### 5. ANU Quantum — `quantum`

- URL: `https://qrng.anu.edu.au/API/jsonI.php?length=<n>&type=uint8`
- Quantum vacuum-fluctuation entropy from the Australian National University.
- Historically unreliable public endpoint. The adapter wraps all calls in try/catch and silently demotes to the next source on any failure (404, 429, CORS, network).

### 6. On-device randomness — `system`

- `crypto.getRandomValues()` — the WebView's built-in cryptographic PRNG.
- Always works. Always **honestly labeled** in provenance as on-device cryptographic randomness from WebView2 (`crypto.getRandomValues`), with no network or public-provenance claim.
- It can be selected directly, moved to the front of the preferred chain in Settings, or reached as the final fallback when enabled external sources are unavailable. Every result labels it as on-device randomness.

---

## Conversion: bytes → kinds

The engine fetches raw bytes from a source, then converts them to the requested kind. `src/lib/entropy/convert.js` handles all conversions and is the only place modulo bias is dealt with.

### Integer in `[min, max]`

Rejection sampling. Compute the smallest power of 256 ≥ `(max-min+1)`, read that many bytes as a big-endian unsigned integer, *retry* if the value falls outside the largest multiple of the range that fits. This gives a uniform distribution with **no modulo bias**.

The engine allocates 8× the worst-case byte budget for retries. If 32 retries can't find a fit (cosmically unlikely), it throws `'rejection-sampling retry budget exhausted'`.

### Float in `[0, 1)`

Read 8 bytes as a uint64, divide by 2⁶⁴.

### Choice

Integer in `[0, choices.length - 1]`, return `choices[i]`.

### Permutation

Fisher-Yates using the integer logic above. For `n` items, draws `n-1` integers of decreasing range, swaps in place.

### Bytes

Returns the raw bytes directly (no conversion). Used by the Diary chamber to derive a question, word, number, color, and direction all from a single pulse.

---

## Caching & politeness

For each network source, the engine maintains:

- **A cached byte pool** of at least 64 bytes (the smallest fetch size).
- **A sliding read offset** — each request consumes the next N bytes from the pool.
- **A `fetchedAt` timestamp** — pool is considered fresh for 60 seconds.

Two requests within 60 s share the same source pulse but get *different* bytes from the pool. The provenance still references the same NIST pulse / quake set / weather snapshot; the `raw` field shows which slice was used.

The pool is refetched if (a) the requested byte count would exceed the remaining pool, or (b) more than 60 seconds have passed since the last fetch.

On-device randomness is generated immediately for every request. It does not use the network-source byte pool because `crypto.getRandomValues()` has no third-party quota or remote snapshot to preserve.

### Rate limit

Each network source has a soft rate limit of 10 fetches per minute, tracked in a sliding 60-second window. If the limit is reached, the engine throws and falls through to the next source. This is a politeness floor for the public services, not a security limit. On-device randomness is not rate-limited.

### Timeout

Each network request is wrapped in a 3-second timeout. If a source doesn't respond in 3 seconds, the engine moves on. With five network sources, the maximum wait before falling through to on-device randomness is about 15 seconds. On-device randomness is local and does not use this timeout.

---

## Fallback chain

```js
const PREFERRED_ORDER = [
  'nist-beacon',
  'usgs-seismic',
  'open-meteo',
  'random-org',
  'anu-quantum',
  'system',          // default final fallback
];
```

For `source: 'preferred'`, the engine tries each enabled source in order, catching errors and continuing. The preferred source can be moved to the front in Settings, including on-device randomness. An explicit source ID is strict: if that source is disabled or unavailable, the request fails instead of silently switching. Callers must opt into `fallback: true` when their UI explicitly promises “if available.”

The user can disable any source in **Settings → Entropy sources**. Disabled sources are filtered out of the chain before each request. On-device randomness is the default final entry unless it is selected as the preferred source. If all external sources are disabled while on-device randomness remains enabled, results use honest labeled local randomness; disabling every source makes entropy requests fail visibly.

---

## Provenance — what's in `extra`

The `extra` field is source-specific:

### `nist-beacon`
```js
extra: {
  pulse_index: 1786351,
  pulse_uri: 'https://beacon.nist.gov/beacon/2.0/pulse/by/pulseIndex/1786351',
  pulse_time: '2026-05-13T22:21:00.000Z',
  output_value: 'cbc91...c9c68',     // the full 128-hex-char pulse output
  signature: '5C7A7F2AE598...3DA',   // the NIST signature
  chain_index: 2,
  expanded: false                    // true if SHA-256 extended past 64 bytes
}
```

### `usgs-seismic`
```js
extra: {
  feed_url: 'https://earthquake.usgs.gov/...',
  count: 4,
  generated: '2026-05-13T22:00:00Z',
  highlight: { mag: 5.3, lat: 18.2, lon: 121.2, place: '65 km N of Namuac, Philippines' },
  ids: ['us6000abcd', 'us6000abce', ...]    // first 8 quake IDs
}
```

### `open-meteo`
```js
extra: {
  cities: [
    { name: 'Reykjavík', temperature_c: 4.2, wind_speed: 7.3, pressure: 1013.2, humidity: 87 },
    ...
  ],
  generated: '2026-05-13T22:00'
}
```

### `random-org`
```js
extra: { source_url: '...', fetched_count: 64 }
```

### `anu-quantum`
```js
extra: { source_url: '...', fetched_count: 64, type: 'uint8' }
```

### `system`
```js
extra: { generator: 'crypto.getRandomValues' }
```

---

## Source adapter interface

Each source is a small ES module that exports:

```js
export const id = 'nist-beacon';
export const displayName = 'NIST Randomness Beacon';
export const flavor = 'beacon';   // 'beacon' | 'quantum' | 'atmospheric' | 'seismic' | 'weather' | 'system'

export async function fetchRaw(byteCount) {
  // Returns { bytes: Uint8Array, extra: {...} } satisfying byteCount.
  // Throws on any failure — the engine handles fallback.
}

export function describe(extra) {
  // Builds the human-readable provenance string from the extra metadata.
}
```

Writing a new source is six fields and one function. See [`src/lib/entropy/sources/`](https://github.com/aivrar/sortilune/tree/main/src/lib/entropy/sources) for the existing implementations.

---

## Developer verification

Entropy selection, conversion, fallback, provenance, and source-specific behavior are covered by the automated tests under `tests/`. Run `npm test` from the repository root.

---

## Related

- [The Beacon](The-Beacon) — the chamber that requires NIST (no fallback) for a reproducible public-pulse checksum
- [The Archive](The-Archive) — how provenance objects get written to disk
- [FAQ — "Why these sources?"](FAQ#why-these-sources)
