import type { ArchiveItem } from './repository.js';

export interface CompactArchiveRecord {
  id: string;
  chamber: string;
  type: string;
  at: string;
  summary: string;
  path: string;
}

export class CompactArchiveIndex {
  readonly #records = new Map<string, CompactArchiveRecord>();
  readonly #postings = new Map<string, Set<string>>();

  constructor(records: CompactArchiveRecord[] = []) {
    for (const record of records) this.upsert(record);
  }

  static fromItems(items: ArchiveItem[]): CompactArchiveIndex {
    return new CompactArchiveIndex(items.flatMap((item) => (
      item.status === 'ok' && 'id' in item
        ? [{
            id: item.id,
            chamber: item.chamber,
            type: item.type,
            at: item.at,
            summary: item.summary,
            path: item.path,
          }]
        : []
    )));
  }

  upsert(record: CompactArchiveRecord): void {
    const previous = this.#records.get(record.id);
    if (previous) this.#removePostings(previous);
    const stored = Object.freeze({ ...record });
    this.#records.set(stored.id, stored);
    for (const token of recordTokens(stored)) {
      const ids = this.#postings.get(token) ?? new Set<string>();
      ids.add(stored.id);
      this.#postings.set(token, ids);
    }
  }

  remove(id: string): boolean {
    const record = this.#records.get(id);
    if (!record) return false;
    this.#removePostings(record);
    return this.#records.delete(id);
  }

  search(query: string, chamber = 'all'): CompactArchiveRecord[] {
    const tokens = tokenize(query);
    let ids: Set<string> | null = null;
    for (const token of tokens) {
      const posting = this.#postings.get(token) ?? new Set<string>();
      ids = ids === null ? new Set(posting) : intersection(ids, posting);
      if (ids.size === 0) return [];
    }
    const candidates = ids === null ? this.#records.values() : [...ids].map((id) => this.#records.get(id)!);
    return [...candidates]
      .filter((record) => chamber === 'all' || record.chamber === chamber)
      .sort((left, right) => right.at.localeCompare(left.at));
  }

  snapshot(): CompactArchiveRecord[] {
    return [...this.#records.values()];
  }

  get size(): number {
    return this.#records.size;
  }

  #removePostings(record: CompactArchiveRecord): void {
    for (const token of recordTokens(record)) {
      const ids = this.#postings.get(token);
      ids?.delete(record.id);
      if (ids?.size === 0) this.#postings.delete(token);
    }
  }
}

function recordTokens(record: CompactArchiveRecord): Set<string> {
  return new Set(tokenize(`${record.summary} ${record.type} ${record.chamber}`));
}

function tokenize(value: string): string[] {
  return value.toLocaleLowerCase('en-US').match(/[\p{L}\p{N}]+/gu) ?? [];
}

function intersection(left: Set<string>, right: Set<string>): Set<string> {
  const output = new Set<string>();
  for (const value of left) if (right.has(value)) output.add(value);
  return output;
}
