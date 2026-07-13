import type { ArchiveRepository } from '../archive/repository.js';
import type { AppState } from '../lib/state.js';

export type EntropyKind = 'bytes' | 'float' | 'integer' | 'choice' | 'permutation';

export interface LegacyEntropyProvenance {
  source_id: string;
  source_name: string;
  flavor: string;
  description: string;
  fetched_at: string;
  raw: string;
  signature: string | null;
  extra: Record<string, unknown>;
}

export interface EntropyRequest<TChoice = unknown> {
  kind?: EntropyKind;
  range?: [number, number];
  count?: number;
  source?: string;
  choices?: TChoice[];
  fallback?: boolean;
}

export interface EntropyResult<TValue = unknown> {
  value: TValue;
  provenance: LegacyEntropyProvenance;
}

export interface EntropyService {
  request<TValue = unknown>(request?: EntropyRequest): Promise<EntropyResult<TValue>>;
  getSourceStatus(): unknown[];
  testAllSources(): Promise<unknown[]>;
  reset(): void;
  setEnabled(map: Readonly<Record<string, boolean>> | null): void;
  setPreferred(source: string | null): void;
}

export interface AppContext {
  entropy: EntropyService;
  archive: ArchiveRepository;
  state: {
    get(): AppState;
    set(patch: Partial<AppState>): void;
    subscribe(listener: (state: AppState, previous: AppState) => void): () => void;
  };
  settings: {
    get(): AppState;
    set(patch: Partial<AppState>): void;
  };
  navigate(destination: string, params?: Record<string, string>): Promise<void>;
}
