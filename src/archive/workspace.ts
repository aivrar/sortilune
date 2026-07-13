import type { ArchiveAnnotation, ArchiveAnnotationStore, ArchiveCollection } from '../domain/archive-annotations.js';
import type { Relation } from '../domain/archive-record.js';
import * as storage from '../lib/fs.js';
import {
  archiveAnnotationRepository,
  emptyAnnotation,
  type ArchiveAnnotationPatch,
  type ArchiveAnnotationRepository,
} from './annotations.js';
import { archiveCacheRepository, type ArchiveCacheRepository } from './cache.js';
import { CompactArchiveIndex, type CompactArchiveRecord } from './compact-index.js';
import { archiveRepository, type ArchiveItem, type ArchiveRepository, type NormalizedArchiveItem } from './repository.js';

export type ArchiveWorkspaceStatus = 'idle' | 'loading' | 'ready' | 'degraded' | 'error';

export interface ArchiveWorkspaceHealth {
  status: ArchiveWorkspaceStatus;
  watcher: 'starting' | 'active' | 'unavailable' | 'stopped';
  cache: 'unknown' | 'hit' | 'miss' | 'rebuilt' | 'error';
  last_rebuild_at: string | null;
  source_count: number;
  indexed_count: number;
  error_count: number;
  annotation_error: string | null;
  last_error: string | null;
  generation: number;
}

export interface ArchiveRelationView {
  direction: 'outgoing' | 'incoming';
  relation: Relation;
  source: NormalizedArchiveItem;
  targets: NormalizedArchiveItem[];
  dangling: boolean;
}

interface WorkspaceOptions {
  repository?: ArchiveRepository;
  annotations?: ArchiveAnnotationRepository;
  cache?: ArchiveCacheRepository;
  watcher?: typeof storage.watchArchive;
  searchDiaryBody?: boolean;
}

type WorkspaceListener = (workspace: ArchiveWorkspace) => void;

export class ArchiveWorkspace {
  readonly #repository: ArchiveRepository;
  readonly #annotationRepository: ArchiveAnnotationRepository;
  readonly #cacheRepository: ArchiveCacheRepository;
  readonly #watcher: typeof storage.watchArchive;
  readonly #listeners = new Set<WorkspaceListener>();
  readonly #items = new Map<string, ArchiveItem>();
  #annotations: ArchiveAnnotationStore | null = null;
  #index = new CompactArchiveIndex();
  #unwatch: (() => void) | null = null;
  #refreshTail: Promise<unknown> = Promise.resolve();
  #searchDiaryBody: boolean;
  #health: ArchiveWorkspaceHealth = {
    status: 'idle',
    watcher: 'stopped',
    cache: 'unknown',
    last_rebuild_at: null,
    source_count: 0,
    indexed_count: 0,
    error_count: 0,
    annotation_error: null,
    last_error: null,
    generation: 0,
  };

  constructor(options: WorkspaceOptions = {}) {
    this.#repository = options.repository ?? archiveRepository;
    this.#annotationRepository = options.annotations ?? archiveAnnotationRepository;
    this.#cacheRepository = options.cache ?? archiveCacheRepository;
    this.#watcher = options.watcher ?? storage.watchArchive;
    this.#searchDiaryBody = options.searchDiaryBody ?? false;
  }

  get health(): Readonly<ArchiveWorkspaceHealth> {
    return Object.freeze({ ...this.#health });
  }

  get items(): ArchiveItem[] {
    return [...this.#items.values()].sort(compareItems);
  }

  get annotations(): ArchiveAnnotationStore | null {
    return this.#annotations ? structuredClone(this.#annotations) : null;
  }

  subscribe(listener: WorkspaceListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async load(): Promise<void> {
    if (this.#health.status === 'loading') return;
    this.#setHealth({ status: 'loading', watcher: 'starting', last_error: null });
    try {
      const cached = await this.#cacheRepository.load();
      if (cached) {
        this.#index = new CompactArchiveIndex(cached.records);
        this.#setHealth({ cache: 'hit', indexed_count: this.#index.size });
      } else {
        this.#setHealth({ cache: 'miss' });
      }
      await this.#loadAnnotations();
      await this.rebuild(false);
      await this.#startWatcher();
    } catch (error) {
      this.#setHealth({ status: 'error', watcher: 'unavailable', last_error: message(error) });
    }
  }

  async rebuild(clearCache = true): Promise<void> {
    if (clearCache) {
      try {
        await this.#cacheRepository.clear();
        if (this.#health.last_error?.startsWith('Could not clear Archive cache:')) {
          this.#setHealth({ last_error: null });
        }
      } catch (error) {
        this.#setHealth({ cache: 'error', last_error: `Could not clear Archive cache: ${message(error)}` });
      }
    }
    const items = await this.#repository.list();
    this.#items.clear();
    for (const item of items) this.#items.set(item.path, item);
    this.#rebuildIndex();
    const timestamp = new Date().toISOString();
    this.#setHealth({
      status: this.#degradedStatus(),
      cache: 'rebuilt',
      last_rebuild_at: timestamp,
      source_count: this.#items.size,
      indexed_count: this.#index.size,
      error_count: items.filter((item) => item.status === 'error').length,
      generation: this.#health.generation + 1,
    });
    await this.#persistCache();
  }

  async applyPaths(paths: string[]): Promise<void> {
    return this.#enqueueRefresh(async () => {
      const unique = [...new Set(paths)];
      if (unique.some((path) => path === 'archive')) {
        await this.rebuild(false);
        return;
      }
      if (unique.includes('archive/_sortilune/annotations.json')) await this.#loadAnnotations();
      let sourceChanged = false;
      let assetChanged = false;
      for (const path of unique) {
        if (path.startsWith('archive/_sortilune/')) continue;
        if (!isRecordPath(path)) {
          if (/^archive\/[^/]+\/[^/]+\.(?:svg|png|wav)$/u.test(path)) assetChanged = true;
          continue;
        }
        const previous = this.#items.get(path);
        let item: ArchiveItem | null;
        try {
          item = await this.#repository.readPath(path);
        } catch (error) {
          this.#setHealth({ last_error: `Could not refresh ${path}: ${message(error)}` });
          continue;
        }
        this.#index.removePath(path);
        if (item) {
          this.#items.set(path, item);
          if (item.status === 'ok') this.#index.upsert(this.#recordFor(item));
        } else if (previous) {
          this.#items.delete(path);
        }
        sourceChanged = true;
      }
      if (unique.includes('archive/_sortilune/annotations.json')) this.#rebuildIndex();
      if (sourceChanged || assetChanged || unique.includes('archive/_sortilune/annotations.json')) {
        this.#setHealth({
          status: this.#degradedStatus(),
          source_count: this.#items.size,
          indexed_count: this.#index.size,
          error_count: this.items.filter((item) => item.status === 'error').length,
          generation: this.#health.generation + 1,
        });
        if (sourceChanged) await this.#persistCache();
      }
    });
  }

  search(query = '', chamber = 'all', includeHidden = false): ArchiveItem[] {
    const records = this.#index.search(query, chamber);
    const matches = records
      .filter((record) => includeHidden || !record.hidden)
      .map((record) => this.#items.get(record.path))
      .filter((item): item is ArchiveItem => Boolean(item));
    if (!query.trim()) {
      const errors = this.items.filter((item) => item.status === 'error' && (chamber === 'all' || item.chamber === chamber));
      matches.push(...errors);
    }
    return matches.sort(compareItems);
  }

  annotationFor(recordId: string): ArchiveAnnotation {
    return structuredClone(this.#annotations?.records[recordId] ?? emptyAnnotation());
  }

  collectionList(): ArchiveCollection[] {
    return Object.values(this.#annotations?.collections ?? {})
      .map((collection) => structuredClone(collection))
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  async updateAnnotation(recordId: string, patch: ArchiveAnnotationPatch, newCollectionName = ''): Promise<void> {
    if (!this.#annotations) throw new Error(this.#health.annotation_error || 'Archive annotations are unavailable');
    this.#annotations = newCollectionName.trim()
      ? (await this.#annotationRepository.updateWithNewCollection(recordId, patch, newCollectionName)).store
      : await this.#annotationRepository.update(recordId, patch);
    this.#rebuildRecordsById(recordId);
    this.#setHealth({ generation: this.#health.generation + 1 });
    await this.#persistCache();
  }

  async createCollection(name: string): Promise<string> {
    if (!this.#annotations) throw new Error(this.#health.annotation_error || 'Archive annotations are unavailable');
    const result = await this.#annotationRepository.createCollection(name);
    this.#annotations = result.store;
    this.#rebuildIndex();
    this.#setHealth({ generation: this.#health.generation + 1 });
    await this.#persistCache();
    return result.collection.id;
  }

  setSearchDiaryBody(enabled: boolean): void {
    if (this.#searchDiaryBody === enabled) return;
    this.#searchDiaryBody = enabled;
    this.#rebuildIndex();
    this.#setHealth({ generation: this.#health.generation + 1 });
    void this.#persistCache();
  }

  relationsFor(item: NormalizedArchiveItem): ArchiveRelationView[] {
    const outgoing = item.relations.map((relation): ArchiveRelationView => {
      const targets = this.#index.getById(relation.target_id)
        .map((record) => this.#items.get(record.path))
        .filter((target): target is NormalizedArchiveItem => target?.status === 'ok');
      return { direction: 'outgoing', relation, source: item, targets, dangling: targets.length === 0 };
    });
    const incoming: ArchiveRelationView[] = [];
    for (const candidate of this.#items.values()) {
      if (candidate.status !== 'ok' || candidate.path === item.path) continue;
      for (const relation of candidate.relations.filter((value) => value.target_id === item.id)) {
        incoming.push({ direction: 'incoming', relation, source: candidate, targets: [item], dangling: false });
      }
    }
    return [...outgoing, ...incoming];
  }

  async assetExists(path: string): Promise<boolean | null> {
    return this.#repository.assetExists(path);
  }

  openFolder(): Promise<string> {
    return this.#repository.reveal();
  }

  stop(): void {
    this.#unwatch?.();
    this.#unwatch = null;
    this.#setHealth({ watcher: 'stopped' });
    this.#listeners.clear();
  }

  async #loadAnnotations(): Promise<void> {
    try {
      this.#annotations = await this.#annotationRepository.load();
      this.#setHealth({ annotation_error: null });
    } catch (error) {
      this.#annotations = null;
      this.#setHealth({ annotation_error: message(error), status: 'degraded' });
    }
  }

  async #startWatcher(): Promise<void> {
    this.#unwatch?.();
    try {
      this.#unwatch = await this.#watcher((paths) => this.applyPaths(paths));
      this.#setHealth({ watcher: 'active', status: this.#degradedStatus() });
    } catch (error) {
      this.#unwatch = null;
      this.#setHealth({
        watcher: 'unavailable',
        status: this.#degradedStatus(),
        last_error: `Automatic Archive refresh is unavailable: ${message(error)}`,
      });
    }
  }

  #rebuildIndex(): void {
    this.#index = new CompactArchiveIndex();
    for (const item of this.#items.values()) if (item.status === 'ok') this.#index.upsert(this.#recordFor(item));
  }

  #rebuildRecordsById(id: string): void {
    for (const item of this.#items.values()) {
      if (item.status === 'ok' && item.id === id) this.#index.upsert(this.#recordFor(item));
    }
  }

  #recordFor(item: NormalizedArchiveItem): CompactArchiveRecord {
    const annotation = this.#annotations?.records[item.id];
    const collectionNames = (annotation?.collections ?? [])
      .map((id) => this.#annotations?.collections[id]?.name)
      .filter((name): name is string => Boolean(name));
    const source = item.provenance[0]?.source;
    const project = item.relations.find((relation) => relation.kind === 'project')?.target_id;
    const record: CompactArchiveRecord = {
      id: item.id,
      chamber: item.chamber,
      type: item.type,
      at: item.at,
      summary: item.summary,
      path: item.path,
      filename: item.filename,
      favorite: annotation?.favorite ?? false,
      hidden: annotation?.hidden ?? false,
      tags: annotation?.tags ?? [],
      collections: collectionNames,
      relation_ids: item.relations.map((relation) => relation.target_id),
      relation_kinds: item.relations.map((relation) => relation.kind),
      search_text: safePayloadSearchText(item.payload),
    };
    if (source) {
      record.source = source.id;
      record.source_label = source.label;
    }
    if (item.record.pack) record.pack = `${item.record.pack.id} ${item.record.pack.version}`;
    if (project) record.project = project;
    if (annotation?.title) record.title = annotation.title;
    if (this.#searchDiaryBody && item.type === 'diary-entry') {
      const body = objectValue(item.payload).body;
      if (typeof body === 'string') record.private_search_text = body;
    }
    return record;
  }

  async #persistCache(): Promise<void> {
    try {
      await this.#cacheRepository.save(this.#index.snapshot(), this.#items.size);
      const lastError = this.#health.last_error?.startsWith('Could not write Archive cache:')
        ? null
        : this.#health.last_error;
      this.#setHealth({
        cache: 'rebuilt',
        last_error: lastError,
        status: this.#health.annotation_error || lastError ? 'degraded' : 'ready',
      });
    } catch (error) {
      this.#setHealth({
        status: 'degraded',
        cache: 'error',
        last_error: `Could not write Archive cache: ${message(error)}`,
      });
    }
  }

  #degradedStatus(): ArchiveWorkspaceStatus {
    return this.#health.annotation_error || this.#health.last_error ? 'degraded' : 'ready';
  }

  #setHealth(patch: Partial<ArchiveWorkspaceHealth>): void {
    this.#health = { ...this.#health, ...patch };
    for (const listener of this.#listeners) listener(this);
  }

  #enqueueRefresh<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#refreshTail.then(task, task);
    this.#refreshTail = result.catch(() => undefined);
    return result;
  }
}

const SAFE_PAYLOAD_KEYS = new Set([
  'answer', 'card', 'choice', 'label', 'name', 'number', 'option', 'project_name', 'prompt',
  'question', 'result', 'selected', 'symbol', 'title', 'word',
]);

export function safePayloadSearchText(value: unknown): string {
  const output: string[] = [];
  const visit = (candidate: unknown, parentKey: string, depth: number): void => {
    if (depth > 6 || output.length >= 256) return;
    if (typeof candidate === 'string' || typeof candidate === 'number') {
      if (SAFE_PAYLOAD_KEYS.has(parentKey)) output.push(String(candidate).slice(0, 500));
      return;
    }
    if (Array.isArray(candidate)) {
      for (const child of candidate.slice(0, 100)) visit(child, parentKey, depth + 1);
      return;
    }
    if (!candidate || typeof candidate !== 'object') return;
    for (const [key, child] of Object.entries(candidate).slice(0, 100)) visit(child, key, depth + 1);
  };
  visit(value, '', 0);
  return output.join(' ');
}

function isRecordPath(path: string): boolean {
  return /^archive\/(?:today|oracle|decider|diary|constraint|canvas|symphony|beacon|lottery)\/[^/]+\.(?:json|md)$/u.test(path);
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function compareItems(left: ArchiveItem, right: ArchiveItem): number {
  return String(right.at).localeCompare(String(left.at)) || left.path.localeCompare(right.path);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const archiveWorkspace = new ArchiveWorkspace();
