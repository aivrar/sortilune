import type {
  CanvasPackPalette,
  ConstraintPackItem,
  DiaryPackItem,
  LotteryPackPreset,
  OraclePackCard,
  PackContentReference,
} from '../domain/packs.js';
import type { JsonValue } from '../domain/archive-record.js';
import { parseSha256Hex } from '../domain/identifiers.js';
import { packRepository, type PackRepository, type PackVersionView } from './repository.js';

export interface ContentSource {
  type: 'builtin' | 'pack';
  id: string;
  label: string;
  version: string;
  digest?: string;
  pack_id?: string;
}

export interface OracleDeckDefinition {
  id: string;
  label: string;
  count: number;
  hint: string;
  origin: string;
  blurb: string;
  source: ContentSource;
  load(): Promise<unknown[]>;
}

export interface ConstraintLibraryDefinition {
  id: string;
  label: string;
  description: string;
  source: ContentSource;
  load(): Promise<ConstraintPackItem[]>;
}

export interface DiaryLibraryDefinition {
  id: string;
  label: string;
  source: ContentSource;
  load(): Promise<{ prompts: DiaryPackItem[]; words: DiaryPackItem[] }>;
}

export type LotteryPresetDefinition = LotteryPackPreset & { source: ContentSource };

export interface CanvasPaletteDefinition extends CanvasPackPalette {
  source: ContentSource;
}

const BUILTIN_SOURCE: ContentSource = Object.freeze({
  type: 'builtin', id: 'builtin.sortilune', label: 'Built into Sortilune', version: '1.0.0',
});

const BUILTIN_ORACLE_DECKS: OracleDeckDefinition[] = [
  oracleDeck('tarot', 'Tarot', 78, '78 cards · Major + Minor Arcana', 'Rider–Waite tradition',
    'The classic 78-card divination deck. 22 Major Arcana for life’s larger movements, plus four suits for daily currents, choices, and pressures.',
    () => import('../chambers/oracle/decks/generated/tarot.generated.js')),
  oracleDeck('i-ching', 'I-Ching', 64, '64 hexagrams', 'Wilhelm / Baynes tradition',
    'The Chinese Book of Changes. Sixty-four hexagrams whose patterns describe the character of a moment.',
    () => import('../chambers/oracle/decks/generated/i-ching.generated.js')),
  oracleDeck('runes', 'Runes', 24, '24 runes · Elder Futhark', 'Germanic Iron Age tradition',
    'The Elder Futhark: 24 carved symbols naming material and communal forces.',
    () => import('../chambers/oracle/decks/generated/runes.generated.js')),
  oracleDeck('cosmic', 'Cosmic', 36, '36 original cards', 'Original to Sortilune',
    'An original deck of 36 cards drawn from astronomy and philosophy across six categories of mind and matter.',
    () => import('../chambers/oracle/decks/generated/cosmic.generated.js')),
];

const BUILTIN_CONSTRAINTS: ConstraintLibraryDefinition[] = ([
  ['creative', 'Creative', 'Apply a discipline to your making.'],
  ['behavioral', 'Behavioral', 'A small move different from usual.'],
  ['perceptual', 'Perceptual', 'Something to notice, count, or watch.'],
  ['linguistic', 'Linguistic', 'A constraint on language and speech.'],
  ['whimsical', 'Whimsical', 'Slower, stranger, quieter.'],
] as const).map(([id, label, description]) => ({
  id, label, description, source: BUILTIN_SOURCE,
  async load(): Promise<ConstraintPackItem[]> {
    const mod = await import(`../chambers/constraint/libraries/${id}.json`);
    const values = (mod.default || mod) as string[];
    return values.map((text, index) => ({ id: `${id}-${index + 1}`, text, category: id }));
  },
}));

export class ContentRegistry {
  readonly #repository: PackRepository;
  #versions: PackVersionView[] = [];
  #listeners = new Set<() => void>();
  #unsubscribe: (() => void) | null = null;

  constructor(repository: PackRepository = packRepository) {
    this.#repository = repository;
    this.#versions = repository.snapshot.versions.filter((version) => version.effective);
    this.#unsubscribe = repository.subscribe((snapshot) => {
      this.#versions = snapshot.versions.filter((version) => version.effective);
      for (const listener of this.#listeners) listener();
    });
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  dispose(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = null;
    this.#listeners.clear();
  }

  oracleDecks(): OracleDeckDefinition[] {
    const custom = this.#kind('oracle-deck').map((version): OracleDeckDefinition => {
      const content = version.pack.content as { cards: OraclePackCard[] };
      const source = sourceFor(version);
      return {
        id: contentId(version),
        label: source.label,
        count: content.cards.length,
        hint: `${content.cards.length} custom cards`,
        origin: `${version.pack.author.name} · ${licenseLabel(version)}`,
        blurb: version.pack.description || version.pack.attribution,
        source,
        async load() { return structuredClone(content.cards); },
      };
    });
    return [...BUILTIN_ORACLE_DECKS, ...custom];
  }

  constraintLibraries(): ConstraintLibraryDefinition[] {
    const custom = this.#kind('constraints').map((version): ConstraintLibraryDefinition => {
      const content = version.pack.content as { items: ConstraintPackItem[] };
      const source = sourceFor(version);
      return {
        id: contentId(version),
        label: source.label,
        description: version.pack.description || version.pack.attribution,
        source,
        async load() { return structuredClone(content.items); },
      };
    });
    return [...BUILTIN_CONSTRAINTS, ...custom];
  }

  diaryLibraries(): DiaryLibraryDefinition[] {
    const builtIn: DiaryLibraryDefinition = {
      id: 'builtin.diary', label: 'Sortilune prompts', source: BUILTIN_SOURCE,
      async load() {
        const [promptsModule, wordsModule] = await Promise.all([
          import('../chambers/diary/prompts.json'), import('../chambers/diary/words.json'),
        ]);
        const prompts = (promptsModule.default || promptsModule) as string[];
        const words = (wordsModule.default || wordsModule) as string[];
        return {
          prompts: prompts.map((text, index) => ({ id: `prompt-${index + 1}`, text })),
          words: words.map((text, index) => ({ id: `word-${index + 1}`, text })),
        };
      },
    };
    const custom = this.#kind('diary-prompts').map((version): DiaryLibraryDefinition => {
      const content = version.pack.content as { prompts: DiaryPackItem[]; words: DiaryPackItem[] };
      const source = sourceFor(version);
      return {
        id: contentId(version), label: source.label, source,
        async load() { return structuredClone(content); },
      };
    });
    return [builtIn, ...custom];
  }

  lotteryPresets(tool?: LotteryPackPreset['tool']): LotteryPresetDefinition[] {
    return this.#kind('lottery-presets').flatMap((version) => {
      const content = version.pack.content as { presets: LotteryPackPreset[] };
      return content.presets
        .filter((preset) => tool === undefined || preset.tool === tool)
        .map((preset) => ({ ...structuredClone(preset), source: sourceFor(version) }));
    });
  }

  canvasPalettes(): CanvasPaletteDefinition[] {
    const builtIn: CanvasPaletteDefinition = {
      id: 'sortilune',
      name: 'Sortilune',
      colors: ['#D4A574', '#7FB3D5', '#E08552', '#5FB3A5', '#C98A4A', '#9D8FC0', '#8DB58A', '#C97171'],
      source: BUILTIN_SOURCE,
    };
    const custom = this.#kind('canvas-palettes').flatMap((version) => {
      const content = version.pack.content as { palettes: CanvasPackPalette[] };
      return content.palettes.map((palette) => ({ ...structuredClone(palette), source: sourceFor(version) }));
    });
    return [builtIn, ...custom];
  }

  reference(source: ContentSource, itemId: string, snapshot: unknown): PackContentReference | undefined {
    if (source.type !== 'pack' || !source.pack_id || !source.digest) return undefined;
    return {
      id: source.pack_id,
      version: source.version,
      digest: parseSha256Hex(source.digest),
      item_id: itemId,
      content_snapshot: toJsonValue(snapshot),
    };
  }

  #kind(kind: PackVersionView['pack']['kind']): PackVersionView[] {
    return this.#versions.filter((version) => version.pack.kind === kind);
  }
}

function oracleDeck(
  id: string,
  label: string,
  count: number,
  hint: string,
  origin: string,
  blurb: string,
  loader: () => Promise<{ default?: unknown[] } | unknown[]>,
): OracleDeckDefinition {
  return {
    id, label, count, hint, origin, blurb, source: BUILTIN_SOURCE,
    async load() {
      const mod = await loader();
      const loaded = (mod as { default?: unknown[] }).default ?? mod;
      return Array.isArray(loaded) ? structuredClone(loaded) : [];
    },
  };
}

function sourceFor(version: PackVersionView): ContentSource {
  return {
    type: 'pack',
    id: contentId(version),
    label: `${version.pack.name} ${version.pack.version}`,
    version: version.pack.version,
    digest: version.digest,
    pack_id: version.pack.pack_id,
  };
}

function contentId(version: PackVersionView): string {
  return `pack:${version.pack.pack_id}:${version.pack.version}`;
}

function licenseLabel(version: PackVersionView): string {
  return version.pack.license.type === 'spdx' ? version.pack.license.expression : version.pack.license.name;
}

function toJsonValue(value: unknown): JsonValue {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError('Pack content snapshot must be JSON-serializable.');
  return JSON.parse(serialized) as JsonValue;
}

export const contentRegistry = new ContentRegistry();
