declare const stableIdBrand: unique symbol;
declare const rfc3339Brand: unique symbol;
declare const sha256Brand: unique symbol;

export type StableId = string & { readonly [stableIdBrand]: 'StableId' };
export type Rfc3339Timestamp = string & { readonly [rfc3339Brand]: 'Rfc3339Timestamp' };
export type Sha256Hex = string & { readonly [sha256Brand]: 'Sha256Hex' };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RFC3339_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export function isStableId(value: unknown): value is StableId {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function parseStableId(value: unknown): StableId {
  if (!isStableId(value)) throw new TypeError('stable ID must be a valid UUID');
  return value;
}

export function createStableId(): StableId {
  return parseStableId(crypto.randomUUID());
}

export async function stableIdFromText(value: string): Promise<StableId> {
  if (typeof value !== 'string' || value.length < 1 || value.length > 4096) {
    throw new TypeError('stable ID input must contain 1 to 4096 characters');
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return parseStableId(`${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`);
}

export function isRfc3339Timestamp(value: unknown): value is Rfc3339Timestamp {
  if (typeof value !== 'string' || value.length > 64) return false;
  const match = RFC3339_PATTERN.exec(value);
  if (!match) return false;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = offsetHourText === undefined ? 0 : Number(offsetHourText);
  const offsetMinute = offsetMinuteText === undefined ? 0 : Number(offsetMinuteText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;

  return month >= 1
    && month <= 12
    && day >= 1
    && day <= daysInMonth
    && hour <= 23
    && minute <= 59
    && second <= 59
    && offsetHour <= 23
    && offsetMinute <= 59
    && Number.isFinite(Date.parse(value));
}

export function parseRfc3339Timestamp(value: unknown): Rfc3339Timestamp {
  if (!isRfc3339Timestamp(value)) throw new TypeError('timestamp must be valid RFC 3339');
  return value;
}

export function nowRfc3339(): Rfc3339Timestamp {
  return parseRfc3339Timestamp(new Date().toISOString());
}

export function isSha256Hex(value: unknown): value is Sha256Hex {
  return typeof value === 'string' && SHA256_PATTERN.test(value);
}

export function parseSha256Hex(value: unknown): Sha256Hex {
  if (!isSha256Hex(value)) throw new TypeError('SHA-256 value must be 64 lowercase hexadecimal characters');
  return value;
}
