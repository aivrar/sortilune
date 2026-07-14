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
import type {
  EntropyRequest,
  EntropyResult,
  EntropyService,
  LegacyEntropyProvenance,
} from '../../domain/contracts.js';

interface EntropyAdapter {
  id: string;
  displayName: string;
  flavor: string;
  fetchRaw(count: number, options: { signal: AbortSignal }): Promise<{ bytes: Uint8Array; extra?: Record<string, unknown> }>;
  describe(extra?: Record<string, unknown>): string;
}

interface CacheEntry {
  bytes: Uint8Array;
  extra?: Record<string, unknown>;
  fetchedAt: number;
  offset: number;
}

interface SourceStatus {
  lastSuccess: string | null;
  lastError: string | null;
  lastErrorMessage: string | null;
}

const ADAPTERS: Record<string, EntropyAdapter> = {
  [nistBeacon.id]:  nistBeacon as unknown as EntropyAdapter,
  [anuQuantum.id]:  anuQuantum as unknown as EntropyAdapter,
  [randomOrg.id]:   randomOrg as unknown as EntropyAdapter,
  [usgsSeismic.id]: usgsSeismic as unknown as EntropyAdapter,
  [openMeteo.id]:   openMeteo as unknown as EntropyAdapter,
  [system.id]:      system as unknown as EntropyAdapter,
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
const VALID_KINDS = new Set(['bytes', 'float', 'integer', 'choice', 'permutation']);

/** Per-source state. */
const cache = new Map();
const requestLog = new Map();     // source_id → array of timestamps
const status = new Map();         // source_id → { lastSuccess, lastError, lastErrorMessage }

for (const id of Object.keys(ADAPTERS)) {
  status.set(id, { lastSuccess: null, lastError: null, lastErrorMessage: null });
}

/** Main entry point. */
export async function request<TValue = unknown>(opts: EntropyRequest = {}): Promise<EntropyResult<TValue>> {
  const kind = opts.kind || 'integer';
  const count = opts.count ?? 1;
  const range = opts.range;
  const choices = opts.choices;
  if (!VALID_KINDS.has(kind)) throw new Error(`unknown entropy kind: ${kind}`);
  const maxCount = kind === 'bytes' ? 65_536 : 10_000;
  if (!Number.isSafeInteger(count) || count < 1 || count > maxCount) {
    throw new Error(`request count must be a safe integer between 1 and ${maxCount.toLocaleString('en-US')}`);
  }
  if (kind === 'integer' && (!Array.isArray(range) || range.length !== 2)) {
    throw new Error("request({kind:'integer'}) requires range: [min, max]");
  }
  if (kind === 'integer' && !range!.every(Number.isSafeInteger)) {
    throw new Error('integer ranges must contain safe integers');
  }
  if (kind === 'integer' && range![1] < range![0]) {
    throw new Error('integer range must have max >= min');
  }
  if ((kind === 'choice' || kind === 'permutation') && (!Array.isArray(choices) || choices.length === 0)) {
    if (kind === 'choice') {
      throw new Error("request({kind:'choice'}) requires a non-empty choices array");
    }
    throw new Error("request({kind:'permutation'}) requires a non-empty choices array");
  }
  if ((kind === 'choice' || kind === 'permutation') && choices && choices.length > 10_000) {
    throw new Error('choice and permutation inputs are limited to 10,000 items');
  }
  if (kind === 'permutation' && count !== 1) {
    throw new Error('permutation requests do not accept count other than 1');
  }
  const byteCount = neededBytes(opts as Parameters<typeof neededBytes>[0]);
  if (byteCount <= 0) throw new Error('zero-byte request');

  const order = resolveOrder(opts.source || 'preferred', opts.fallback === true);
  if (order.length === 0) throw new Error('Entropy: no requested sources are enabled');
  const errors: Array<{ source: string; error: string }> = [];
  for (const sourceId of order) {
    const adapter = ADAPTERS[sourceId];
    if (!adapter) continue;
    try {
      const { bytes, extra } = await drawFrom(adapter, byteCount);
      const { value } = convert(bytes, opts as Parameters<typeof convert>[1]);
      const provenance: LegacyEntropyProvenance = {
        source_id: adapter.id,
        source_name: adapter.displayName,
        flavor: adapter.flavor,
        description: adapter.describe(extra),
        fetched_at: new Date().toISOString(),
        raw: bytesToHex(bytes),
        signature: typeof extra?.signature === 'string' ? extra.signature : null,
        extra: extra || {},
      };
      noteSuccess(adapter.id);
      return { value: value as TValue, provenance };
    } catch (err) {
      noteError(adapter.id, err);
      errors.push({ source: adapter.id, error: errorMessage(err) });
      // continue to next source
    }
  }
  const detail = errors.map((e) => `${e.source}: ${e.error}`).join(' | ');
  throw new Error(`Entropy: all sources failed. ${detail}`);
}

/** Enable/disable individual sources. */
let _enabledMap: Readonly<Record<string, boolean>> | null = null;
export function setEnabled(map: Readonly<Record<string, boolean>> | null): void { _enabledMap = map ? { ...map } : null; }
let _preferredSource: string | null = null;
export function setPreferred(source: string | null): void {
  _preferredSource = source && ADAPTERS[source] ? source : null;
}
function isEnabled(id: string): boolean {
  if (!_enabledMap) return true;
  return _enabledMap[id] !== false;
}

/** Get the current source health status (for the Settings panel). */
export function getSourceStatus(): Array<SourceStatus & { id: string; displayName: string; flavor: string }> {
  return Array.from(Object.keys(ADAPTERS)).map((id) => {
    const adapter = ADAPTERS[id]!;
    return {
      id,
      displayName: adapter.displayName,
      flavor: adapter.flavor,
      ...(status.get(id) || { lastSuccess: null, lastError: null, lastErrorMessage: null }),
    };
  });
}

/** One-shot health check across all sources. */
export async function testAllSources(): Promise<Array<{ id: string; ok: boolean; ms: number; error?: string }>> {
  const out: Array<{ id: string; ok: boolean; ms: number; error?: string }> = [];
  for (const id of Object.keys(ADAPTERS)) {
    const adapter = ADAPTERS[id]!;
    const t0 = performance.now();
    try {
      await drawFrom(adapter, 16, { forceFresh: true });
      noteSuccess(id);
      out.push({ id, ok: true, ms: Math.round(performance.now() - t0) });
    } catch (err) {
      noteError(id, err);
      out.push({ id, ok: false, ms: Math.round(performance.now() - t0), error: errorMessage(err) });
    }
  }
  return out;
}

function resolveOrder(source: string, allowFallback: boolean): string[] {
  const order = (() => {
    if (source === 'preferred' || source === 'any') {
      return _preferredSource
        ? [_preferredSource, ...PREFERRED_ORDER.filter((id) => id !== _preferredSource)]
        : PREFERRED_ORDER;
    }
    if (source === 'system') return [system.id];
    if (ADAPTERS[source]) {
      if (!allowFallback) return [source];
      return [source, ...PREFERRED_ORDER.filter((id) => id !== source)];
    }
    const aliasId = Object.keys(ADAPTERS).find((id) => ADAPTERS[id]!.flavor === source);
    if (aliasId) {
      if (!allowFallback) return [aliasId];
      return [aliasId, ...PREFERRED_ORDER.filter((id) => id !== aliasId)];
    }
    return [];
  })();
  return order.filter((id) => isEnabled(id));
}

async function drawFrom(
  adapter: EntropyAdapter,
  byteCount: number,
  { forceFresh = false }: { forceFresh?: boolean } = {},
): Promise<{ bytes: Uint8Array; extra?: Record<string, unknown> }> {
  if (adapter.id === system.id) {
    // crypto.getRandomValues() is local, immediate, and does not consume a
    // third-party quota. Caching and a network-style requests-per-minute limit
    // only make normal repeated local use fail after a handful of drawings.
    const result = await adapter.fetchRaw(byteCount, { signal: new AbortController().signal });
    if (!(result.bytes instanceof Uint8Array) || result.bytes.length < byteCount) {
      throw new Error(`${adapter.id} returned only ${result.bytes?.length ?? 0} of ${byteCount} bytes`);
    }
    return {
      bytes: new Uint8Array(result.bytes.subarray(0, byteCount)),
      ...(result.extra ? { extra: result.extra } : {}),
    };
  }
  enforceRateLimit(adapter.id);

  let entry = cache.get(adapter.id);
  const fresh = !forceFresh && entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS;
  const enough = fresh && entry.offset + byteCount <= entry.bytes.length;
  if (!enough) {
    const fetchSize = Math.max(byteCount, FETCH_MIN_BYTES);
    const { bytes, extra } = await withTimeout(
      (signal: AbortSignal) => adapter.fetchRaw(fetchSize, { signal }),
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

function enforceRateLimit(id: string): void {
  const now = Date.now();
  let log = requestLog.get(id);
  if (!log) { log = []; requestLog.set(id, log); }
  while (log.length && now - log[0] > 60_000) log.shift();
  if (log.length >= RATE_LIMIT_PER_MIN) {
    throw new Error(`local rate limit reached (${RATE_LIMIT_PER_MIN}/min)`);
  }
}

function noteRequest(id: string): void {
  const log = requestLog.get(id) || [];
  log.push(Date.now());
  requestLog.set(id, log);
}

function noteSuccess(id: string): void {
  const s: SourceStatus = status.get(id) || { lastSuccess: null, lastError: null, lastErrorMessage: null };
  s.lastSuccess = new Date().toISOString();
  s.lastError = null;
  s.lastErrorMessage = null;
  status.set(id, s);
}

function noteError(id: string, err: unknown): void {
  const s: SourceStatus = status.get(id) || { lastSuccess: null, lastError: null, lastErrorMessage: null };
  s.lastError = new Date().toISOString();
  s.lastErrorMessage = errorMessage(err);
  status.set(id, s);
}

/** Clear caches (used by the test panel). */
export function reset(): void {
  cache.clear();
  requestLog.clear();
}

/** Convenience entry point used by chambers. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const entropy: EntropyService = { request, getSourceStatus, testAllSources, reset, setEnabled, setPreferred };
export default entropy;
