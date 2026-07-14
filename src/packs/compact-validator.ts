import type { PackKind } from '../domain/packs.js';

export interface CompactPackIssue {
  path: string;
  code: string;
  message: string;
}

const IDENTIFIER = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/u;
const COLOR = /^#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$/u;
const KINDS = new Set<PackKind>(['oracle-deck', 'constraints', 'diary-prompts', 'lottery-presets', 'canvas-palettes']);

export function compactPackIssues(input: unknown): CompactPackIssue[] {
  const issues: CompactPackIssue[] = [];
  const pack = record(input, '$', issues);
  if (!pack) return issues;
  exactKeys(pack, '$', [
    'schema', 'schema_version', 'pack_id', 'version', 'kind', 'name', 'description',
    'author', 'attribution', 'license', 'dependencies', 'content',
  ], issues);
  constant(pack.schema, 'sortilune.pack', '/schema', issues);
  constant(pack.schema_version, 1, '/schema_version', issues);
  text(pack.pack_id, '/pack_id', 1, 96, issues, IDENTIFIER);
  text(pack.version, '/version', 5, 64, issues, SEMVER);
  text(pack.name, '/name', 1, 120, issues);
  optionalText(pack.description, '/description', 1000, issues);
  text(pack.attribution, '/attribution', 1, 1000, issues);

  const kind = typeof pack.kind === 'string' && KINDS.has(pack.kind as PackKind)
    ? pack.kind as PackKind
    : null;
  if (!kind) add(issues, '/kind', 'schema.enum', 'Pack kind is not supported.');
  validateAuthor(pack.author, issues);
  validateLicense(pack.license, issues);
  validateDependencies(pack.dependencies, issues);
  if (kind) validateContent(kind, pack.content, issues);
  return issues.slice(0, 12);
}

function validateAuthor(input: unknown, issues: CompactPackIssue[]): void {
  const value = record(input, '/author', issues);
  if (!value) return;
  exactKeys(value, '/author', ['name'], issues);
  text(value.name, '/author/name', 1, 120, issues);
}

function validateLicense(input: unknown, issues: CompactPackIssue[]): void {
  const value = record(input, '/license', issues);
  if (!value) return;
  if (value.type === 'spdx') {
    exactKeys(value, '/license', ['type', 'expression'], issues);
    text(value.expression, '/license/expression', 1, 240, issues);
    return;
  }
  if (value.type === 'custom') {
    exactKeys(value, '/license', ['type', 'name', 'text'], issues);
    text(value.name, '/license/name', 1, 120, issues);
    text(value.text, '/license/text', 1, 10_000, issues);
    return;
  }
  add(issues, '/license/type', 'schema.enum', 'License type must be spdx or custom.');
}

function validateDependencies(input: unknown, issues: CompactPackIssue[]): void {
  if (input === undefined) return;
  const values = array(input, '/dependencies', 0, 32, issues);
  if (!values) return;
  values.forEach((inputValue, index) => {
    const path = `/dependencies/${index}`;
    const value = record(inputValue, path, issues);
    if (!value) return;
    exactKeys(value, path, ['pack_id', 'version'], issues);
    text(value.pack_id, `${path}/pack_id`, 1, 96, issues, IDENTIFIER);
    text(value.version, `${path}/version`, 5, 64, issues, SEMVER);
  });
}

function validateContent(kind: PackKind, input: unknown, issues: CompactPackIssue[]): void {
  const content = record(input, '/content', issues);
  if (!content) return;
  if (kind === 'oracle-deck') {
    exactKeys(content, '/content', ['cards'], issues);
    const cards = array(content.cards, '/content/cards', 1, 500, issues);
    cards?.forEach((item, index) => validateOracleCard(item, `/content/cards/${index}`, issues));
  } else if (kind === 'constraints') {
    exactKeys(content, '/content', ['items'], issues);
    const items = array(content.items, '/content/items', 1, 2_000, issues);
    items?.forEach((item, index) => validateConstraint(item, `/content/items/${index}`, issues));
  } else if (kind === 'diary-prompts') {
    exactKeys(content, '/content', ['prompts', 'words'], issues);
    const prompts = array(content.prompts, '/content/prompts', 0, 2_000, issues);
    const words = array(content.words, '/content/words', 0, 5_000, issues);
    if (prompts && words && prompts.length + words.length === 0) {
      add(issues, '/content', 'schema.minItems', 'Diary packs need at least one prompt or word.');
    }
    prompts?.forEach((item, index) => validateDiaryItem(item, `/content/prompts/${index}`, 1_000, issues));
    words?.forEach((item, index) => validateDiaryItem(item, `/content/words/${index}`, 80, issues));
  } else if (kind === 'lottery-presets') {
    exactKeys(content, '/content', ['presets'], issues);
    const presets = array(content.presets, '/content/presets', 1, 500, issues);
    presets?.forEach((item, index) => validateLotteryPreset(item, `/content/presets/${index}`, issues));
  } else {
    exactKeys(content, '/content', ['palettes'], issues);
    const palettes = array(content.palettes, '/content/palettes', 1, 100, issues);
    palettes?.forEach((item, index) => validatePalette(item, `/content/palettes/${index}`, issues));
  }
}

function validateOracleCard(input: unknown, path: string, issues: CompactPackIssue[]): void {
  const value = record(input, path, issues);
  if (!value) return;
  exactKeys(value, path, ['id', 'name', 'meaning', 'symbol', 'category', 'keywords'], issues);
  itemId(value.id, `${path}/id`, issues);
  text(value.name, `${path}/name`, 1, 120, issues);
  text(value.meaning, `${path}/meaning`, 1, 2_000, issues);
  optionalText(value.symbol, `${path}/symbol`, 16, issues);
  optionalText(value.category, `${path}/category`, 64, issues);
  if (value.keywords !== undefined) {
    const keywords = array(value.keywords, `${path}/keywords`, 0, 16, issues);
    keywords?.forEach((keyword, index) => text(keyword, `${path}/keywords/${index}`, 1, 64, issues));
  }
}

function validateConstraint(input: unknown, path: string, issues: CompactPackIssue[]): void {
  const value = record(input, path, issues);
  if (!value) return;
  exactKeys(value, path, ['id', 'text', 'category'], issues);
  itemId(value.id, `${path}/id`, issues);
  text(value.text, `${path}/text`, 1, 500, issues);
  optionalText(value.category, `${path}/category`, 64, issues);
}

function validateDiaryItem(input: unknown, path: string, maximum: number, issues: CompactPackIssue[]): void {
  const value = record(input, path, issues);
  if (!value) return;
  exactKeys(value, path, ['id', 'text'], issues);
  itemId(value.id, `${path}/id`, issues);
  text(value.text, `${path}/text`, 1, maximum, issues);
}

function validateLotteryPreset(input: unknown, path: string, issues: CompactPackIssue[]): void {
  const value = record(input, path, issues);
  if (!value) return;
  itemId(value.id, `${path}/id`, issues);
  text(value.name, `${path}/name`, 1, 120, issues);
  if (value.tool === 'wheel' || value.tool === 'name-picker' || value.tool === 'shuffle') {
    exactKeys(value, path, ['id', 'name', 'tool', 'items'], issues);
    const items = array(value.items, `${path}/items`, 1, 1_000, issues);
    items?.forEach((item, index) => text(item, `${path}/items/${index}`, 1, 200, issues));
  } else if (value.tool === 'number') {
    exactKeys(value, path, ['id', 'name', 'tool', 'minimum', 'maximum', 'integer'], issues);
    boundedNumber(value.minimum, `${path}/minimum`, -1_000_000_000, 1_000_000_000, false, issues);
    boundedNumber(value.maximum, `${path}/maximum`, -1_000_000_000, 1_000_000_000, false, issues);
    boolean(value.integer, `${path}/integer`, issues);
  } else if (value.tool === 'dice') {
    exactKeys(value, path, ['id', 'name', 'tool', 'count', 'sides'], issues);
    boundedNumber(value.count, `${path}/count`, 1, 20, true, issues);
    boundedNumber(value.sides, `${path}/sides`, 2, 1_000, true, issues);
  } else if (value.tool === 'coin') {
    exactKeys(value, path, ['id', 'name', 'tool', 'heads', 'tails'], issues);
    text(value.heads, `${path}/heads`, 1, 80, issues);
    text(value.tails, `${path}/tails`, 1, 80, issues);
  } else {
    add(issues, `${path}/tool`, 'schema.enum', 'Lottery preset tool is not supported.');
  }
}

function validatePalette(input: unknown, path: string, issues: CompactPackIssue[]): void {
  const value = record(input, path, issues);
  if (!value) return;
  exactKeys(value, path, ['id', 'name', 'colors'], issues);
  itemId(value.id, `${path}/id`, issues);
  text(value.name, `${path}/name`, 1, 120, issues);
  const colors = array(value.colors, `${path}/colors`, 3, 12, issues);
  colors?.forEach((color, index) => text(color, `${path}/colors/${index}`, 7, 9, issues, COLOR));
}

function record(value: unknown, path: string, issues: CompactPackIssue[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    add(issues, path, 'schema.type', `${path} must be an object.`);
    return null;
  }
  return value as Record<string, unknown>;
}

function array(value: unknown, path: string, minimum: number, maximum: number, issues: CompactPackIssue[]): unknown[] | null {
  if (!Array.isArray(value)) {
    add(issues, path, 'schema.type', `${path} must be an array.`);
    return null;
  }
  if (value.length < minimum) add(issues, path, 'schema.minItems', `${path} has too few items.`);
  if (value.length > maximum) add(issues, path, 'schema.maxItems', `${path} has too many items.`);
  return value;
}

function exactKeys(value: Record<string, unknown>, path: string, allowed: string[], issues: CompactPackIssue[]): void {
  const accepted = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (!accepted.has(key)) add(issues, `${path === '$' ? '' : path}/${key}`, 'schema.additionalProperties', `${path} contains unsupported field ${key}.`);
  }
}

function itemId(value: unknown, path: string, issues: CompactPackIssue[]): void {
  text(value, path, 1, 96, issues, IDENTIFIER);
}

function optionalText(value: unknown, path: string, maximum: number, issues: CompactPackIssue[]): void {
  if (value !== undefined) text(value, path, 0, maximum, issues);
}

function text(value: unknown, path: string, minimum: number, maximum: number, issues: CompactPackIssue[], pattern?: RegExp): void {
  if (typeof value !== 'string') {
    add(issues, path, 'schema.type', `${path} must be text.`);
  } else if (value.length < minimum) {
    add(issues, path, 'schema.minLength', `${path} is empty or too short.`);
  } else if (value.length > maximum) {
    add(issues, path, 'schema.maxLength', `${path} is too long.`);
  } else if (pattern && !pattern.test(value)) {
    add(issues, path, 'schema.pattern', `${path} has an invalid format.`);
  }
}

function boundedNumber(value: unknown, path: string, minimum: number, maximum: number, integer: boolean, issues: CompactPackIssue[]): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || (integer && !Number.isInteger(value))) {
    add(issues, path, 'schema.type', `${path} must be ${integer ? 'an integer' : 'a number'}.`);
  } else if (value < minimum || value > maximum) {
    add(issues, path, 'schema.range', `${path} is outside the supported range.`);
  }
}

function boolean(value: unknown, path: string, issues: CompactPackIssue[]): void {
  if (typeof value !== 'boolean') add(issues, path, 'schema.type', `${path} must be true or false.`);
}

function constant(value: unknown, expected: unknown, path: string, issues: CompactPackIssue[]): void {
  if (value !== expected) add(issues, path, 'schema.const', `${path} has an unsupported value.`);
}

function add(issues: CompactPackIssue[], path: string, code: string, message: string): void {
  if (issues.length < 12) issues.push({ path: path || '$', code, message });
}
