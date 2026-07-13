import type { JsonValue } from './archive-record.js';
import type { Sha256Hex } from './identifiers.js';

export const PACK_KINDS = [
  'oracle-deck',
  'constraints',
  'diary-prompts',
  'lottery-presets',
  'canvas-palettes',
] as const;

export type PackKind = typeof PACK_KINDS[number];

export type PackLicense =
  | { type: 'spdx'; expression: string }
  | { type: 'custom'; name: string; text: string };

export interface PackDependency {
  pack_id: string;
  version: string;
}

export interface OraclePackCard {
  id: string;
  name: string;
  meaning: string;
  symbol?: string;
  category?: string;
  keywords?: string[];
}

export interface ConstraintPackItem {
  id: string;
  text: string;
  category?: string;
}

export interface DiaryPackItem {
  id: string;
  text: string;
}

export type LotteryPackPreset =
  | { id: string; name: string; tool: 'wheel' | 'name-picker' | 'shuffle'; items: string[] }
  | { id: string; name: string; tool: 'number'; minimum: number; maximum: number; integer: boolean }
  | { id: string; name: string; tool: 'dice'; count: number; sides: number }
  | { id: string; name: string; tool: 'coin'; heads: string; tails: string };

export interface CanvasPackPalette {
  id: string;
  name: string;
  colors: string[];
}

export type PackContent =
  | { cards: OraclePackCard[] }
  | { items: ConstraintPackItem[] }
  | { prompts: DiaryPackItem[]; words: DiaryPackItem[] }
  | { presets: LotteryPackPreset[] }
  | { palettes: CanvasPackPalette[] };

export interface SortilunePack {
  schema: 'sortilune.pack';
  schema_version: 1;
  pack_id: string;
  version: string;
  kind: PackKind;
  name: string;
  description?: string;
  author: { name: string };
  attribution: string;
  license: PackLicense;
  dependencies?: PackDependency[];
  content: PackContent;
}

export interface PackContentReference {
  id: string;
  version: string;
  digest: Sha256Hex;
  item_id: string;
  content_snapshot: JsonValue;
}

export interface InstalledPackVersion {
  pack: SortilunePack;
  digest: string;
  storage_key: string;
  enabled: boolean;
  installed_at: string;
  source_name: string;
}

export interface PackRegistryEntry {
  pack_id: string;
  version: string;
  kind: PackKind;
  name: string;
  digest: string;
  storage_key: string;
  enabled: boolean;
  installed_at: string;
  source_name: string;
  dependencies: PackDependency[];
}

export interface PackRegistryDocument {
  schema: 'sortilune.pack-registry';
  schema_version: 1;
  updated_at: string;
  entries: PackRegistryEntry[];
}

export type PackEffectiveStatus =
  | 'installed'
  | 'update-available'
  | 'disabled'
  | 'missing-dependency'
  | 'invalid'
  | 'historical';
