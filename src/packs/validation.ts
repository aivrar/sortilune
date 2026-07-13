import parseSpdxExpression from 'spdx-expression-parse';
import type { SortilunePack } from '../domain/packs.js';
import { compactPackIssues } from './compact-validator.js';

export interface PackValidationIssue {
  path: string;
  code: string;
  message: string;
}

export class PackValidationError extends TypeError {
  readonly issues: PackValidationIssue[];

  constructor(issues: PackValidationIssue[]) {
    super(issues[0]?.message ?? 'Pack validation failed');
    this.name = 'PackValidationError';
    this.issues = issues;
  }
}

interface NormalizeCounter { nodes: number }

export function normalizeAndValidatePack(input: unknown): SortilunePack {
  const normalized = normalizeValue(input, '$', 0, { nodes: 0 });
  const shapeIssues = compactPackIssues(normalized);
  if (shapeIssues.length > 0) throw new PackValidationError(shapeIssues);

  const pack = normalized as SortilunePack;
  const issues: PackValidationIssue[] = [];
  if (pack.license.type === 'spdx') {
    try {
      parseSpdxExpression(pack.license.expression);
    } catch {
      issues.push({ path: '/license/expression', code: 'license.spdx', message: 'License expression is not valid SPDX syntax.' });
    }
  }

  const dependencies = new Set<string>();
  for (const [index, dependency] of (pack.dependencies ?? []).entries()) {
    const key = dependency.pack_id;
    if (dependencies.has(key)) {
      issues.push({ path: `/dependencies/${index}/pack_id`, code: 'dependency.duplicate', message: `Dependency ${key} is listed more than once.` });
    }
    if (key === pack.pack_id) {
      issues.push({ path: `/dependencies/${index}/pack_id`, code: 'dependency.self', message: 'A pack cannot depend on itself.' });
    }
    dependencies.add(key);
  }

  const ids = new Set<string>();
  for (const [path, id] of itemIds(pack)) {
    if (ids.has(id)) issues.push({ path, code: 'item.duplicate', message: `Item ID ${id} is used more than once.` });
    ids.add(id);
  }

  if (pack.kind === 'lottery-presets' && 'presets' in pack.content) {
    pack.content.presets.forEach((preset, index) => {
      if (preset.tool === 'number' && preset.minimum > preset.maximum) {
        issues.push({ path: `/content/presets/${index}`, code: 'preset.range', message: 'A number preset minimum cannot exceed its maximum.' });
      }
      if ((preset.tool === 'wheel' || preset.tool === 'name-picker') && preset.items.length < 2) {
        issues.push({ path: `/content/presets/${index}/items`, code: 'preset.items', message: `${preset.tool} presets need at least two items.` });
      }
    });
  }

  if (ids.size > 10_000) {
    issues.push({ path: '/content', code: 'content.limit', message: 'A pack can contain at most 10,000 identified items.' });
  }
  if (issues.length > 0) throw new PackValidationError(issues);
  return pack;
}

export function canonicalPackJson(pack: SortilunePack): string {
  return JSON.stringify(sortJson(pack));
}

export async function sha256Text(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeValue(value: unknown, path: string, depth: number, counter: NormalizeCounter): unknown {
  if (depth > 32) throw issue(path, 'json.depth', 'Pack JSON exceeds 32 levels of nesting.');
  counter.nodes += 1;
  if (counter.nodes > 50_000) throw issue(path, 'json.nodes', 'Pack JSON contains too many values.');
  if (typeof value === 'string') {
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)) {
      throw issue(path, 'text.control', 'Pack text contains unsupported control characters.');
    }
    return value.normalize('NFC');
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw issue(path, 'number.finite', 'Pack numbers must be finite.');
    return value;
  }
  if (Array.isArray(value)) return value.map((item, index) => normalizeValue(item, `${path}/${index}`, depth + 1, counter));
  if (!value || typeof value !== 'object') throw issue(path, 'json.type', 'Pack content must contain only JSON values.');
  const output: Record<string, unknown> = {};
  for (const [rawKey, child] of Object.entries(value)) {
    const key = rawKey.normalize('NFC');
    if (Object.hasOwn(output, key)) throw issue(`${path}/${key}`, 'key.normalized-duplicate', `Object key ${key} is duplicated after Unicode normalization.`);
    output[key] = normalizeValue(child, `${path}/${escapePointer(key)}`, depth + 1, counter);
  }
  return output;
}

function itemIds(pack: SortilunePack): Array<[string, string]> {
  if (pack.kind === 'oracle-deck' && 'cards' in pack.content) {
    return pack.content.cards.map((item, index) => [`/content/cards/${index}/id`, item.id]);
  }
  if (pack.kind === 'constraints' && 'items' in pack.content) {
    return pack.content.items.map((item, index) => [`/content/items/${index}/id`, item.id]);
  }
  if (pack.kind === 'diary-prompts' && 'prompts' in pack.content && 'words' in pack.content) {
    return [
      ...pack.content.prompts.map((item, index): [string, string] => [`/content/prompts/${index}/id`, item.id]),
      ...pack.content.words.map((item, index): [string, string] => [`/content/words/${index}/id`, item.id]),
    ];
  }
  if (pack.kind === 'lottery-presets' && 'presets' in pack.content) {
    return pack.content.presets.map((item, index) => [`/content/presets/${index}/id`, item.id]);
  }
  if (pack.kind === 'canvas-palettes' && 'palettes' in pack.content) {
    return pack.content.palettes.map((item, index) => [`/content/palettes/${index}/id`, item.id]);
  }
  return [];
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([key, child]) => [key, sortJson(child)]));
  }
  return value;
}

function issue(path: string, code: string, message: string): PackValidationError {
  return new PackValidationError([{ path, code, message }]);
}

function escapePointer(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}
