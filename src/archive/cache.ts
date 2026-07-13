import type { CompactArchiveRecord } from './compact-index.js';
import * as storage from '../lib/fs.js';

export const ARCHIVE_CACHE_PATH = 'archive/_sortilune/cache/archive-index-v1.json';
const CACHE_NAME = 'archive-index-v1.json';
const MAX_CACHE_RECORDS = 25_000;
const COMPACT_RECORD_KEYS = new Set([
  'id', 'chamber', 'type', 'at', 'summary', 'path', 'filename', 'source', 'source_label',
  'pack', 'project', 'title', 'tags', 'collections', 'favorite', 'hidden', 'relation_ids',
  'relation_kinds', 'search_text',
]);
const ARCHIVE_CHAMBERS = new Set([
  'today', 'oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon', 'lottery',
]);

export interface ArchiveCacheSnapshot {
  schema: 'sortilune.archive-index-cache';
  schema_version: 1;
  generated_at: string;
  source_count: number;
  records: CompactArchiveRecord[];
}

interface CacheTransport {
  readText(rel: string): Promise<string | null>;
  writeArchiveCache(name: string, bytes: Uint8Array): Promise<string>;
  clearArchiveCache(): Promise<number>;
}

export class ArchiveCacheRepository {
  readonly #transport: CacheTransport;

  constructor(transport: CacheTransport = storage) {
    this.#transport = transport;
  }

  async load(): Promise<ArchiveCacheSnapshot | null> {
    const text = await this.#transport.readText(ARCHIVE_CACHE_PATH);
    if (text == null) return null;
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return null;
    }
    return isCacheSnapshot(value) ? cloneSnapshot(value) : null;
  }

  async save(records: CompactArchiveRecord[], sourceCount: number): Promise<ArchiveCacheSnapshot> {
    const snapshot: ArchiveCacheSnapshot = {
      schema: 'sortilune.archive-index-cache',
      schema_version: 1,
      generated_at: new Date().toISOString(),
      source_count: sourceCount,
      records: records.map(stripPrivateFields),
    };
    const bytes = new TextEncoder().encode(`${JSON.stringify(snapshot)}\n`);
    await this.#transport.writeArchiveCache(CACHE_NAME, bytes);
    return cloneSnapshot(snapshot);
  }

  clear(): Promise<number> {
    return this.#transport.clearArchiveCache();
  }
}

function isCacheSnapshot(value: unknown): value is ArchiveCacheSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<ArchiveCacheSnapshot>;
  return candidate.schema === 'sortilune.archive-index-cache'
    && candidate.schema_version === 1
    && boundedString(candidate.generated_at, 64)
    && !Number.isNaN(Date.parse(candidate.generated_at as string))
    && Number.isInteger(candidate.source_count)
    && (candidate.source_count ?? -1) >= 0
    && (candidate.source_count ?? Infinity) <= MAX_CACHE_RECORDS
    && Array.isArray(candidate.records)
    && candidate.records.length <= MAX_CACHE_RECORDS
    && candidate.records.every(isCompactRecord);
}

function isCompactRecord(value: unknown): value is CompactArchiveRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return keys.every((key) => COMPACT_RECORD_KEYS.has(key))
    && boundedString(record.id, 128, 1)
    && boundedString(record.chamber, 32, 1)
    && ARCHIVE_CHAMBERS.has(record.chamber as string)
    && boundedString(record.type, 96, 1)
    && boundedString(record.at, 64, 1)
    && !Number.isNaN(Date.parse(record.at as string))
    && boundedString(record.summary, 500, 1)
    && boundedString(record.path, 520, 1)
    && /^archive\/(?:today|oracle|decider|diary|constraint|canvas|symphony|beacon|lottery)\/[^/]+\.(?:json|md)$/u.test(record.path as string)
    && optionalString(record.filename, 260)
    && optionalString(record.source, 128)
    && optionalString(record.source_label, 240)
    && optionalString(record.pack, 240)
    && optionalString(record.project, 128)
    && optionalString(record.title, 240)
    && optionalString(record.search_text, 128_000)
    && optionalBoolean(record.favorite)
    && optionalBoolean(record.hidden)
    && stringArray(record.tags, 32, 64)
    && stringArray(record.collections, 32, 120)
    && stringArray(record.relation_ids, 256, 128)
    && stringArray(record.relation_kinds, 256, 96)
    && record.private_search_text === undefined;
}

function boundedString(value: unknown, maximum: number, minimum = 0): value is string {
  return typeof value === 'string' && value.length >= minimum && value.length <= maximum;
}

function optionalString(value: unknown, maximum: number): boolean {
  return value === undefined || boundedString(value, maximum);
}

function optionalBoolean(value: unknown): boolean {
  return value === undefined || typeof value === 'boolean';
}

function stringArray(value: unknown, maximum: number, length: number): boolean {
  return value === undefined || (Array.isArray(value)
    && value.length <= maximum
    && value.every((entry) => typeof entry === 'string' && entry.length <= length));
}

function stripPrivateFields(record: CompactArchiveRecord): CompactArchiveRecord {
  const { private_search_text: _private, ...safe } = record;
  return structuredClone(safe);
}

function cloneSnapshot(snapshot: ArchiveCacheSnapshot): ArchiveCacheSnapshot {
  return structuredClone(snapshot);
}

export const archiveCacheRepository = new ArchiveCacheRepository();
