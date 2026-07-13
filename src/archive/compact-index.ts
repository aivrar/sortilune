import type { ArchiveItem } from './repository.js';

const WORD_SEGMENTER = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('und', { granularity: 'word' })
  : null;

export interface CompactArchiveRecord {
  id: string;
  chamber: string;
  type: string;
  at: string;
  summary: string;
  path: string;
  filename?: string;
  source?: string;
  source_label?: string;
  pack?: string;
  project?: string;
  title?: string;
  tags?: string[];
  collections?: string[];
  favorite?: boolean;
  hidden?: boolean;
  relation_ids?: string[];
  relation_kinds?: string[];
  search_text?: string;
  /** In-memory-only private search material. Never returned by snapshot(). */
  private_search_text?: string;
}

export class CompactArchiveIndex {
  readonly #records = new Map<string, CompactArchiveRecord>();
  readonly #pathsById = new Map<string, Set<string>>();
  readonly #postings = new Map<string, Set<string>>();

  constructor(records: CompactArchiveRecord[] = []) {
    for (const record of records) this.upsert(record);
  }

  static fromItems(items: ArchiveItem[]): CompactArchiveIndex {
    return new CompactArchiveIndex(items.flatMap((item) => {
      if (item.status !== 'ok') return [];
      const record: CompactArchiveRecord = {
        id: item.id,
        chamber: item.chamber,
        type: item.type,
        at: item.at,
        summary: item.summary,
        path: item.path,
        filename: item.filename,
        relation_ids: item.relations.map((relation) => relation.target_id),
        relation_kinds: item.relations.map((relation) => relation.kind),
      };
      const source = item.provenance[0]?.source;
      if (source) {
        record.source = source.id;
        record.source_label = source.label;
      }
      return [record];
    }));
  }

  upsert(record: CompactArchiveRecord): void {
    if (!record.path) throw new TypeError('compact archive records require a path');
    const previous = this.#records.get(record.path);
    if (previous) this.#removeRecord(previous);
    const stored = freezeRecord(record);
    this.#records.set(stored.path, stored);
    const idPaths = this.#pathsById.get(stored.id) ?? new Set<string>();
    idPaths.add(stored.path);
    this.#pathsById.set(stored.id, idPaths);
    for (const token of recordTokens(stored)) {
      const paths = this.#postings.get(token) ?? new Set<string>();
      paths.add(stored.path);
      this.#postings.set(token, paths);
    }
  }

  remove(identifier: string): boolean {
    if (this.#records.has(identifier)) return this.removePath(identifier);
    return this.removeId(identifier) > 0;
  }

  removePath(path: string): boolean {
    const record = this.#records.get(path);
    if (!record) return false;
    this.#removeRecord(record);
    return true;
  }

  removeId(id: string): number {
    const paths = [...(this.#pathsById.get(id) ?? [])];
    for (const path of paths) this.removePath(path);
    return paths.length;
  }

  getByPath(path: string): CompactArchiveRecord | undefined {
    return this.#records.get(path);
  }

  getById(id: string): CompactArchiveRecord[] {
    return [...(this.#pathsById.get(id) ?? [])]
      .map((path) => this.#records.get(path))
      .filter((record): record is CompactArchiveRecord => Boolean(record));
  }

  search(query: string, chamber = 'all'): CompactArchiveRecord[] {
    const tokens = tokenize(query);
    let paths: Set<string> | null = null;
    for (const token of tokens) {
      const posting = this.#postings.get(token) ?? new Set<string>();
      paths = paths === null ? new Set(posting) : intersection(paths, posting);
      if (paths.size === 0) return [];
    }
    const candidates = paths === null
      ? this.#records.values()
      : [...paths].map((path) => this.#records.get(path)!).filter(Boolean);
    return [...candidates]
      .filter((record) => chamber === 'all' || record.chamber === chamber)
      .sort(compareRecords);
  }

  snapshot(): CompactArchiveRecord[] {
    return [...this.#records.values()].map(compactSnapshotRecord);
  }

  get size(): number {
    return this.#records.size;
  }

  #removeRecord(record: CompactArchiveRecord): void {
    for (const token of recordTokens(record)) {
      const paths = this.#postings.get(token);
      paths?.delete(record.path);
      if (paths?.size === 0) this.#postings.delete(token);
    }
    this.#records.delete(record.path);
    const idPaths = this.#pathsById.get(record.id);
    idPaths?.delete(record.path);
    if (idPaths?.size === 0) this.#pathsById.delete(record.id);
  }
}

export function tokenize(value: string): string[] {
  const normalized = value.normalize('NFKC').toLowerCase();
  // ASCII archive metadata is overwhelmingly common and its alphanumeric
  // boundaries are unambiguous. Keep that hot path allocation-light while
  // using the standards-based segmenter for every non-ASCII query/record.
  if (/^[\x00-\x7f]*$/u.test(normalized)) return normalized.match(/[a-z0-9]+/gu) ?? [];
  if (WORD_SEGMENTER) {
    return [...WORD_SEGMENTER.segment(normalized)]
      .filter((part) => part.isWordLike)
      .map((part) => part.segment);
  }
  return normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
}

function recordTokens(record: CompactArchiveRecord): Set<string> {
  return new Set(tokenize([
    record.summary,
    record.type,
    record.chamber,
    record.path,
    record.filename,
    record.source,
    record.source_label,
    record.pack,
    record.project,
    record.title,
    ...(record.tags ?? []),
    ...(record.collections ?? []),
    ...(record.relation_ids ?? []),
    ...(record.relation_kinds ?? []),
    record.search_text,
    record.private_search_text,
  ].filter(Boolean).join(' ')));
}

function freezeRecord(record: CompactArchiveRecord): CompactArchiveRecord {
  return Object.freeze({
    ...record,
    ...(record.tags ? { tags: Object.freeze([...record.tags]) as unknown as string[] } : {}),
    ...(record.collections ? { collections: Object.freeze([...record.collections]) as unknown as string[] } : {}),
    ...(record.relation_ids ? { relation_ids: Object.freeze([...record.relation_ids]) as unknown as string[] } : {}),
    ...(record.relation_kinds ? { relation_kinds: Object.freeze([...record.relation_kinds]) as unknown as string[] } : {}),
  });
}

function cloneRecord(record: CompactArchiveRecord): CompactArchiveRecord {
  return {
    ...record,
    ...(record.tags ? { tags: [...record.tags] } : {}),
    ...(record.collections ? { collections: [...record.collections] } : {}),
    ...(record.relation_ids ? { relation_ids: [...record.relation_ids] } : {}),
    ...(record.relation_kinds ? { relation_kinds: [...record.relation_kinds] } : {}),
  };
}

function compactSnapshotRecord(record: CompactArchiveRecord): CompactArchiveRecord {
  const snapshot: CompactArchiveRecord = {
    id: record.id,
    chamber: record.chamber,
    type: record.type,
    at: record.at,
    summary: record.summary,
    path: record.path,
  };
  for (const key of ['source', 'source_label', 'pack', 'project', 'title', 'search_text'] as const) {
    if (record[key]) snapshot[key] = record[key];
  }
  for (const key of ['tags', 'collections', 'relation_ids', 'relation_kinds'] as const) {
    const value = record[key];
    if (value?.length) snapshot[key] = [...value];
  }
  if (record.favorite) snapshot.favorite = true;
  if (record.hidden) snapshot.hidden = true;
  return snapshot;
}

function compareRecords(left: CompactArchiveRecord, right: CompactArchiveRecord): number {
  return right.at.localeCompare(left.at) || left.path.localeCompare(right.path);
}

function intersection(left: Set<string>, right: Set<string>): Set<string> {
  const output = new Set<string>();
  for (const value of left) if (right.has(value)) output.add(value);
  return output;
}
