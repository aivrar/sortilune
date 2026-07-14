const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/;

export interface ImportedTextOptions {
  maxCodeUnits?: number;
  label?: string;
}

/** Normalize untrusted imported user-facing text at its documented boundary. */
export function normalizeImportedText(value: unknown, options: ImportedTextOptions = {}): string {
  const label = options.label ?? 'imported text';
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string`);
  if (LONE_SURROGATE.test(value)) throw new TypeError(`${label} contains an unpaired Unicode surrogate`);
  const normalized = value.normalize('NFC');
  const maximum = options.maxCodeUnits ?? 1_000_000;
  if (!Number.isSafeInteger(maximum) || maximum < 0) {
    throw new RangeError('maxCodeUnits must be a non-negative safe integer');
  }
  if (normalized.length > maximum) throw new RangeError(`${label} exceeds ${maximum} UTF-16 code units`);
  return normalized;
}

/** Existing stored text is returned byte-semantically unchanged after UTF-8 decoding. */
export function preserveStoredText(value: unknown, label = 'stored text'): string {
  if (typeof value !== 'string') throw new TypeError(`${label} must be a string`);
  return value;
}
