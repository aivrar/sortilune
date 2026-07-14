import type {
  ArchiveAnnotation,
  ArchiveAnnotationStore,
  ArchiveCollection,
} from '../domain/archive-annotations.js';
import { createStableId, nowRfc3339 } from '../domain/identifiers.js';
import * as storage from '../lib/fs.js';
import { validateArchiveAnnotationStore } from '../schemas/validate.js';

export const ANNOTATION_PATH = 'archive/_sortilune/annotations.json';

interface AnnotationTransport {
  readText(rel: string): Promise<string | null>;
  writeArchiveAnnotations(bytes: Uint8Array): Promise<string>;
}

export type ArchiveAnnotationPatch = Partial<Pick<
  ArchiveAnnotation,
  'title' | 'tags' | 'favorite' | 'hidden' | 'collections'
>>;

export class ArchiveAnnotationRepository {
  readonly #transport: AnnotationTransport;
  #writeTail: Promise<unknown> = Promise.resolve();

  constructor(transport: AnnotationTransport = storage) {
    this.#transport = transport;
  }

  async load(): Promise<ArchiveAnnotationStore> {
    const text = await this.#transport.readText(ANNOTATION_PATH);
    if (text == null) return emptyAnnotationStore();
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (error) {
      throw new Error(`Archive annotations are not valid JSON: ${message(error)}`);
    }
    if (!validateArchiveAnnotationStore(value)) {
      throw new Error(`Archive annotations failed validation: ${formatErrors(validateArchiveAnnotationStore.errors)}`);
    }
    return cloneStore(value as ArchiveAnnotationStore);
  }

  async save(store: ArchiveAnnotationStore): Promise<ArchiveAnnotationStore> {
    return this.#enqueue(() => this.#saveDirect(store));
  }

  async #saveDirect(store: ArchiveAnnotationStore): Promise<ArchiveAnnotationStore> {
    const normalized = normalizeStore(store);
    if (!validateArchiveAnnotationStore(normalized)) {
      throw new TypeError(`Archive annotations failed validation: ${formatErrors(validateArchiveAnnotationStore.errors)}`);
    }
    const bytes = new TextEncoder().encode(`${JSON.stringify(normalized, null, 2)}\n`);
    await this.#transport.writeArchiveAnnotations(bytes);
    return cloneStore(normalized);
  }

  async update(recordId: string, patch: ArchiveAnnotationPatch): Promise<ArchiveAnnotationStore> {
    return this.#enqueue(async () => {
      const store = await this.load();
      applyAnnotationPatch(store, recordId, patch);
      return this.#saveDirect(store);
    });
  }

  async updateWithNewCollection(
    recordId: string,
    patch: ArchiveAnnotationPatch,
    name: string,
  ): Promise<{ store: ArchiveAnnotationStore; collection: ArchiveCollection }> {
    return this.#enqueue(async () => {
      const store = await this.load();
      const collection = newCollection(name);
      store.collections[collection.id] = collection;
      const currentCollections = Object.hasOwn(patch, 'collections')
        ? patch.collections
        : store.records[recordId]?.collections;
      applyAnnotationPatch(store, recordId, {
        ...patch,
        collections: [...cleanIds(currentCollections, 31), collection.id],
      });
      return { store: await this.#saveDirect(store), collection };
    });
  }

  async createCollection(name: string): Promise<{ store: ArchiveAnnotationStore; collection: ArchiveCollection }> {
    return this.#enqueue(async () => {
      const store = await this.load();
      const collection = newCollection(name);
      store.collections[collection.id] = collection;
      return { store: await this.#saveDirect(store), collection };
    });
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#writeTail.then(task, task);
    this.#writeTail = result.catch(() => undefined);
    return result;
  }
}

function applyAnnotationPatch(
  store: ArchiveAnnotationStore,
  recordId: string,
  patch: ArchiveAnnotationPatch,
): void {
  const before = store.records[recordId] ?? emptyAnnotation();
  const next: ArchiveAnnotation = {
    ...before,
    ...(Object.hasOwn(patch, 'tags') ? { tags: cleanLabels(patch.tags, 32, 64) } : {}),
    ...(Object.hasOwn(patch, 'favorite') ? { favorite: Boolean(patch.favorite) } : {}),
    ...(Object.hasOwn(patch, 'hidden') ? { hidden: Boolean(patch.hidden) } : {}),
    ...(Object.hasOwn(patch, 'collections') ? { collections: cleanIds(patch.collections, 32) } : {}),
    updated_at: nowRfc3339(),
  };
  if (Object.hasOwn(patch, 'title')) {
    const title = cleanOptionalText(patch.title, 240);
    if (title) next.title = title;
    else delete next.title;
  }
  store.records[recordId] = next;
}

function newCollection(name: string): ArchiveCollection {
  const timestamp = nowRfc3339();
  return {
    id: createStableId(),
    name: cleanRequiredText(name, 120, 'collection name'),
    created_at: timestamp,
    updated_at: timestamp,
  };
}

export function emptyAnnotationStore(timestamp = nowRfc3339()): ArchiveAnnotationStore {
  return {
    schema: 'sortilune.archive-annotations',
    schema_version: 1,
    updated_at: timestamp,
    records: {},
    collections: {},
  };
}

export function emptyAnnotation(timestamp = nowRfc3339()): ArchiveAnnotation {
  return { tags: [], favorite: false, hidden: false, collections: [], updated_at: timestamp };
}

function normalizeStore(store: ArchiveAnnotationStore): ArchiveAnnotationStore {
  const updatedAt = nowRfc3339();
  const records = Object.fromEntries(Object.entries(store.records).map(([id, annotation]) => {
    const value: ArchiveAnnotation = {
      tags: cleanLabels(annotation.tags, 32, 64),
      favorite: Boolean(annotation.favorite),
      hidden: Boolean(annotation.hidden),
      collections: cleanIds(annotation.collections, 32),
      updated_at: annotation.updated_at,
    };
    const title = cleanOptionalText(annotation.title, 240);
    if (title) value.title = title;
    return [id, value];
  }));
  const collections = Object.fromEntries(Object.entries(store.collections).map(([id, collection]) => [id, {
    ...collection,
    id,
    name: cleanRequiredText(collection.name, 120, 'collection name'),
  }]));
  return {
    schema: 'sortilune.archive-annotations',
    schema_version: 1,
    updated_at: updatedAt,
    records,
    collections,
  };
}

function cleanLabels(values: unknown, maximum: number, length: number): string[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values
    .map((value) => String(value).normalize('NFC').trim().slice(0, length))
    .filter(Boolean))]
    .slice(0, maximum);
}

function cleanIds(values: unknown, maximum: number): string[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value): value is string => typeof value === 'string'))].slice(0, maximum);
}

function cleanOptionalText(value: unknown, maximum: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.normalize('NFC').trim().slice(0, maximum) || undefined;
}

function cleanRequiredText(value: unknown, maximum: number, label: string): string {
  const result = cleanOptionalText(value, maximum);
  if (!result) throw new TypeError(`${label} is required`);
  return result;
}

function cloneStore(store: ArchiveAnnotationStore): ArchiveAnnotationStore {
  return structuredClone(store);
}

function formatErrors(errors: unknown): string {
  if (!Array.isArray(errors)) return 'unknown schema error';
  return errors.slice(0, 4).map((error) => {
    const item = error as { instancePath?: string; keyword?: string };
    return `${item.instancePath || '/'} ${item.keyword || 'invalid'}`;
  }).join('; ');
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const archiveAnnotationRepository = new ArchiveAnnotationRepository();
