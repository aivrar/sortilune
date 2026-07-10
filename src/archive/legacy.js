export function normalizeLegacyJson(chamber, filename, path, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new TypeError('legacy JSON record must be an object');
  return {
    chamber,
    filename,
    path,
    summary: typeof data.human_summary === 'string' && data.human_summary.trim()
      ? data.human_summary
      : `${data.type || chamber} entry`,
    type: typeof data.type === 'string' && data.type ? data.type : chamber,
    at: data.drawn_at || data.sealed_at || data.started_at || extractDate(filename),
    data,
  };
}

export function normalizeLegacyDiary(filename, path, text) {
  if (typeof text !== 'string') throw new TypeError('legacy Diary record must be text');
  const { meta, body } = parseFrontmatter(text);
  return {
    chamber: 'diary',
    filename,
    path,
    summary: meta.question
      ? `Diary: "${truncate(meta.question, 60)}"`
      : `Diary entry for ${meta.date || filename.replace('.md', '')}`,
    type: 'diary-entry',
    at: meta.drawn_at || meta.date || extractDate(filename),
    data: { ...meta, body, type: 'diary-entry' },
  };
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
