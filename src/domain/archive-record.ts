import type { Rfc3339Timestamp, Sha256Hex, StableId } from './identifiers.js';

export type JsonPrimitive = null | boolean | number | string;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export type SourceKind =
  | 'public-randomness'
  | 'quantum'
  | 'atmospheric'
  | 'seismic'
  | 'weather'
  | 'system'
  | 'fixture'
  | 'imported';

export interface SourceReference {
  id: string;
  label: string;
  kind: SourceKind;
  url?: string;
}

export interface Provenance {
  source: SourceReference;
  fetched_at: Rfc3339Timestamp;
  raw: string;
  signature?: string | null;
  details?: JsonValue;
}

export type RelationKind =
  | 'project'
  | 'daily-record'
  | 'rerolled-from'
  | 'rerolled-to'
  | 'source-record'
  | 'derived-from'
  | 'annotation-for'
  | 'practice';

export interface Relation {
  kind: RelationKind;
  target_id: StableId;
  target_schema?: string;
  metadata?: JsonValue;
}

export type AssetMediaType =
  | 'image/svg+xml'
  | 'image/png'
  | 'application/json'
  | 'text/markdown'
  | 'audio/wav';

export interface AssetReference {
  id: StableId;
  role: string;
  media_type: AssetMediaType;
  path: string;
  sha256: Sha256Hex;
  bytes: number;
  width?: number;
  height?: number;
}

export interface LegacyPackReference {
  id: StableId;
  version: number;
  content_hash?: Sha256Hex;
}

export interface ContentPackReference {
  id: string;
  version: string;
  digest: Sha256Hex;
  item_id: string;
  content_snapshot: JsonValue;
}

export type PackReference = LegacyPackReference | ContentPackReference;

export interface AlgorithmReference {
  id: string;
  version: number;
  parameters?: JsonValue;
}

export interface ArchiveRecord<TPayload extends JsonValue = JsonValue> {
  schema: 'sortilune.archive-record';
  schema_version: 1;
  id: StableId;
  chamber: string;
  type: string;
  created_at: Rfc3339Timestamp;
  summary: string;
  payload: TPayload;
  provenance: Provenance[];
  relations: Relation[];
  assets: AssetReference[];
  pack?: PackReference;
  algorithm?: AlgorithmReference;
}
