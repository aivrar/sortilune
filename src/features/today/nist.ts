import { fetchText } from '../../lib/http.js';
import { parseRfc3339Timestamp } from '../../domain/identifiers.js';
import {
  bytesToHexLower,
  concatBytes,
  digest,
  hexToBytesStrict,
  toArrayBuffer,
  utf8,
} from './crypto.js';
import type { LocalDayBounds } from './time.js';

const NIST_ORIGIN = 'https://beacon.nist.gov';
const API_ROOT = `${NIST_ORIGIN}/beacon/2.0`;
const MAX_PULSE_BYTES = 128 * 1024;
const MAX_CERTIFICATE_BYTES = 32 * 1024;
const HASH_HEX = /^[0-9a-f]{128}$/iu;
const SIGNATURE_HEX = /^[0-9a-f]+$/iu;
const PULSE_URI = /^https:\/\/beacon\.nist\.gov\/beacon\/2\.0\/chain\/(\d+)\/pulse\/(\d+)$/u;
const LIST_TYPES = ['previous', 'hour', 'day', 'month', 'year'] as const;

export type NistListType = typeof LIST_TYPES[number];
export type VerificationStatus = 'verified' | 'failed' | 'unknown' | 'unsupported';

export interface VerificationFact {
  status: VerificationStatus;
  code: string;
  detail: string;
}

export interface DailyVerification {
  schema: VerificationFact;
  output_hash: VerificationFact;
  certificate_digest: VerificationFact;
  signature: VerificationFact;
  live_refetch: VerificationFact;
  adjacent_links: VerificationFact;
}

export interface NistListValue {
  uri: string;
  type: NistListType;
  value: string;
}

export interface NistPulse {
  uri: string;
  version: '2.0' | 'Version 2.0';
  cipherSuite: 0;
  period: number;
  certificateId: string;
  chainIndex: number;
  pulseIndex: number;
  timeStamp: string;
  localRandomValue: string;
  external: { sourceId: string; statusCode: number; value: string };
  listValues: NistListValue[];
  precommitmentValue: string;
  statusCode: number;
  signatureValue: string;
  outputValue: string;
}

export interface NistCertificateCache {
  get(certificateId: string): Promise<string | null>;
  put(certificateId: string, pem: string): Promise<void>;
}

export interface VerifiedNistDay {
  pulse: NistPulse;
  certificatePem: string;
  requestedAt: string;
  requestedEpochMs: number;
  requestUrl: string;
  verification: DailyVerification;
}

export class NistSourceError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'NistSourceError';
    this.code = code;
  }
}

export class MemoryNistCertificateCache implements NistCertificateCache {
  readonly #values = new Map<string, string>();

  async get(certificateId: string): Promise<string | null> {
    return this.#values.get(certificateId.toLowerCase()) ?? null;
  }

  async put(certificateId: string, pem: string): Promise<void> {
    this.#values.set(certificateId.toLowerCase(), pem);
  }
}

export class NistBeaconClient {
  readonly #readText: typeof fetchText;
  readonly #cache: NistCertificateCache;

  constructor(options: { readText?: typeof fetchText; cache?: NistCertificateCache } = {}) {
    this.#readText = options.readText ?? fetchText;
    this.#cache = options.cache ?? new MemoryNistCertificateCache();
  }

  async fetchDay(bounds: LocalDayBounds, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<VerifiedNistDay> {
    const requestedAt = new Date().toISOString();
    const requestUrl = `${API_ROOT}/pulse/time/next/${bounds.startEpochMs}`;
    let sourceText: string;
    try {
      sourceText = await this.#readText(requestUrl, {
        signal: options.signal,
        timeoutMs: options.timeoutMs ?? 10_000,
        headers: { Accept: 'application/json' },
      });
    } catch (error) {
      const status = objectRecord(error).status;
      throw new NistSourceError(status === 404 ? 'no-pulse' : 'unavailable', status === 404
        ? `NIST published no pulse after ${bounds.startIso}`
        : 'NIST Beacon could not be reached', { cause: error });
    }
    const pulse = decodeNistPulseJson(sourceText);
    const pulseEpoch = Date.parse(pulse.timeStamp);
    if (pulseEpoch < bounds.startEpochMs || pulseEpoch >= bounds.endEpochMs) {
      throw new NistSourceError('out-of-day', `NIST returned ${pulse.timeStamp}, outside ${bounds.localDate} in ${bounds.timeZone}`);
    }

    let certificatePem = await this.#cache.get(pulse.certificateId);
    if (!certificatePem) {
      const certificateUrl = `${API_ROOT}/certificate/${pulse.certificateId}`;
      try {
        const fetchedCertificate = await this.#readText(certificateUrl, {
          signal: options.signal,
          timeoutMs: options.timeoutMs ?? 10_000,
          headers: { Accept: 'text/plain' },
        });
        assertBoundedUtf8(fetchedCertificate, MAX_CERTIFICATE_BYTES, 'certificate');
        certificatePem = fetchedCertificate;
      } catch (error) {
        throw new NistSourceError('certificate-unavailable', 'NIST pulse certificate could not be retrieved', { cause: error });
      }
    }

    if (!certificatePem) throw new NistSourceError('certificate-unavailable', 'NIST pulse certificate was empty');
    const certificate = certificatePem;
    const verification = await verifyNistPulse(pulse, certificate);
    for (const [name, fact] of Object.entries(verification)) {
      if (name === 'live_refetch' || name === 'adjacent_links') continue;
      if (fact.status !== 'verified') {
        throw new NistSourceError(fact.code, `${name.replaceAll('_', ' ')}: ${fact.detail}`);
      }
    }
    await this.#cache.put(pulse.certificateId, certificate);
    return {
      pulse,
      certificatePem: certificate,
      requestedAt,
      requestedEpochMs: bounds.startEpochMs,
      requestUrl,
      verification,
    };
  }

  async verifyStored(
    pulseValue: unknown,
    certificatePem: string,
    options: { liveRefetch?: boolean; adjacentLinks?: boolean; signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<DailyVerification> {
    let pulse: NistPulse;
    try {
      pulse = decodeNistPulseJson(JSON.stringify({ pulse: pulseValue }));
    } catch (error) {
      const verification = unknownVerification();
      verification.schema = failed('schema-invalid', error instanceof Error ? error.message : String(error));
      return verification;
    }
    const verification = await verifyNistPulse(pulse, certificatePem);
    if (options.liveRefetch) {
      let text: string;
      try {
        text = await this.#readText(pulse.uri, {
          signal: options.signal,
          timeoutMs: options.timeoutMs ?? 10_000,
          headers: { Accept: 'application/json' },
        });
      } catch {
        verification.live_refetch = unknown('refetch-unavailable', 'Live pulse refetch is currently unavailable.');
        text = '';
      }
      if (text) {
        try {
          const refetched = decodeNistPulseJson(text);
          verification.live_refetch = JSON.stringify(refetched) === JSON.stringify(pulse)
            ? verified('refetch-match', 'Live NIST pulse matches the stored pulse exactly.')
            : failed('refetch-mismatch', 'Live NIST pulse differs from the stored pulse.');
        } catch (error) {
          verification.live_refetch = failed('refetch-invalid', error instanceof Error ? error.message : String(error));
        }
      }
    }
    if (options.adjacentLinks) {
      const previous = pulse.listValues.find((value) => value.type === 'previous');
      if (!previous || pulse.pulseIndex === 1) {
        verification.adjacent_links = unknown('link-not-applicable', 'This pulse has no preceding pulse to check.');
      } else {
        let text: string;
        try {
          text = await this.#readText(previous.uri, {
            signal: options.signal,
            timeoutMs: options.timeoutMs ?? 10_000,
            headers: { Accept: 'application/json' },
          });
        } catch {
          verification.adjacent_links = unknown('link-unavailable', 'The preceding pulse is currently unavailable.');
          text = '';
        }
        if (text) {
          try {
            const preceding = decodeNistPulseJson(text);
            verification.adjacent_links = preceding.outputValue === previous.value
              ? verified('link-match', 'Preceding output matches the stored previous link.')
              : failed('link-mismatch', 'Preceding output does not match the stored previous link.');
          } catch (error) {
            verification.adjacent_links = failed('link-invalid', error instanceof Error ? error.message : String(error));
          }
        }
      }
    }
    return verification;
  }
}

export function decodeNistPulseJson(source: string): NistPulse {
  assertBoundedUtf8(source, MAX_PULSE_BYTES, 'pulse response');
  let decoded: unknown;
  try {
    decoded = JSON.parse(source);
  } catch (error) {
    throw new NistSourceError('invalid-json', 'NIST pulse response is not valid JSON', { cause: error });
  }
  const response = strictRecord(decoded, ['pulse'], 'response');
  const value = strictRecord(response.pulse, [
    'uri', 'version', 'cipherSuite', 'period', 'certificateId', 'chainIndex', 'pulseIndex',
    'timeStamp', 'localRandomValue', 'external', 'listValues', 'precommitmentValue',
    'statusCode', 'signatureValue', 'outputValue',
  ], 'pulse');
  const uri = boundedString(value.uri, 2048, 'pulse.uri');
  const uriMatch = PULSE_URI.exec(uri);
  if (!uriMatch) throw unsupported('pulse.uri is not a supported NIST v2 URI');
  const version = boundedString(value.version, 32, 'pulse.version');
  if (version !== '2.0' && version !== 'Version 2.0') throw unsupported(`unsupported NIST version: ${version}`);
  if (value.cipherSuite !== 0) throw unsupported(`unsupported NIST cipher suite: ${String(value.cipherSuite)}`);
  const period = uint(value.period, 1, 0xffff_ffff, 'pulse.period');
  const chainIndex = uint(value.chainIndex, 1, Number.MAX_SAFE_INTEGER, 'pulse.chainIndex');
  const pulseIndex = uint(value.pulseIndex, 1, Number.MAX_SAFE_INTEGER, 'pulse.pulseIndex');
  if (Number(uriMatch[1]) !== chainIndex || Number(uriMatch[2]) !== pulseIndex) {
    throw new NistSourceError('uri-index-mismatch', 'pulse URI indices do not match its fields');
  }
  const timeStamp = boundedString(value.timeStamp, 64, 'pulse.timeStamp');
  parseRfc3339Timestamp(timeStamp);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(timeStamp)) {
    throw unsupported('NIST timestamp is outside the supported UTC millisecond profile');
  }
  const external = strictRecord(value.external, ['sourceId', 'statusCode', 'value'], 'pulse.external');
  if (!Array.isArray(value.listValues) || value.listValues.length !== LIST_TYPES.length) {
    throw unsupported('NIST listValues must contain the five deployed chain-link fields');
  }
  const listValues = value.listValues.map((item, index): NistListValue => {
    const entry = strictRecord(item, ['uri', 'type', 'value'], `pulse.listValues[${index}]`);
    const type = boundedString(entry.type, 16, `pulse.listValues[${index}].type`);
    if (type !== LIST_TYPES[index]) throw unsupported(`unsupported NIST listValues order at ${index}`);
    const listUri = boundedString(entry.uri, 2048, `pulse.listValues[${index}].uri`);
    if (!PULSE_URI.test(listUri)) throw unsupported(`unsupported list value URI at ${index}`);
    return { uri: listUri, type, value: hashHex(entry.value, `pulse.listValues[${index}].value`) };
  });
  const signatureValue = boundedString(value.signatureValue, 8192, 'pulse.signatureValue');
  if (signatureValue.length < 512 || signatureValue.length % 2 !== 0 || !SIGNATURE_HEX.test(signatureValue)) {
    throw new NistSourceError('invalid-signature-field', 'pulse.signatureValue is not a bounded RSA signature');
  }
  return {
    uri,
    version,
    cipherSuite: 0,
    period,
    certificateId: hashHex(value.certificateId, 'pulse.certificateId'),
    chainIndex,
    pulseIndex,
    timeStamp,
    localRandomValue: hashHex(value.localRandomValue, 'pulse.localRandomValue'),
    external: {
      sourceId: hashHex(external.sourceId, 'pulse.external.sourceId'),
      statusCode: uint(external.statusCode, 0, 0xffff_ffff, 'pulse.external.statusCode'),
      value: hashHex(external.value, 'pulse.external.value'),
    },
    listValues,
    precommitmentValue: hashHex(value.precommitmentValue, 'pulse.precommitmentValue'),
    statusCode: uint(value.statusCode, 0, 0xffff_ffff, 'pulse.statusCode'),
    signatureValue: signatureValue.toLowerCase(),
    outputValue: hashHex(value.outputValue, 'pulse.outputValue'),
  };
}

export function serializeNistSigningInput(pulse: NistPulse): Uint8Array {
  const fields: Uint8Array[] = [
    lengthPrefixed(utf8(pulse.uri)),
    lengthPrefixed(utf8(pulse.version)),
    uint32(pulse.cipherSuite),
    uint32(pulse.period),
    lengthPrefixed(hexToBytesStrict(pulse.certificateId, 64)),
    uint64(pulse.chainIndex),
    uint64(pulse.pulseIndex),
    lengthPrefixed(utf8(pulse.timeStamp)),
    lengthPrefixed(hexToBytesStrict(pulse.localRandomValue, 64)),
    lengthPrefixed(hexToBytesStrict(pulse.external.sourceId, 64)),
    uint32(pulse.external.statusCode),
    lengthPrefixed(hexToBytesStrict(pulse.external.value, 64)),
  ];
  for (const value of pulse.listValues) fields.push(lengthPrefixed(hexToBytesStrict(value.value, 64)));
  fields.push(
    lengthPrefixed(hexToBytesStrict(pulse.precommitmentValue, 64)),
    uint32(pulse.statusCode),
  );
  return concatBytes(...fields);
}

export async function recomputeNistOutput(pulse: NistPulse): Promise<string> {
  return bytesToHexLower(await digest('SHA-512', concatBytes(
    serializeNistSigningInput(pulse),
    hexToBytesStrict(pulse.signatureValue),
  )));
}

export async function verifyNistPulse(pulse: NistPulse, certificatePem: string): Promise<DailyVerification> {
  const verification = unknownVerification();
  verification.schema = verified('schema-valid', 'Pulse fields match the supported NIST v2 API profile.');
  const recomputed = await recomputeNistOutput(pulse);
  verification.output_hash = recomputed === pulse.outputValue
    ? verified('output-match', 'Recomputed SHA-512 output matches the pulse.')
    : failed('output-mismatch', 'Recomputed SHA-512 output does not match the pulse.');

  let certificate: { der: Uint8Array; spki: Uint8Array };
  try {
    certificate = decodeCertificate(certificatePem);
  } catch (error) {
    verification.certificate_digest = failed('certificate-invalid', error instanceof Error ? error.message : String(error));
    return verification;
  }
  const certificateDigest = bytesToHexLower(await digest('SHA-512', certificate.der));
  if (certificateDigest !== pulse.certificateId) {
    verification.certificate_digest = failed('certificate-mismatch', 'Certificate DER digest does not match certificateId.');
    return verification;
  }
  verification.certificate_digest = verified('certificate-match', 'Certificate DER digest matches certificateId.');
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      toArrayBuffer(certificate.spki),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      toArrayBuffer(hexToBytesStrict(pulse.signatureValue)),
      toArrayBuffer(serializeNistSigningInput(pulse)),
    );
    verification.signature = valid
      ? verified('signature-valid', 'RSA PKCS#1 v1.5/SHA-512 signature is valid.')
      : failed('signature-invalid', 'Pulse signature is invalid.');
  } catch (error) {
    verification.signature = failed('signature-error', error instanceof Error ? error.message : String(error));
  }
  return verification;
}

export function decodeCertificate(pem: string): { der: Uint8Array; spki: Uint8Array } {
  assertBoundedUtf8(pem, MAX_CERTIFICATE_BYTES, 'certificate');
  const match = /^-----BEGIN CERTIFICATE-----\r?\n([A-Za-z0-9+/=\r\n]+)\r?\n-----END CERTIFICATE-----\r?\n?$/u.exec(pem);
  if (!match) throw new TypeError('certificate must contain one bounded PEM certificate');
  const base64 = match[1]!.replace(/[\r\n]/gu, '');
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    throw new TypeError('certificate PEM contains invalid base64');
  }
  const der = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (der.byteLength < 256 || der.byteLength > 16_384) throw new RangeError('certificate DER size is unsupported');
  return { der, spki: extractSubjectPublicKeyInfo(der) };
}

function extractSubjectPublicKeyInfo(der: Uint8Array): Uint8Array {
  const certificate = readTlv(der, 0);
  if (certificate.tag !== 0x30 || certificate.end !== der.byteLength) throw new TypeError('certificate is not one DER sequence');
  const tbs = readTlv(der, certificate.valueStart);
  if (tbs.tag !== 0x30) throw new TypeError('certificate TBSCertificate is malformed');
  let cursor = tbs.valueStart;
  let field = readTlv(der, cursor);
  if (field.tag === 0xa0) {
    cursor = field.end;
    field = readTlv(der, cursor);
  }
  // serialNumber, signature, issuer, validity, subject
  for (let index = 0; index < 5; index += 1) {
    cursor = field.end;
    field = readTlv(der, cursor);
  }
  if (field.tag !== 0x30 || field.end > tbs.end) throw new TypeError('certificate subjectPublicKeyInfo is malformed');
  return der.slice(field.start, field.end);
}

function readTlv(bytes: Uint8Array, start: number): { start: number; tag: number; valueStart: number; end: number } {
  if (!Number.isSafeInteger(start) || start < 0 || start + 2 > bytes.byteLength) throw new RangeError('truncated DER field');
  const tag = bytes[start]!;
  const firstLength = bytes[start + 1]!;
  let valueStart = start + 2;
  let length = firstLength;
  if ((firstLength & 0x80) !== 0) {
    const width = firstLength & 0x7f;
    if (width < 1 || width > 4 || valueStart + width > bytes.byteLength) throw new RangeError('unsupported DER length');
    length = 0;
    for (let index = 0; index < width; index += 1) length = length * 256 + bytes[valueStart + index]!;
    if (length < 128) throw new TypeError('DER length is not minimally encoded');
    valueStart += width;
  }
  const end = valueStart + length;
  if (!Number.isSafeInteger(end) || end > bytes.byteLength) throw new RangeError('truncated DER value');
  return { start, tag, valueStart, end };
}

function unknownVerification(): DailyVerification {
  return {
    schema: unknown('schema-not-checked', 'Schema has not been checked.'),
    output_hash: unknown('output-not-checked', 'Output hash has not been checked.'),
    certificate_digest: unknown('certificate-not-checked', 'Certificate digest has not been checked.'),
    signature: unknown('signature-not-checked', 'Signature has not been checked.'),
    live_refetch: unknown('refetch-not-run', 'Live refetch has not been run.'),
    adjacent_links: unknown('links-not-run', 'Adjacent chain links were not requested.'),
  };
}

function verified(code: string, detail: string): VerificationFact {
  return { status: 'verified', code, detail };
}

function failed(code: string, detail: string): VerificationFact {
  return { status: 'failed', code, detail };
}

function unknown(code: string, detail: string): VerificationFact {
  return { status: 'unknown', code, detail };
}

function uint32(value: number): Uint8Array {
  const output = new Uint8Array(4);
  new DataView(output.buffer).setUint32(0, value, false);
  return output;
}

function uint64(value: number): Uint8Array {
  const output = new Uint8Array(8);
  new DataView(output.buffer).setBigUint64(0, BigInt(value), false);
  return output;
}

function lengthPrefixed(value: Uint8Array): Uint8Array {
  return concatBytes(uint32(value.byteLength), value);
}

function hashHex(value: unknown, label: string): string {
  const text = boundedString(value, 128, label);
  if (!HASH_HEX.test(text)) throw new NistSourceError('invalid-field', `${label} must be a 64-byte hexadecimal value`);
  return text.toLowerCase();
}

function uint(value: unknown, minimum: number, maximum: number, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    throw new NistSourceError('invalid-field', `${label} is outside its supported integer range`);
  }
  return value as number;
}

function boundedString(value: unknown, maximum: number, label: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > maximum) {
    throw new NistSourceError('invalid-field', `${label} must contain 1 to ${maximum} characters`);
  }
  return value;
}

function strictRecord(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  const record = objectRecord(value);
  const actual = Object.keys(record);
  if (actual.length !== keys.length || keys.some((key) => !Object.hasOwn(record, key))
    || actual.some((key) => !keys.includes(key))) {
    throw unsupported(`${label} fields do not match the supported NIST profile`);
  }
  return record;
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function assertBoundedUtf8(value: string, maximum: number, label: string): void {
  if (typeof value !== 'string' || utf8(value).byteLength > maximum) {
    throw new NistSourceError('response-too-large', `${label} exceeds ${maximum} UTF-8 bytes`);
  }
}

function unsupported(message: string): NistSourceError {
  return new NistSourceError('unsupported-profile', message);
}
