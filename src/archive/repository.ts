import type {
  AlgorithmReference,
  ArchiveRecord,
  AssetMediaType,
  AssetReference,
  JsonValue,
  PackReference,
  Provenance,
  Relation,
} from '../domain/archive-record.js';
import { createStableId, nowRfc3339, parseRfc3339Timestamp, parseSha256Hex, stableIdFromText } from '../domain/identifiers.js';
import { validateArchiveRecord } from '../schemas/validate.js';
import * as storage from '../lib/fs.js';
import { normalizeLegacyDiary, normalizeLegacyJson } from './legacy.js';

export const ARCHIVE_CHAMBERS = [
  'today',
  'oracle',
  'decider',
  'diary',
  'constraint',
  'canvas',
  'symphony',
  'beacon',
  'lottery',
  'practice',
] as const;

export type ArchiveChamber = typeof ARCHIVE_CHAMBERS[number];

interface ArchiveTransport {
  writeBatch(files: Array<{ rel: string; bytes: Uint8Array }>): Promise<string[]>;
  writeBytes(rel: string, bytes: Uint8Array): Promise<string>;
  readText(rel: string): Promise<string | null>;
  listDir(rel: string): Promise<Array<{ name: string; isFile?: boolean; isDirectory?: boolean }>>;
  isAvailable(): Promise<boolean>;
  revealArchive(): Promise<string>;
  exists?(rel: string): Promise<boolean>;
}

export interface ArchiveAssetDraft {
  role: string;
  mediaType: AssetMediaType;
  extension: 'svg' | 'png' | 'json' | 'md' | 'wav';
  content: string | Uint8Array;
  width?: number;
  height?: number;
}

export interface ArchiveRecordDraft {
  chamber: ArchiveChamber;
  type: string;
  createdAt?: string;
  summary: string;
  payload: unknown;
  provenance?: unknown | unknown[];
  relations?: Relation[];
  assets?: ArchiveAssetDraft[];
  /** Stable repository-owned overwrite slot, used only for mutable workflows such as Diary autosave. */
  logicalKey?: string;
  /** Reject an existing logical slot instead of replacing it. */
  immutableLogicalKey?: boolean;
  algorithm?: AlgorithmReference;
  /** Immutable imported-content identity and selected snapshot. */
  pack?: PackReference;
}

export interface SavedArchiveRecord {
  path: string;
  record: ArchiveRecord;
}

export type ArchiveSavedListener = (
  saved: SavedArchiveRecord,
  draft: Readonly<ArchiveRecordDraft>,
) => void | Promise<void>;

export interface ArchiveReadError {
  status: 'error';
  chamber: string;
  filename: string;
  path: string;
  summary: string;
  type: 'archive-error';
  at: string;
  error: string;
  data: null;
}

export interface NormalizedArchiveItem {
  status: 'ok';
  legacy: boolean;
  filename: string;
  path: string;
  id: string;
  chamber: string;
  type: string;
  created_at: string;
  at: string;
  summary: string;
  payload: JsonValue;
  provenance: Provenance[];
  relations: Relation[];
  assets: AssetReference[];
  data: JsonValue;
  record: ArchiveRecord;
}

export type ArchiveItem = NormalizedArchiveItem | ArchiveReadError;

export interface ArchiveDescriptor {
  chamber: ArchiveChamber;
  name: string;
  path: string;
}

const textEncoder = new TextEncoder();
const MEDIA_TYPE_BY_EXTENSION: Record<ArchiveAssetDraft['extension'], AssetMediaType> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  json: 'application/json',
  md: 'text/markdown',
  wav: 'audio/wav',
};

export class ArchiveRepository {
  readonly #transport: ArchiveTransport;
  readonly #savedListeners = new Set<ArchiveSavedListener>();

  constructor(transport: ArchiveTransport = storage) {
    this.#transport = transport;
  }

  async save(draft: ArchiveRecordDraft): Promise<SavedArchiveRecord> {
    assertIdentifier(draft.chamber, 'chamber');
    assertIdentifier(draft.type, 'record type');
    const summary = String(draft.summary ?? '').trim();
    if (!summary || summary.length > 2_000) throw new TypeError('archive summary must contain 1 to 2,000 characters');

    if (draft.logicalKey !== undefined && (!draft.logicalKey || draft.logicalKey.length > 256)) {
      throw new TypeError('archive logical key must contain 1 to 256 characters');
    }
    if (draft.logicalKey && (draft.assets?.length ?? 0) > 0) {
      throw new TypeError('mutable archive slots cannot contain assets');
    }
    if (draft.immutableLogicalKey && !draft.logicalKey) {
      throw new TypeError('immutable logical slots require a logical key');
    }
    if ((draft.assets?.length ?? 0) > 63) {
      throw new TypeError('an archive record can write at most 63 assets in one transaction');
    }
    const id = draft.logicalKey
      ? await stableIdFromText(`${draft.chamber}\0${draft.type}\0${draft.logicalKey}`)
      : createStableId();
    const createdAt = draft.createdAt ? parseRfc3339Timestamp(draft.createdAt) : nowRfc3339();
    const stamp = fileSafeTimestamp(createdAt);
    const prefix = `archive/${draft.chamber}/${stamp}__${draft.type}_${id}`;
    const assetFiles: Array<{ rel: string; bytes: Uint8Array }> = [];
    const assets: AssetReference[] = [];

    for (const asset of draft.assets ?? []) {
      assertIdentifier(asset.role, 'asset role');
      if (MEDIA_TYPE_BY_EXTENSION[asset.extension] !== asset.mediaType) {
        throw new TypeError(`asset extension .${asset.extension} does not match ${asset.mediaType}`);
      }
      const assetId = createStableId();
      const bytes = typeof asset.content === 'string' ? textEncoder.encode(asset.content) : asset.content;
      if (!(bytes instanceof Uint8Array)) throw new TypeError('asset content must be text or bytes');
      const path = `${prefix}__${asset.role}_${assetId}.${asset.extension}`;
      const reference: AssetReference = {
        id: assetId,
        role: asset.role,
        media_type: asset.mediaType,
        path,
        sha256: parseSha256Hex(await sha256(bytes)),
        bytes: bytes.byteLength,
      };
      if (asset.width !== undefined) reference.width = asset.width;
      if (asset.height !== undefined) reference.height = asset.height;
      assets.push(reference);
      assetFiles.push({ rel: path, bytes });
    }

    const record: ArchiveRecord = {
      schema: 'sortilune.archive-record',
      schema_version: 1,
      id,
      chamber: draft.chamber,
      type: draft.type,
      created_at: createdAt,
      summary,
      payload: toJsonValue(draft.payload),
      provenance: normalizeProvenance(draft.provenance),
      relations: toJsonValue(draft.relations ?? []) as unknown as Relation[],
      assets,
    };
    if (draft.algorithm) record.algorithm = toJsonValue(draft.algorithm) as unknown as AlgorithmReference;
    if (draft.pack) record.pack = toJsonValue(draft.pack) as unknown as PackReference;
    if (!validateArchiveRecord(record)) {
      throw new TypeError(`archive record is invalid: ${formatValidationErrors(validateArchiveRecord.errors)}`);
    }

    const recordPath = `${prefix}.json`;
    const recordBytes = textEncoder.encode(`${JSON.stringify(record, null, 2)}\n`);
    if (draft.logicalKey && draft.immutableLogicalKey) {
      await this.#transport.writeBatch([{ rel: recordPath, bytes: recordBytes }]);
    } else if (draft.logicalKey) await this.#transport.writeBytes(recordPath, recordBytes);
    else await this.#transport.writeBatch([...assetFiles, { rel: recordPath, bytes: recordBytes }]);
    const saved = { path: recordPath, record };
    for (const listener of this.#savedListeners) await listener(saved, draft);
    return saved;
  }

  subscribeSaved(listener: ArchiveSavedListener): () => void {
    this.#savedListeners.add(listener);
    return () => this.#savedListeners.delete(listener);
  }

  async list(): Promise<ArchiveItem[]> {
    return this.#listChambers(ARCHIVE_CHAMBERS);
  }

  async listChamber(chamber: ArchiveChamber): Promise<ArchiveItem[]> {
    if (!ARCHIVE_CHAMBERS.includes(chamber)) throw new TypeError(`unsupported archive chamber: ${chamber}`);
    return this.#listChambers([chamber]);
  }

  async listDescriptors(chambers: readonly ArchiveChamber[] = ARCHIVE_CHAMBERS): Promise<ArchiveDescriptor[]> {
    if (!(await this.#transport.isAvailable())) return [];
    const descriptors: ArchiveDescriptor[] = [];
    for (const chamber of chambers) {
      if (!ARCHIVE_CHAMBERS.includes(chamber)) throw new TypeError(`unsupported archive chamber: ${chamber}`);
      const entries = await this.#transport.listDir(`archive/${chamber}`);
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        if (entry.isDirectory || (!entry.name.endsWith('.json') && !(chamber === 'diary' && entry.name.endsWith('.md')))) continue;
        descriptors.push({ chamber, name: entry.name, path: `archive/${chamber}/${entry.name}` });
      }
    }
    return descriptors.sort((left, right) => left.path.localeCompare(right.path));
  }

  async readPath(path: string): Promise<ArchiveItem | null> {
    const match = /^archive\/([a-z][a-z0-9._-]*)\/([^/]+\.(?:json|md))$/u.exec(path);
    if (!match) throw new TypeError('archive record path is invalid');
    const chamber = match[1] as ArchiveChamber;
    const name = match[2]!;
    if (!ARCHIVE_CHAMBERS.includes(chamber) || (name.endsWith('.md') && chamber !== 'diary')) {
      throw new TypeError('archive record path is not supported');
    }
    const text = await this.#transport.readText(path);
    if (text == null) return null;
    try {
      if (name.endsWith('.md')) return archiveItem(normalizeLegacyDiary(name, path, text), name, path, true);
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch (error) {
        throw new Error(`could not parse JSON: ${error instanceof Error ? error.message : String(error)}`);
      }
      const legacy = !data || typeof data !== 'object' || Array.isArray(data)
        || (data as Record<string, unknown>).schema !== 'sortilune.archive-record';
      return archiveItem(normalizeLegacyJson(chamber, name, path, data), name, path, legacy);
    } catch (error) {
      return recoverableError(chamber, name, path, error);
    }
  }

  async #listChambers(chambers: readonly ArchiveChamber[]): Promise<ArchiveItem[]> {
    const descriptors = await this.listDescriptors(chambers);
    const items = await mapConcurrent(descriptors, 32, async ({ chamber, name, path }) => (
      await this.readPath(path) ?? recoverableError(chamber, name, path, new Error('file disappeared while the archive was loading'))
    ));
    return items.sort((left, right) => String(right.at).localeCompare(String(left.at)));
  }

  isAvailable(): Promise<boolean> {
    return this.#transport.isAvailable();
  }

  reveal(): Promise<string> {
    return this.#transport.revealArchive();
  }

  async assetExists(path: string): Promise<boolean | null> {
    if (!/^archive\/[a-z][a-z0-9._-]*\/[^/]+\.(?:svg|png|json|md|wav)$/u.test(path)) return false;
    return this.#transport.exists ? this.#transport.exists(path) : null;
  }
}

function archiveItem(
  record: ArchiveRecord,
  filename: string,
  path: string,
  legacy: boolean,
): NormalizedArchiveItem {
  return {
    status: 'ok',
    legacy,
    filename,
    path,
    id: record.id,
    chamber: record.chamber,
    type: record.type,
    created_at: record.created_at,
    at: record.created_at,
    summary: record.summary,
    payload: record.payload,
    provenance: record.provenance,
    relations: record.relations,
    assets: record.assets,
    data: record.payload,
    record,
  };
}

async function mapConcurrent<T, R>(
  values: T[],
  concurrency: number,
  task: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor++;
      results[index] = await task(values[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

function recoverableError(chamber: string, filename: string, path: string, error: unknown): ArchiveReadError {
  return {
    status: 'error',
    chamber,
    filename,
    path,
    summary: `Could not read ${filename}`,
    type: 'archive-error',
    at: timestampFromFilename(filename),
    error: error instanceof Error ? error.message : String(error),
    data: null,
  };
}

function timestampFromFilename(filename: string): string {
  const date = filename.match(/^(\d{4}-\d{2}-\d{2})/u)?.[1];
  return date ? `${date}T00:00:00Z` : '';
}

function assertIdentifier(value: string, label: string): void {
  if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(value) || value.length > 96) {
    throw new TypeError(`${label} must be a lowercase identifier`);
  }
}

function fileSafeTimestamp(value: string): string {
  return value.replaceAll(':', '-').replace('.', '-');
}

function toJsonValue(value: unknown): JsonValue {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError('archive payload must be JSON-serializable');
  const parsed: unknown = JSON.parse(serialized);
  assertJsonValue(parsed, 0);
  return parsed as JsonValue;
}

function assertJsonValue(value: unknown, depth: number): void {
  if (depth > 64) throw new TypeError('archive payload nesting exceeds 64 levels');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number' && Number.isFinite(value)) return;
  if (Array.isArray(value)) {
    if (value.length > 10_000) throw new TypeError('archive payload array exceeds 10,000 items');
    for (const item of value) assertJsonValue(item, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length > 1_000) throw new TypeError('archive payload object exceeds 1,000 properties');
    for (const [key, child] of entries) {
      if (key.length > 128) throw new TypeError('archive payload property name exceeds 128 characters');
      assertJsonValue(child, depth + 1);
    }
    return;
  }
  throw new TypeError('archive payload contains a non-JSON value');
}

function normalizeProvenance(input: unknown | unknown[] | undefined): Provenance[] {
  if (input == null) return [];
  const values = Array.isArray(input) ? input : [input];
  return values.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('provenance must be an object');
    const item = value as Record<string, unknown>;
    if (item.source && typeof item.source === 'object') return toJsonValue(item) as unknown as Provenance;
    const sourceId = typeof item.source_id === 'string' ? item.source_id : 'imported';
    const sourceLabel = typeof item.source_name === 'string' && item.source_name.trim() ? item.source_name : sourceId;
    const fetchedAt = typeof item.fetched_at === 'string' ? parseRfc3339Timestamp(item.fetched_at) : nowRfc3339();
    const details = toJsonValue({
      description: typeof item.description === 'string' ? item.description : '',
      extra: item.extra ?? null,
    });
    return {
      source: { id: sourceId, label: sourceLabel, kind: sourceKind(sourceId) },
      fetched_at: fetchedAt,
      raw: typeof item.raw === 'string' ? item.raw : JSON.stringify(item.raw ?? ''),
      signature: typeof item.signature === 'string' ? item.signature : null,
      details,
    };
  });
}

function sourceKind(sourceId: string): Provenance['source']['kind'] {
  if (sourceId === 'nist-beacon') return 'public-randomness';
  if (sourceId.includes('quantum')) return 'quantum';
  if (sourceId.includes('random-org')) return 'atmospheric';
  if (sourceId.includes('seismic')) return 'seismic';
  if (sourceId.includes('meteo') || sourceId.includes('weather')) return 'weather';
  if (sourceId === 'system') return 'system';
  if (sourceId.includes('fixture')) return 'fixture';
  return 'imported';
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes).buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function formatValidationErrors(errors: unknown): string {
  if (!Array.isArray(errors)) return 'unknown schema error';
  return errors.slice(0, 4).map((error) => {
    const item = error as { instancePath?: string; message?: string };
    return `${item.instancePath || '/'} ${item.message || 'is invalid'}`;
  }).join('; ');
}

export const archiveRepository = new ArchiveRepository();
