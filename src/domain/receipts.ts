import type { JsonValue } from './archive-record.js';
import type { Rfc3339Timestamp, Sha256Hex } from './identifiers.js';

export type ReceiptSourceKind = 'archive-record' | 'project-summary';

export interface PortableReceipt {
  schema: 'sortilune.receipt';
  schema_version: 1;
  kind: 'result';
  created_at: Rfc3339Timestamp;
  source: {
    kind: ReceiptSourceKind;
    id: string;
    title: string;
  };
  content: JsonValue;
  limitations: string[];
  integrity: {
    algorithm: 'SHA-256';
    canonicalization: 'sortilune.canonical-json/v1';
    value: Sha256Hex;
  };
}

export type ReceiptVerification =
  | { status: 'valid'; receipt: PortableReceipt; expected: string; actual: string }
  | { status: 'changed'; receipt: PortableReceipt; expected: string; actual: string }
  | { status: 'unsupported'; reason: string }
  | { status: 'invalid'; reason: string };
