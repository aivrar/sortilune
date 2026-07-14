import { validateArchiveRecord } from '../schemas/validate.js';
import { isRfc3339Timestamp } from '../domain/identifiers.js';

/** @returns {import('../domain/archive-record.js').ArchiveRecord} */
export function normalizeLegacyJson(chamber, filename, path, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('legacy JSON record must be an object');
  if (data.schema === 'sortilune.archive-record') {
    if (!validateArchiveRecord(data)) {
      const detail = validateArchiveRecord.errors?.[0];
      throw new TypeError(`versioned archive record is invalid at ${detail?.instancePath || '/'}: ${detail?.message || 'schema validation failed'}`);
    }
    return data;
  }
  const createdAt = normalizeLegacyTimestamp(data.drawn_at || data.sealed_at || data.started_at || extractDate(filename));
  const type = safeIdentifier(data.type, chamber);
  const record = {
    schema: 'sortilune.archive-record',
    schema_version: 1,
    id: legacyStableId(path),
    chamber,
    type,
    created_at: createdAt,
    summary: normalizedSummary(data.human_summary, `${type} entry`),
    payload: data,
    provenance: legacyProvenance(data, createdAt),
    relations: [],
    assets: [],
  };
  assertNormalizedRecord(record);
  return record;
}

/** @returns {import('../domain/archive-record.js').ArchiveRecord} */
export function normalizeLegacyDiary(filename, path, text) {
  if (typeof text !== 'string') throw new TypeError('legacy Diary record must be text');
  const { meta, body } = parseFrontmatter(text);
  const createdAt = normalizeLegacyTimestamp(meta.drawn_at || meta.date || extractDate(filename));
  const payload = { ...meta, body, type: 'diary-entry' };
  const record = {
    schema: 'sortilune.archive-record',
    schema_version: 1,
    id: legacyStableId(path),
    chamber: 'diary',
    type: 'diary-entry',
    created_at: createdAt,
    summary: normalizedSummary(null, meta.question
      ? `Diary: "${truncate(meta.question, 60)}"`
      : `Diary entry for ${meta.date || filename.replace('.md', '')}`),
    payload,
    provenance: legacyProvenance(meta, createdAt),
    relations: [],
    assets: [],
  };
  assertNormalizedRecord(record);
  return record;
}

export function parseFrontmatter(text) {
  const normalized = text.replaceAll('\r\n', '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  let section = null;
  for (const line of match[1].split('\n')) {
    const nested = line.match(/^\s{2}(\w+):\s*(.*)$/);
    if (nested && section) {
      meta[section][nested[1]] = parseFrontmatterValue(nested[2]);
      continue;
    }
    const field = line.match(/^(\w+):\s*(.*)$/);
    if (!field) continue;
    if (!field[2].trim()) {
      section = field[1];
      meta[section] = {};
      continue;
    }
    section = null;
    meta[field[1]] = parseFrontmatterValue(field[2]);
  }
  return { meta, body: match[2].trim() };
}

function parseFrontmatterValue(raw) {
  let value = raw.trim();
  if (value.startsWith('"') && value.endsWith('"')) {
    try { value = JSON.parse(value); } catch { /* preserve malformed legacy scalar text */ }
  }
  return value;
}

function truncate(value, length) {
  const text = String(value);
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}

function extractDate(filename) {
  const timestamp = String(filename).match(/^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d+Z)/);
  if (timestamp) return timestamp[1].replace(/-(\d{2})-(\d{2})-(\d+)Z/, ':$1:$2.$3Z');
  const date = String(filename).match(/^(\d{4}-\d{2}-\d{2})/);
  return date ? `${date[1]}T00:00:00Z` : '';
}

function normalizeLegacyTimestamp(value) {
  if (typeof value !== 'string' || !value) return '1970-01-01T00:00:00Z';
  const candidate = /^\d{4}-\d{2}-\d{2}$/u.test(value) ? `${value}T00:00:00Z` : value;
  return isRfc3339Timestamp(candidate) ? candidate : '1970-01-01T00:00:00Z';
}

function legacyProvenance(data, createdAt) {
  const candidates = [data.provenance, data.cards?.[0]?.provenance, data.prompt?.provenance].filter(Boolean);
  return candidates.flatMap((candidate) => Array.isArray(candidate) ? candidate : [candidate])
    .filter((candidate) => candidate && typeof candidate === 'object' && !Array.isArray(candidate))
    .map((candidate) => {
      if (candidate.source && typeof candidate.source === 'object') return candidate;
      const sourceId = safeIdentifier(candidate.source_id, 'imported');
      const fetchedAt = normalizeLegacyTimestamp(candidate.fetched_at || createdAt);
      return {
        source: {
          id: sourceId,
          label: normalizedSummary(candidate.source_name, sourceId).slice(0, 200),
          kind: sourceKind(sourceId),
        },
        fetched_at: fetchedAt,
        raw: typeof candidate.raw === 'string' ? candidate.raw : JSON.stringify(candidate.raw ?? ''),
        signature: typeof candidate.signature === 'string' ? candidate.signature : null,
        details: {
          description: typeof candidate.description === 'string' ? candidate.description : '',
          extra: candidate.extra ?? null,
        },
      };
    });
}

function safeIdentifier(value, fallback) {
  return typeof value === 'string' && /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(value) && value.length <= 96
    ? value
    : fallback;
}

function normalizedSummary(value, fallback) {
  const text = typeof value === 'string' && value.trim() ? value.trim() : String(fallback);
  return text.slice(0, 2_000) || 'Legacy archive entry';
}

function sourceKind(sourceId) {
  if (sourceId === 'nist-beacon') return 'public-randomness';
  if (sourceId.includes('quantum')) return 'quantum';
  if (sourceId.includes('random-org')) return 'atmospheric';
  if (sourceId.includes('seismic')) return 'seismic';
  if (sourceId.includes('meteo') || sourceId.includes('weather')) return 'weather';
  if (sourceId === 'system') return 'system';
  if (sourceId.includes('fixture')) return 'fixture';
  return 'imported';
}

function assertNormalizedRecord(record) {
  if (!validateArchiveRecord(record)) {
    const detail = validateArchiveRecord.errors?.[0];
    throw new TypeError(`legacy record could not normalize at ${detail?.instancePath || '/'}: ${detail?.message || 'schema validation failed'}`);
  }
}

/** Stable, deterministic UUID-shaped identity for immutable legacy paths. */
function legacyStableId(path) {
  const text = String(path);
  const words = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    for (let word = 0; word < words.length; word++) {
      words[word] = Math.imul(words[word] ^ (code + word * 131), 0x01000193) >>> 0;
    }
  }
  const hex = words.map((word) => word.toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
