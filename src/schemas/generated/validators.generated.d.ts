import type { ArchiveRecord, AssetReference, Provenance, Relation } from '../../domain/archive-record.js';
import type { ArchiveAnnotationStore } from '../../domain/archive-annotations.js';
import type { SettingsV2 } from '../../domain/settings.js';
import type { DailyRecord } from '../../features/today/daily-record.js';
import type { Project } from '../../domain/projects.js';
import type { PortableReceipt } from '../../domain/receipts.js';
import type { PracticeStore } from '../../domain/practices.js';
import type { SymphonyScore } from '../../symphony/score.js';

export interface ValidationError {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  params: Record<string, unknown>;
  message?: string;
}

export interface StandaloneValidator<T> {
  (data: unknown): data is T;
  errors: ValidationError[] | null;
}

export const validateProvenance: StandaloneValidator<Provenance>;
export const validateRelation: StandaloneValidator<Relation>;
export const validateAssetReference: StandaloneValidator<AssetReference>;
export const validateArchiveRecord: StandaloneValidator<ArchiveRecord>;
export const validateArchiveAnnotationStore: StandaloneValidator<ArchiveAnnotationStore>;
export const validateDailyRecord: StandaloneValidator<DailyRecord>;
export const validateProject: StandaloneValidator<Project>;
export const validatePracticeStore: StandaloneValidator<PracticeStore>;
export const validateSymphonyScore: StandaloneValidator<SymphonyScore>;
export const validateReceipt: StandaloneValidator<PortableReceipt>;
export const validateSettingsV2: StandaloneValidator<SettingsV2>;
