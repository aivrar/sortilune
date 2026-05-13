/**
 * The Entropy Engine.
 *
 * Public API:
 *   await entropy.request({ kind, range, count, source, choices })
 *   → { value, provenance }
 *
 * Sources are tried in priority order with per-source timeout and graceful
 * fallback. Results are cached per source for 60 s and a sliding byte-offset
 * advances on each draw so two requests within a minute legitimately share a
 * pulse but yield different bytes. Provenance always reflects the actual
 * source that served the request.
 */

import { withTimeout } from '../http.js';
import { neededBytes, convert } from './convert.js';
import { bytesToHex } from '../format.js';

import * as nistBeacon  from './sources/nist-beacon.js';
import * as anuQuantum  from './sources/anu-quantum.js';
import * as randomOrg   from './sources/random-org.js';
import * as usgsSeismic from './sources/usgs-seismic.js';
import * as openMeteo   from './sources/open-meteo.js';
import * as system      from './sources/system.js';

const ADAPTERS = {
  [nistBeacon.id]:  nistBeacon,
  [anuQuantum.id]:  anuQuantum,
  [randomOrg.id]:   randomOrg,
  [usgsSeismic.id]: usgsSeismic,
  [openMeteo.id]:   openMeteo,
  [system.id]:      system,
};

/** Priority order for `source: 'preferred'`. NIST first; system always last. */
const PREFERRED_ORDER = [
  nistBeacon.id,
  usgsSeismic.id,
  openMeteo.id,
  randomOrg.id,
  anuQuantum.id,
  system.id,
];

const SOURCE_TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 60_000;
const FETCH_MIN_BYTES = 64;       // always fetch at least this much
const RATE_LIMIT_PER_MIN = 10;

/** Per-source state. */
const cache = new Map();
const requestLog = new Map();     // source_id → array of timestamps
const status = new Map();         // source_id → { lastSuccess, lastError, lastErrorMessage }

for (const id of Object.keys(ADAPTERS)) {
  status.set(id, { lastSuccess: null, lastError: null, lastErrorMessage: null });
}

/** Main entry point. */
export async function request(opts = {}) {
  const kind = opts.kind || 'integer';
  if (kind === 'integer' && (!opts.range || opts.range.length !== 2)) {
    throw new Error("request({kind:'integer'}) requires range: [min, max]");
  }
  if (kind === 'choice' && !(opts.choices && opts.choices.length)) {
    throw new Error("request({kind:'choice'}) requires a non-empty choices array");
  }
  const byteCount = neededBytes(opts);
  if (byteCount <= 0) throw new Error('zero-byte request');

  const order = resolveOrder(opts.source || 'preferred');
  const errors = [];
  for (const sourceId of order) {
    const adapter = ADAPTERS[sourceId];
    if (!adapter) continue;
    try {
      const { bytes, extra } = await drawFrom(adapter, byteCount);
      const { value } = convert(bytes, opts);
      const provenance = {
        source_id: adapter.id,
        source_name: adapter.displayName,
        flavor: adapter.flavor,
        description: adapter.describe(extra),
        fetched_at: new Date().toISOString(),
        raw: bytesToHex(bytes),
        signature: extra?.signature || null,
        extra: extra || {},
      };
      noteSuccess(adapter.id);
      return { value, provenance };
    } catch (err) {
      noteError(adapter.id, err);
      errors.push({ source: adapter.id, error: String(err?.message || err) });
      // continue to next source
    }
  }
  const detail = errors.map((e) => `${e.source}: ${e.error}`).join(' | ');
  throw new Error(`Entropy: all sources failed. ${detail}`);
}

/** Enable/disable individual sources. */
let _enabledMap = null;
export function setEnabled(map) { _enabledMap = map ? { ...map } : null; }
function isEnabled(id) {
  if (!_enabledMap) return true;
  return _enabledMap[id] !== false;
}

/** Get the current source health status (for the Settings panel). */
export function getSourceStatus() {
  return Array.from(Object.keys(ADAPTERS)).map((id) => ({
    id,
    displayName: ADAPTERS[id].displayName,
    flavor: ADAPTERS[id].flavor,
    ...(status.get(id) || {}),
  }));
}

/** One-shot health check across all sources. */
export async function testAllSources() {
  const out = [];
  for (const id of Object.keys(ADAPTERS)) {
    const t0 = performance.now();
    try {
      await drawFrom(ADAPTERS[id], 16);
      out.push({ id, ok: true, ms: Math.round(performance.now() - t0) });
    } catch (err) {
      out.push({ id, ok: false, ms: Math.round(performance.now() - t0), error: String(err?.message || err) });
    }
  }
  return out;
}

function resolveOrder(source) {
  const order = (() => {
    if (source === 'preferred' || source === 'any') return PREFERRED_ORDER;
    if (source === 'system') return [system.id];
    if (ADAPTERS[source]) {
      const rest = PREFERRED_ORDER.filter((id) => id !== source);
      return [source, ...rest];
    }
    const aliasId = Object.keys(ADAPTERS).find((id) => ADAPTERS[id].flavor === source);
    if (aliasId) {
      const rest = PREFERRED_ORDER.filter((id) => id !== aliasId);
      return [aliasId, ...rest];
    }
    return PREFERRED_ORDER;
  })();
  // Filter out user-disabled sources, but always keep system as a last resort
  const filtered = order.filter((id) => isEnabled(id));
  if (filtered.length === 0) return [system.id];
  return filtered;
}

async function drawFrom(adapter, byteCount) {
  enforceRateLimit(adapter.id);

  let entry = cache.get(adapter.id);
  const fresh = entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS;
  const enough = fresh && entry.offset + byteCount <= entry.bytes.length;
  if (!enough) {
    const fetchSize = Math.max(byteCount, FETCH_MIN_BYTES);
    const { bytes, extra } = await withTimeout(
      adapter.fetchRaw(fetchSize),
      SOURCE_TIMEOUT_MS,
      adapter.displayName,
    );
    if (!(bytes instanceof Uint8Array) || bytes.length < fetchSize) {
      throw new Error(`${adapter.id} returned only ${bytes?.length ?? 0} of ${fetchSize} bytes`);
    }
    entry = { bytes, extra, fetchedAt: Date.now(), offset: 0 };
    cache.set(adapter.id, entry);
    noteRequest(adapter.id);
  }
  const slice = entry.bytes.subarray(entry.offset, entry.offset + byteCount);
  entry.offset += byteCount;
  return { bytes: new Uint8Array(slice), extra: entry.extra };
}

function enforceRateLimit(id) {
  const now = Date.now();
  let log = requestLog.get(id);
  if (!log) { log = []; requestLog.set(id, log); }
  while (log.length && now - log[0] > 60_000) log.shift();
  if (log.length >= RATE_LIMIT_PER_MIN) {
    throw new Error(`${id}: local rate limit reached (${RATE_LIMIT_PER_MIN}/min)`);
  }
}

function noteRequest(id) {
  const log = requestLog.get(id) || [];
  log.push(Date.now());
  requestLog.set(id, log);
}

function noteSuccess(id) {
  const s = status.get(id) || {};
  s.lastSuccess = new Date().toISOString();
  s.lastError = null;
  s.lastErrorMessage = null;
  status.set(id, s);
}

function noteError(id, err) {
  const s = status.get(id) || {};
  s.lastError = new Date().toISOString();
  s.lastErrorMessage = String(err?.message || err);
  status.set(id, s);
}

/** Clear caches (used by the test panel). */
export function reset() {
  cache.clear();
  requestLog.clear();
}

/** Convenience entry point used by chambers. */
export default { request, getSourceStatus, testAllSources, reset, setEnabled };
