import { invoke } from '@tauri-apps/api/core';
import type {
  InstalledPackVersion,
  PackEffectiveStatus,
  PackKind,
  PackRegistryDocument,
  PackRegistryEntry,
  SortilunePack,
} from '../domain/packs.js';
import { canonicalPackJson, normalizeAndValidatePack, sha256Text } from './validation.js';

const REGISTRY_SCHEMA = 'sortilune.pack-registry';
const IDENTIFIER = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const DIGEST = /^[0-9a-f]{64}$/u;

export interface SelectedPackFile {
  source_name: string;
  json_text: string;
  bytes: number;
}

export interface PackRepositoryTransport {
  available(): boolean;
  selectPackFile(): Promise<SelectedPackFile | null>;
  readRegistry(): Promise<string | null>;
  writeRegistry(json: string): Promise<string>;
  readContent(storageKey: string): Promise<string | null>;
  writeContent(storageKey: string, json: string): Promise<string>;
  deleteContent(storageKey: string): Promise<boolean>;
  exportPackFile(suggestedName: string, json: string): Promise<string | null>;
}

export interface PackVersionView extends InstalledPackVersion {
  status: PackEffectiveStatus;
  effective: boolean;
  errors: string[];
  missing_dependencies: string[];
}

export interface PackRepositorySnapshot {
  available: boolean;
  loading: boolean;
  registry_error: string | null;
  versions: PackVersionView[];
}

export interface StarterPackDraft {
  kind: Extract<PackKind, 'lottery-presets' | 'canvas-palettes' | 'constraints'>;
  name: string;
  content: SortilunePack['content'];
}

export class PackRepository {
  readonly #transport: PackRepositoryTransport;
  #registry: PackRegistryDocument = emptyRegistry();
  #snapshot: PackRepositorySnapshot;
  #listeners = new Set<(snapshot: PackRepositorySnapshot) => void>();

  constructor(transport: PackRepositoryTransport = nativeTransport) {
    this.#transport = transport;
    this.#snapshot = { available: transport.available(), loading: false, registry_error: null, versions: [] };
  }

  get snapshot(): PackRepositorySnapshot {
    return cloneSnapshot(this.#snapshot);
  }

  subscribe(listener: (snapshot: PackRepositorySnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async load(): Promise<PackRepositorySnapshot> {
    if (!this.#transport.available()) {
      this.#setSnapshot({ available: false, loading: false, registry_error: null, versions: [] });
      return this.snapshot;
    }
    this.#setSnapshot({ ...this.#snapshot, available: true, loading: true });
    try {
      const source = await this.#transport.readRegistry();
      this.#registry = source == null ? emptyRegistry() : parseRegistry(source);
      const loaded = await Promise.all(this.#registry.entries.map((entry) => this.#loadEntry(entry)));
      const versions = calculateStatuses(loaded);
      this.#setSnapshot({ available: true, loading: false, registry_error: null, versions });
    } catch (error) {
      this.#setSnapshot({
        available: true,
        loading: false,
        registry_error: friendlyError(error),
        versions: [],
      });
    }
    return this.snapshot;
  }

  async importFromDialog(): Promise<PackVersionView | null> {
    this.#assertAvailable();
    if (this.#snapshot.registry_error) throw new Error('Repair or remove the unreadable pack registry before importing.');
    const selected = await this.#transport.selectPackFile();
    if (!selected) return null;
    let input: unknown;
    try {
      input = JSON.parse(selected.json_text);
    } catch (error) {
      throw new TypeError(`Pack JSON could not be parsed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const pack = normalizeAndValidatePack(input);
    const canonical = canonicalPackJson(pack);
    const digest = await sha256Text(canonical);
    const storageKey = await sha256Text(`${pack.pack_id}\0${pack.version}`);
    const existing = this.#registry.entries.find((entry) => entry.pack_id === pack.pack_id && entry.version === pack.version);
    if (existing) {
      if (existing.digest !== digest) throw new Error(`${pack.pack_id} ${pack.version} is already installed with different content. Use a new version number.`);
      await this.load();
      return this.#snapshot.versions.find((item) => item.pack.pack_id === pack.pack_id && item.pack.version === pack.version) ?? null;
    }

    const entry: PackRegistryEntry = {
      pack_id: pack.pack_id,
      version: pack.version,
      kind: pack.kind,
      name: pack.name,
      digest,
      storage_key: storageKey,
      enabled: true,
      installed_at: new Date().toISOString(),
      source_name: selected.source_name.slice(0, 260),
      dependencies: pack.dependencies?.map((dependency) => ({ ...dependency })) ?? [],
    };
    let contentWritten = false;
    try {
      await this.#transport.writeContent(storageKey, canonical);
      contentWritten = true;
      await this.#persist({ ...this.#registry, entries: [...this.#registry.entries, entry] });
    } catch (error) {
      if (contentWritten) await this.#transport.deleteContent(storageKey).catch(() => false);
      throw error;
    }
    await this.load();
    return this.#snapshot.versions.find((item) => item.pack.pack_id === pack.pack_id && item.pack.version === pack.version) ?? null;
  }

  async setEnabled(packId: string, version: string, enabled: boolean): Promise<void> {
    this.#assertHealthy();
    let found = false;
    const entries = this.#registry.entries.map((entry) => {
      if (entry.pack_id !== packId || entry.version !== version) return entry;
      found = true;
      return { ...entry, enabled };
    });
    if (!found) throw new Error(`Pack ${packId} ${version} is not installed.`);
    await this.#persist({ ...this.#registry, entries });
    await this.load();
  }

  async uninstall(packId: string, version: string): Promise<void> {
    this.#assertHealthy();
    const entry = this.#registry.entries.find((candidate) => candidate.pack_id === packId && candidate.version === version);
    if (!entry) return;
    await this.#persist({
      ...this.#registry,
      entries: this.#registry.entries.filter((candidate) => candidate !== entry),
    });
    let cleanupError: unknown = null;
    try {
      await this.#transport.deleteContent(entry.storage_key);
    } catch (error) {
      cleanupError = error;
    }
    await this.load();
    if (cleanupError) {
      throw new Error(`Pack was uninstalled, but its unused content file could not be removed: ${friendlyError(cleanupError)}`);
    }
  }

  async recheck(): Promise<PackRepositorySnapshot> {
    return this.load();
  }

  async exportStarter(draft: StarterPackDraft): Promise<string | null> {
    this.#assertAvailable();
    const id = `local.${crypto.randomUUID().toLowerCase()}`;
    const pack = normalizeAndValidatePack({
      schema: 'sortilune.pack',
      schema_version: 1,
      pack_id: id,
      version: '1.0.0',
      kind: draft.kind,
      name: draft.name.trim().slice(0, 120) || 'Sortilune starter pack',
      description: 'Starter pack exported locally from Sortilune.',
      author: { name: 'Local Sortilune user' },
      attribution: 'Created locally in Sortilune.',
      license: {
        type: 'custom',
        name: 'Private use',
        text: 'Personal starter content. Edit the license before sharing this pack.',
      },
      content: draft.content,
    });
    const pretty = `${JSON.stringify(JSON.parse(canonicalPackJson(pack)), null, 2)}\n`;
    return this.#transport.exportPackFile(slug(draft.name), pretty);
  }

  async #loadEntry(entry: PackRegistryEntry): Promise<PackVersionView> {
    const errors: string[] = [];
    let pack: SortilunePack | null = null;
    try {
      const source = await this.#transport.readContent(entry.storage_key);
      if (source == null) throw new Error('Stored content file is missing.');
      const digest = await sha256Text(source);
      if (digest !== entry.digest) throw new Error('Stored content digest no longer matches the registry.');
      pack = normalizeAndValidatePack(JSON.parse(source));
      if (pack.pack_id !== entry.pack_id || pack.version !== entry.version || pack.kind !== entry.kind || pack.name !== entry.name) {
        throw new Error('Stored pack identity no longer matches the registry.');
      }
    } catch (error) {
      errors.push(friendlyError(error));
    }
    const fallback: SortilunePack = pack ?? {
      schema: 'sortilune.pack', schema_version: 1, pack_id: entry.pack_id, version: entry.version,
      kind: entry.kind, name: entry.name, author: { name: 'Unavailable' }, attribution: 'Unavailable',
      license: { type: 'custom', name: 'Unavailable', text: 'Stored content could not be read.' },
      content: fallbackContent(entry.kind),
    };
    return {
      pack: fallback,
      digest: entry.digest,
      storage_key: entry.storage_key,
      enabled: entry.enabled,
      installed_at: entry.installed_at,
      source_name: entry.source_name,
      status: errors.length > 0 ? 'invalid' : entry.enabled ? 'installed' : 'disabled',
      effective: errors.length === 0 && entry.enabled,
      errors,
      missing_dependencies: [],
    };
  }

  async #persist(registry: PackRegistryDocument): Promise<void> {
    const next = { ...registry, updated_at: new Date().toISOString() };
    const text = `${JSON.stringify(next, null, 2)}\n`;
    await this.#transport.writeRegistry(text);
    this.#registry = next;
  }

  #assertAvailable(): void {
    if (!this.#transport.available()) throw new Error('Pack storage is available only in the desktop build.');
  }

  #assertHealthy(): void {
    this.#assertAvailable();
    if (this.#snapshot.registry_error) throw new Error('The pack registry is unreadable and was not changed.');
  }

  #setSnapshot(snapshot: PackRepositorySnapshot): void {
    this.#snapshot = snapshot;
    for (const listener of this.#listeners) listener(this.snapshot);
  }
}

function calculateStatuses(values: PackVersionView[]): PackVersionView[] {
  const effectiveKeys = new Set(values
    .filter((value) => value.errors.length === 0 && value.enabled)
    .map((value) => `${value.pack.pack_id}\0${value.pack.version}`));
  let changed = true;
  while (changed) {
    changed = false;
    for (const value of values) {
      const key = `${value.pack.pack_id}\0${value.pack.version}`;
      if (!effectiveKeys.has(key)) continue;
      const dependencyMissing = (value.pack.dependencies ?? [])
        .some((dependency) => !effectiveKeys.has(`${dependency.pack_id}\0${dependency.version}`));
      if (dependencyMissing) {
        effectiveKeys.delete(key);
        changed = true;
      }
    }
  }
  const newestById = new Map<string, string>();
  for (const value of values) {
    const current = newestById.get(value.pack.pack_id);
    if (!current || compareSemver(value.pack.version, current) > 0) newestById.set(value.pack.pack_id, value.pack.version);
  }
  return values.map((value) => {
    const missing = (value.pack.dependencies ?? [])
      .filter((dependency) => !effectiveKeys.has(`${dependency.pack_id}\0${dependency.version}`))
      .map((dependency) => `${dependency.pack_id} ${dependency.version}`);
    let status: PackEffectiveStatus;
    if (value.errors.length > 0) status = 'invalid';
    else if (missing.length > 0) status = 'missing-dependency';
    else if (!value.enabled) status = 'disabled';
    else if (newestById.get(value.pack.pack_id) !== value.pack.version) status = 'update-available';
    else status = 'installed';
    return { ...value, status, missing_dependencies: missing, effective: status === 'installed' || status === 'update-available' };
  }).sort((left, right) => left.pack.name.localeCompare(right.pack.name) || compareSemver(right.pack.version, left.pack.version));
}

function parseRegistry(source: string): PackRegistryDocument {
  let input: unknown;
  try { input = JSON.parse(source); } catch (error) { throw new Error(`Pack registry JSON is unreadable: ${friendlyError(error)}`); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Pack registry must be an object.');
  const value = input as Record<string, unknown>;
  if (value.schema !== REGISTRY_SCHEMA || value.schema_version !== 1 || typeof value.updated_at !== 'string' || !Array.isArray(value.entries)) {
    throw new Error('Pack registry has an unsupported format.');
  }
  if (value.entries.length > 1000) throw new Error('Pack registry contains too many entries.');
  const seen = new Set<string>();
  const entries = value.entries.map((candidate, index) => parseEntry(candidate, index));
  for (const entry of entries) {
    const identity = `${entry.pack_id}\0${entry.version}`;
    if (seen.has(identity)) throw new Error(`Pack registry repeats ${entry.pack_id} ${entry.version}.`);
    seen.add(identity);
  }
  return { schema: REGISTRY_SCHEMA, schema_version: 1, updated_at: value.updated_at, entries };
}

function parseEntry(candidate: unknown, index: number): PackRegistryEntry {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error(`Pack registry entry ${index} must be an object.`);
  const value = candidate as Record<string, unknown>;
  const allowed = ['pack_id', 'version', 'kind', 'name', 'digest', 'storage_key', 'enabled', 'installed_at', 'source_name', 'dependencies'];
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw new Error(`Pack registry entry ${index} contains an unsupported field.`);
  if (typeof value.pack_id !== 'string' || !IDENTIFIER.test(value.pack_id) || value.pack_id.length > 96) throw new Error(`Pack registry entry ${index} has an invalid ID.`);
  if (typeof value.version !== 'string' || compareSemver(value.version, value.version) !== 0) throw new Error(`Pack registry entry ${index} has an invalid version.`);
  if (!['oracle-deck', 'constraints', 'diary-prompts', 'lottery-presets', 'canvas-palettes'].includes(String(value.kind))) throw new Error(`Pack registry entry ${index} has an invalid kind.`);
  if (typeof value.name !== 'string' || !value.name || value.name.length > 120) throw new Error(`Pack registry entry ${index} has an invalid name.`);
  if (typeof value.digest !== 'string' || !DIGEST.test(value.digest) || typeof value.storage_key !== 'string' || !DIGEST.test(value.storage_key)) throw new Error(`Pack registry entry ${index} has an invalid digest.`);
  if (typeof value.enabled !== 'boolean' || typeof value.installed_at !== 'string' || typeof value.source_name !== 'string') throw new Error(`Pack registry entry ${index} has invalid metadata.`);
  if (!Array.isArray(value.dependencies) || value.dependencies.length > 32) throw new Error(`Pack registry entry ${index} has invalid dependencies.`);
  const dependencies = value.dependencies.map((dependency) => {
    if (!dependency || typeof dependency !== 'object' || Array.isArray(dependency)) throw new Error(`Pack registry entry ${index} has invalid dependencies.`);
    const item = dependency as Record<string, unknown>;
    if (typeof item.pack_id !== 'string' || !IDENTIFIER.test(item.pack_id) || typeof item.version !== 'string') throw new Error(`Pack registry entry ${index} has invalid dependencies.`);
    compareSemver(item.version, item.version);
    return { pack_id: item.pack_id, version: item.version };
  });
  return {
    pack_id: value.pack_id,
    version: value.version,
    kind: value.kind as PackKind,
    name: value.name,
    digest: value.digest,
    storage_key: value.storage_key,
    enabled: value.enabled,
    installed_at: value.installed_at,
    source_name: value.source_name.slice(0, 260),
    dependencies,
  };
}

function compareSemver(left: string, right: string): number {
  const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u;
  const a = pattern.exec(left);
  const b = pattern.exec(right);
  if (!a || !b) throw new TypeError('Version must use Semantic Versioning, such as 1.0.0.');
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(a[index]) - Number(b[index]);
    if (difference !== 0) return difference < 0 ? -1 : 1;
  }
  const ap = a[4]?.split('.') ?? [];
  const bp = b[4]?.split('.') ?? [];
  if (ap.length === 0 || bp.length === 0) return ap.length === bp.length ? 0 : ap.length === 0 ? 1 : -1;
  for (let index = 0; index < Math.max(ap.length, bp.length); index += 1) {
    if (ap[index] === undefined || bp[index] === undefined) return ap[index] === undefined ? -1 : 1;
    if (ap[index] === bp[index]) continue;
    const an = /^\d+$/u.test(ap[index]!);
    const bn = /^\d+$/u.test(bp[index]!);
    if (an && bn) return Number(ap[index]) < Number(bp[index]) ? -1 : 1;
    if (an !== bn) return an ? -1 : 1;
    return ap[index]! < bp[index]! ? -1 : 1;
  }
  return 0;
}

function fallbackContent(kind: PackKind): SortilunePack['content'] {
  if (kind === 'oracle-deck') return { cards: [] };
  if (kind === 'constraints') return { items: [] };
  if (kind === 'diary-prompts') return { prompts: [], words: [] };
  if (kind === 'lottery-presets') return { presets: [] };
  return { palettes: [] };
}

function emptyRegistry(): PackRegistryDocument {
  return { schema: REGISTRY_SCHEMA, schema_version: 1, updated_at: new Date(0).toISOString(), entries: [] };
}

function friendlyError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

function cloneSnapshot(snapshot: PackRepositorySnapshot): PackRepositorySnapshot {
  return structuredClone(snapshot);
}

function slug(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 60) || 'sortilune-starter';
}

const nativeTransport: PackRepositoryTransport = {
  available: () => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__),
  selectPackFile: () => invoke<SelectedPackFile | null>('select_pack_file'),
  readRegistry: () => invoke<string | null>('read_pack_registry'),
  writeRegistry: (json) => invoke<string>('write_pack_registry', { jsonText: json }),
  readContent: (storageKey) => invoke<string | null>('read_pack_content', { storageKey }),
  writeContent: (storageKey, json) => invoke<string>('write_pack_content', { storageKey, jsonText: json }),
  deleteContent: (storageKey) => invoke<boolean>('delete_pack_content', { storageKey }),
  exportPackFile: (suggestedName, json) => invoke<string | null>('export_pack_file', { suggestedName, jsonText: json }),
};

export const packRepository = new PackRepository();
