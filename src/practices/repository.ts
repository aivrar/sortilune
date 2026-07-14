import { invoke } from '@tauri-apps/api/core';
import {
  clonePracticeStore,
  createPracticePlan,
  emptyPracticeStore,
  normalizePracticeDraft,
  type PracticeDraft,
  type PracticePlan,
  type PracticeStatus,
  type PracticeStore,
} from '../domain/practices.js';
import { createStableId, nowRfc3339 } from '../domain/identifiers.js';
import { validatePracticeStore } from '../schemas/validate.js';

export interface PracticeTransport {
  available(): boolean;
  read(): Promise<string | null>;
  write(json: string): Promise<string>;
}

export interface PracticeSnapshot {
  available: boolean;
  loading: boolean;
  error: string | null;
  store: PracticeStore;
}

export class PracticeRepository {
  readonly #transport: PracticeTransport;
  #snapshot: PracticeSnapshot;
  #listeners = new Set<(snapshot: PracticeSnapshot) => void>();
  #queue: Promise<void> = Promise.resolve();

  constructor(transport: PracticeTransport = nativePracticeTransport) {
    this.#transport = transport;
    this.#snapshot = { available: transport.available(), loading: false, error: null, store: emptyPracticeStore() };
  }

  get snapshot(): PracticeSnapshot { return structuredClone(this.#snapshot); }

  subscribe(listener: (snapshot: PracticeSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  load(): Promise<PracticeSnapshot> {
    return this.#serialize(async () => {
      if (!this.#transport.available()) {
        this.#publish({ available: false, loading: false, error: null, store: emptyPracticeStore() });
        return this.snapshot;
      }
      this.#publish({ ...this.#snapshot, available: true, loading: true, error: null });
      try {
        const source = await this.#transport.read();
        const store = source == null ? emptyPracticeStore() : parsePracticeStore(source);
        this.#publish({ available: true, loading: false, error: null, store });
      } catch (error) {
        this.#publish({ ...this.#snapshot, available: true, loading: false, error: messageOf(error) });
      }
      return this.snapshot;
    });
  }

  create(draft: PracticeDraft): Promise<PracticePlan> {
    return this.#mutate((store) => {
      const plan = createPracticePlan(draft);
      store.plans.push(plan);
      return plan;
    });
  }

  update(planId: string, draft: PracticeDraft): Promise<PracticePlan> {
    const normalized = normalizePracticeDraft(draft);
    return this.#mutate((store, now) => {
      const plan = requirePlan(store, planId);
      plan.name = normalized.name;
      plan.activities = normalized.activities.map((title) => ({ id: createStableId(), title }));
      plan.eligible_weekdays = normalized.eligible_weekdays;
      plan.updated_at = now;
      return plan;
    });
  }

  setStatus(planId: string, status: PracticeStatus): Promise<PracticePlan> {
    return this.#mutate((store, now) => {
      const plan = requirePlan(store, planId);
      plan.status = status;
      plan.updated_at = now;
      return plan;
    });
  }

  delete(planId: string): Promise<void> {
    return this.#mutate((store) => {
      const index = store.plans.findIndex((plan) => plan.id === planId);
      if (index < 0) throw new Error('Practice plan no longer exists.');
      store.plans.splice(index, 1);
    });
  }

  #mutate<T>(operation: (store: PracticeStore, now: ReturnType<typeof nowRfc3339>) => T): Promise<T> {
    return this.#serialize(async () => {
      this.#assertWritable();
      const store = clonePracticeStore(this.#snapshot.store);
      const now = nowRfc3339();
      const result = operation(store, now);
      store.updated_at = now;
      assertPracticeStore(store);
      await this.#transport.write(`${JSON.stringify(store, null, 2)}\n`);
      this.#publish({ available: true, loading: false, error: null, store });
      return structuredClone(result);
    });
  }

  #assertWritable(): void {
    if (!this.#transport.available()) throw new Error('Practice plans are available only in the desktop app.');
    if (this.#snapshot.error) throw new Error('Practice storage could not be read and was not changed.');
  }

  #publish(snapshot: PracticeSnapshot): void {
    this.#snapshot = structuredClone(snapshot);
    for (const listener of this.#listeners) listener(this.snapshot);
  }

  #serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(operation, operation);
    this.#queue = result.then(() => undefined, () => undefined);
    return result;
  }
}

export function parsePracticeStore(source: string): PracticeStore {
  const value: unknown = JSON.parse(source);
  assertPracticeStore(value);
  const store = structuredClone(value);
  store.plans.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
  return store;
}

function assertPracticeStore(value: unknown): asserts value is PracticeStore {
  if (!validatePracticeStore(value)) {
    const error = validatePracticeStore.errors?.[0];
    throw new TypeError(`Practice store is invalid: ${error?.instancePath || '/'} ${error?.keyword || 'unknown'}`);
  }
  const ids = new Set<string>();
  for (const plan of value.plans) {
    if (ids.has(plan.id)) throw new TypeError('Practice store contains duplicate plan IDs.');
    ids.add(plan.id);
    const activityIds = new Set(plan.activities.map((activity) => activity.id));
    if (activityIds.size !== plan.activities.length) throw new TypeError(`Practice plan ${plan.name} contains duplicate activity IDs.`);
  }
}

function requirePlan(store: PracticeStore, planId: string): PracticePlan {
  const plan = store.plans.find((candidate) => candidate.id === planId);
  if (!plan) throw new Error('Practice plan no longer exists.');
  return plan;
}

function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error); }

export const nativePracticeTransport: PracticeTransport = {
  available: () => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__),
  read: () => invoke<string | null>('read_practice_store'),
  write: (json) => invoke<string>('write_practice_store', { jsonText: json }),
};

export const practiceRepository = new PracticeRepository();
