import type { JsonValue } from '../domain/archive-record.js';
import { nowRfc3339, parseSha256Hex } from '../domain/identifiers.js';
import type { PortableReceipt, ReceiptSourceKind, ReceiptVerification } from '../domain/receipts.js';
import { validateReceipt } from '../schemas/validate.js';

const MAX_VALUES = 50_000;
const MAX_DEPTH = 64;

export interface ReceiptDraft {
  sourceKind: ReceiptSourceKind;
  sourceId: string;
  title: string;
  content: JsonValue;
  limitations?: string[];
}

export async function createReceipt(draft: ReceiptDraft): Promise<PortableReceipt> {
  const base = {
    schema: 'sortilune.receipt' as const,
    schema_version: 1 as const,
    kind: 'result' as const,
    created_at: nowRfc3339(),
    source: {
      kind: draft.sourceKind,
      id: boundedText(draft.sourceId, 200, 'receipt source ID'),
      title: boundedText(draft.title, 320, 'receipt title'),
    },
    content: structuredClone(draft.content),
    limitations: (draft.limitations ?? defaultLimitations()).map((item) => boundedText(item, 400, 'receipt limitation')).slice(0, 8),
  };
  const value = parseSha256Hex(await sha256(canonicalJson(base)));
  const receipt: PortableReceipt = {
    ...base,
    integrity: {
      algorithm: 'SHA-256',
      canonicalization: 'sortilune.canonical-json/v1',
      value,
    },
  };
  if (!validateReceipt(receipt)) throw new TypeError(`Could not create a valid receipt: ${validationMessage()}`);
  return receipt;
}

export async function verifyReceipt(input: unknown): Promise<ReceiptVerification> {
  const envelope = objectValue(input);
  if (envelope.schema !== 'sortilune.receipt' || envelope.schema_version !== 1) {
    return { status: 'unsupported', reason: 'This is not a supported Sortilune receipt version.' };
  }
  if (!validateReceipt(input)) return { status: 'invalid', reason: validationMessage() };
  if (input.integrity.algorithm !== 'SHA-256' || input.integrity.canonicalization !== 'sortilune.canonical-json/v1') {
    return { status: 'unsupported', reason: 'The receipt uses an unsupported integrity recipe.' };
  }
  const { integrity, ...base } = input;
  let actual: string;
  try {
    actual = await sha256(canonicalJson(base));
  } catch (error) {
    return { status: 'invalid', reason: messageOf(error) };
  }
  return actual === integrity.value
    ? { status: 'valid', receipt: structuredClone(input), expected: integrity.value, actual }
    : { status: 'changed', receipt: structuredClone(input), expected: integrity.value, actual };
}

export function canonicalJson(value: unknown): string {
  const state = { count: 0, ancestors: new Set<object>() };
  return canonicalValue(value, 0, state);
}

export function receiptJson(receipt: PortableReceipt): string {
  if (!validateReceipt(receipt)) throw new TypeError(`Cannot export an invalid receipt: ${validationMessage()}`);
  return `${JSON.stringify(receipt, null, 2)}\n`;
}

export function downloadReceipt(receipt: PortableReceipt): void {
  const blob = new Blob([receiptJson(receipt)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeName(receipt.source.title)}.sortilune-receipt.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function canonicalValue(value: unknown, depth: number, state: { count: number; ancestors: Set<object> }): string {
  state.count += 1;
  if (state.count > MAX_VALUES) throw new TypeError('Receipt content contains too many values.');
  if (depth > MAX_DEPTH) throw new TypeError('Receipt content is too deeply nested.');
  if (value === null || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Receipt content contains a non-finite number.');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    rejectLoneSurrogates(value);
    return JSON.stringify(value);
  }
  if (!value || typeof value !== 'object') throw new TypeError('Receipt content must contain JSON values only.');
  if (state.ancestors.has(value)) throw new TypeError('Receipt content contains a circular reference.');
  state.ancestors.add(value);
  try {
    if (Array.isArray(value)) return `[${value.map((item) => canonicalValue(item, depth + 1, state)).join(',')}]`;
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => {
      rejectLoneSurrogates(key);
      return `${JSON.stringify(key)}:${canonicalValue(record[key], depth + 1, state)}`;
    }).join(',')}}`;
  } finally {
    state.ancestors.delete(value);
  }
}

function rejectLoneSurrogates(value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw new TypeError('Receipt text contains an unpaired Unicode surrogate.');
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new TypeError('Receipt text contains an unpaired Unicode surrogate.');
    }
  }
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function defaultLimitations(): string[] {
  return [
    'The checksum detects changes to this receipt; it does not prove authorship or trusted time.',
    'The receipt is a snapshot and does not modify or replace the original Archive record.',
    'Referenced image or audio files are not embedded in the JSON receipt.',
  ];
}

function boundedText(value: string, maximum: number, label: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maximum) throw new TypeError(`${label} must contain 1 to ${maximum} characters.`);
  return normalized;
}

function safeName(value: string): string {
  const result = value.normalize('NFC').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 80);
  return result || 'sortilune-result';
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function validationMessage(): string {
  const error = validateReceipt.errors?.[0];
  return error ? `${error.instancePath || '/'} ${error.keyword}` : 'unknown receipt validation error';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
