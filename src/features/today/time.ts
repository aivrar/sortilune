const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u;
const DAY_MS = 86_400_000;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

export interface LocalDayBounds {
  localDate: string;
  timeZone: string;
  startEpochMs: number;
  endEpochMs: number;
  startIso: string;
  endIso: string;
  utcOffsetMinutes: number;
}

export function systemTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return validateTimeZone(zone || 'UTC');
}

export function validateTimeZone(value: string): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128) {
    throw new TypeError('time zone must contain 1 to 128 characters');
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(0);
  } catch {
    throw new RangeError(`unsupported IANA time zone: ${value}`);
  }
  return value;
}

export function parseLocalDate(value: string): string {
  const match = DATE_PATTERN.exec(value);
  if (!match) throw new TypeError('local date must use YYYY-MM-DD');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw new RangeError('local date is not a calendar date');
  }
  return value;
}

export function localDateAt(epochMs: number, timeZone: string): string {
  if (!Number.isFinite(epochMs)) throw new TypeError('epoch milliseconds must be finite');
  const parts = zonedParts(epochMs, validateTimeZone(timeZone));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function currentLocalDate(timeZone = systemTimeZone(), now = Date.now()): string {
  return localDateAt(now, timeZone);
}

export function localDayBounds(localDate: string, timeZone: string): LocalDayBounds {
  const date = parseLocalDate(localDate);
  const zone = validateTimeZone(timeZone);
  const nextDate = addCalendarDays(date, 1);
  const startEpochMs = firstInstantOfDate(date, zone);
  const endEpochMs = firstInstantOfDate(nextDate, zone);
  if (endEpochMs <= startEpochMs || endEpochMs - startEpochMs > 48 * 60 * 60 * 1000) {
    throw new RangeError('local day has unsupported time-zone bounds');
  }
  return {
    localDate: date,
    timeZone: zone,
    startEpochMs,
    endEpochMs,
    startIso: new Date(startEpochMs).toISOString(),
    endIso: new Date(endEpochMs).toISOString(),
    utcOffsetMinutes: offsetMinutesAt(startEpochMs, zone),
  };
}

function firstInstantOfDate(localDate: string, timeZone: string): number {
  const match = DATE_PATTERN.exec(localDate)!;
  const approximate = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  let low = approximate - 48 * 60 * 60 * 1000;
  let high = approximate + 48 * 60 * 60 * 1000;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (localDateAtUnchecked(middle, timeZone) < localDate) low = middle + 1;
    else high = middle;
  }
  if (localDateAtUnchecked(low, timeZone) !== localDate) {
    throw new RangeError(`local date does not exist in ${timeZone}`);
  }
  return low;
}

function addCalendarDays(localDate: string, days: number): string {
  const match = DATE_PATTERN.exec(localDate)!;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return `${date.getUTCFullYear().toString().padStart(4, '0')}-${(date.getUTCMonth() + 1).toString().padStart(2, '0')}-${date.getUTCDate().toString().padStart(2, '0')}`;
}

function offsetMinutesAt(epochMs: number, timeZone: string): number {
  const parts = zonedParts(epochMs, timeZone);
  const representedAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return Math.round((representedAsUtc - Math.floor(epochMs / 1000) * 1000) / 60_000);
}

function localDateAtUnchecked(epochMs: number, timeZone: string): string {
  const parts = zonedParts(epochMs, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function zonedParts(epochMs: number, timeZone: string): Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string> {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US-u-ca-iso8601-nu-latn', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, formatter);
  }
  const values: Partial<Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>> = {};
  for (const part of formatter.formatToParts(epochMs)) {
    if (part.type === 'year' || part.type === 'month' || part.type === 'day'
      || part.type === 'hour' || part.type === 'minute' || part.type === 'second') {
      values[part.type] = part.value;
    }
  }
  if (!values.year || !values.month || !values.day || values.hour === undefined
    || values.minute === undefined || values.second === undefined) {
    throw new Error(`could not resolve time-zone parts for ${timeZone}`);
  }
  return values as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>;
}

export const NOMINAL_DAY_MS = DAY_MS;
