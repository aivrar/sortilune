import type { NormalizedArchiveItem } from '../archive/repository.js';
import type { Project } from './projects.js';

export type JournalTheme = 'paper' | 'midnight';
export type JournalOrder = 'oldest' | 'newest';
export type JournalProvenance = 'none' | 'summary' | 'full';

export interface JournalOptions {
  title: string;
  cover: boolean;
  theme: JournalTheme;
  order: JournalOrder;
  provenance: JournalProvenance;
  include_private_writing: boolean;
}

export interface JournalFact {
  label: string;
  value: string;
}

export interface JournalSection {
  id: string;
  kicker: string;
  title: string;
  date: string | null;
  paragraphs: string[];
  facts: JournalFact[];
  provenance: string[];
}

export interface JournalManifest {
  schema: 'sortilune.journal-export-manifest';
  schema_version: 1;
  created_at: string;
  renderer: 'sortilune.journal-html/v1';
  selected_record_ids: string[];
  project_id: string | null;
  options: JournalOptions;
}

export interface JournalDocument {
  schema: 'sortilune.journal-document';
  schema_version: 1;
  title: string;
  subtitle: string;
  options: JournalOptions;
  sections: JournalSection[];
  manifest: JournalManifest;
}

export function createJournalDocument(input: {
  records: readonly NormalizedArchiveItem[];
  options: JournalOptions;
  project?: Project | null;
  createdAt?: string;
}): JournalDocument {
  const options = normalizeJournalOptions(input.options);
  const ordered = [...input.records].sort((left, right) => (
    options.order === 'oldest'
      ? left.created_at.localeCompare(right.created_at)
      : right.created_at.localeCompare(left.created_at)
  ));
  const sections = [
    ...(input.project ? [projectSection(input.project, options.include_private_writing)] : []),
    ...ordered.map((record) => archiveSection(record, options)),
  ];
  const createdAt = normalizeTimestamp(input.createdAt ?? new Date().toISOString());
  return {
    schema: 'sortilune.journal-document',
    schema_version: 1,
    title: options.title,
    subtitle: subtitleFor(ordered.length, input.project ?? null),
    options,
    sections,
    manifest: {
      schema: 'sortilune.journal-export-manifest',
      schema_version: 1,
      created_at: createdAt,
      renderer: 'sortilune.journal-html/v1',
      selected_record_ids: ordered.map((record) => record.id),
      project_id: input.project?.id ?? null,
      options,
    },
  };
}

export function normalizeJournalOptions(options: JournalOptions): JournalOptions {
  const title = String(options.title ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!title || title.length > 160) throw new TypeError('Journal title must contain 1 to 160 characters.');
  if (!['paper', 'midnight'].includes(options.theme)) throw new TypeError('Journal theme is invalid.');
  if (!['oldest', 'newest'].includes(options.order)) throw new TypeError('Journal order is invalid.');
  if (!['none', 'summary', 'full'].includes(options.provenance)) throw new TypeError('Journal provenance option is invalid.');
  return {
    title,
    cover: Boolean(options.cover),
    theme: options.theme,
    order: options.order,
    provenance: options.provenance,
    include_private_writing: Boolean(options.include_private_writing),
  };
}

function archiveSection(item: NormalizedArchiveItem, options: JournalOptions): JournalSection {
  const payload = objectValue(item.payload);
  const paragraphs = [item.summary];
  const facts: JournalFact[] = [
    { label: 'Chamber', value: titleCase(item.chamber) },
    { label: 'Record type', value: item.type },
  ];
  if (item.chamber === 'today' && item.type === 'daily-record') addToday(payload, paragraphs, facts);
  else if (item.chamber === 'diary' || item.type === 'diary-entry') addDiary(payload, paragraphs, facts, options.include_private_writing);
  else if (item.type === 'practice-completion' || item.type === 'practice-skip') addPractice(payload, paragraphs, facts, options.include_private_writing);
  else if (item.type === 'symphony-session') addSymphony(payload, paragraphs, facts);
  else addGeneric(payload, facts, options.include_private_writing);
  return {
    id: item.id,
    kicker: `${titleCase(item.chamber)} · ${item.type}`,
    title: sectionTitle(item, payload),
    date: item.created_at,
    paragraphs: uniqueText(paragraphs),
    facts: uniqueFacts(facts).slice(0, 18),
    provenance: provenanceLines(item, options.provenance),
  };
}

function projectSection(project: Project, includePrivate: boolean): JournalSection {
  const paragraphs = [`${project.template.name} · ${project.status}`];
  if (includePrivate && project.notes.trim()) paragraphs.push(project.notes.trim());
  else if (project.notes.trim()) paragraphs.push('Project notes excluded by the private-writing option.');
  return {
    id: project.id,
    kicker: 'Project workspace',
    title: project.name,
    date: project.created_at,
    paragraphs,
    facts: project.steps.map((step, index) => ({
      label: `Step ${index + 1} · ${step.title}`,
      value: step.record_reference?.summary ?? titleCase(step.status),
    })),
    provenance: [],
  };
}

function addToday(payload: Record<string, unknown>, paragraphs: string[], facts: JournalFact[]): void {
  const outputs = objectValue(payload.outputs);
  const oracle = objectValue(outputs.oracle);
  const card = objectValue(oracle.card);
  const constraint = objectValue(outputs.constraint);
  const diary = objectValue(outputs.diary);
  const symphony = objectValue(outputs.symphony);
  if (stringValue(constraint.text)) paragraphs.push(stringValue(constraint.text));
  pushFact(facts, 'Oracle', stringValue(card.name));
  pushFact(facts, 'Diary prompt', stringValue(diary.question));
  pushFact(facts, 'Word', stringValue(diary.word));
  pushFact(facts, 'Number', primitiveString(diary.number));
  pushFact(facts, 'Direction', stringValue(diary.direction));
  pushFact(facts, 'Symphony', primitiveString(symphony.tempo_bpm) ? `${primitiveString(symphony.tempo_bpm)} BPM` : '');
  pushFact(facts, 'Edition', primitiveString(payload.edition));
}

function addDiary(payload: Record<string, unknown>, paragraphs: string[], facts: JournalFact[], includePrivate: boolean): void {
  const prompt = objectValue(payload.prompt);
  pushFact(facts, 'Prompt', stringValue(prompt.question) || stringValue(payload.question));
  pushFact(facts, 'Word', stringValue(prompt.word) || stringValue(payload.word));
  pushFact(facts, 'Number', primitiveString(prompt.number ?? payload.number));
  pushFact(facts, 'Direction', stringValue(prompt.direction) || stringValue(payload.direction));
  const body = stringValue(payload.body) || stringValue(payload.markdown);
  if (body && includePrivate) paragraphs.push(body);
  else if (body) paragraphs.push('Private diary writing excluded.');
}

function addPractice(payload: Record<string, unknown>, paragraphs: string[], facts: JournalFact[], includePrivate: boolean): void {
  pushFact(facts, 'Practice', stringValue(payload.plan_name));
  pushFact(facts, 'Activity', stringValue(payload.activity));
  pushFact(facts, 'Outcome', stringValue(payload.outcome));
  const reflection = stringValue(payload.reflection);
  if (reflection && includePrivate) paragraphs.push(reflection);
  else if (reflection) paragraphs.push('Private reflection excluded.');
}

function addSymphony(payload: Record<string, unknown>, paragraphs: string[], facts: JournalFact[]): void {
  const score = objectValue(payload.score);
  const events = Array.isArray(score.events) ? score.events : Array.isArray(payload.events) ? payload.events : [];
  pushFact(facts, 'Score', score.exact === true ? 'Exact SymphonyScore v1' : 'Approximate legacy session');
  pushFact(facts, 'Events', String(events.length));
  pushFact(facts, 'Duration', typeof score.duration_ms === 'number' ? formatDuration(score.duration_ms) : '');
  if (score.exact === false) paragraphs.push('This older session contains approximate text markers, not an exact replay score.');
}

function addGeneric(payload: Record<string, unknown>, facts: JournalFact[], includePrivate: boolean): void {
  const privateKeys = new Set(['body', 'markdown', 'reflection', 'notes']);
  const excludedKeys = new Set(['raw', 'signature', 'signatureValue', 'certificate_pem', 'root_value']);
  for (const [key, value] of Object.entries(payload)) {
    if (excludedKeys.has(key) || (!includePrivate && privateKeys.has(key))) continue;
    const text = printableValue(value);
    if (text) facts.push({ label: titleCase(key), value: text });
    if (facts.length >= 18) break;
  }
}

function provenanceLines(item: NormalizedArchiveItem, option: JournalProvenance): string[] {
  if (option === 'none') return [];
  return item.provenance.map((entry) => {
    const base = `${entry.source.label} · ${entry.fetched_at}`;
    if (option === 'summary') return base;
    const raw = entry.raw.length > 2_000 ? `${entry.raw.slice(0, 2_000)}…` : entry.raw;
    return `${base}\nSource ID: ${entry.source.id}${entry.source.url ? `\nSource URL: ${entry.source.url}` : ''}\nRaw: ${raw}`;
  });
}

function sectionTitle(item: NormalizedArchiveItem, payload: Record<string, unknown>): string {
  if (item.type === 'daily-record') return `${stringValue(payload.local_date) || item.created_at.slice(0, 10)} constellation`;
  if (item.type === 'diary-entry') return stringValue(objectValue(payload.prompt).question) || item.summary;
  return item.summary;
}

function subtitleFor(count: number, project: Project | null): string {
  const records = `${count} selected record${count === 1 ? '' : 's'}`;
  return project ? `${project.name} · ${records}` : records;
}

function normalizeTimestamp(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new TypeError('Journal creation time is invalid.');
  return new Date(time).toISOString();
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stringValue(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
function primitiveString(value: unknown): string { return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : ''; }
function printableValue(value: unknown): string {
  if (typeof value === 'string') return value.length <= 500 ? value : `${value.slice(0, 500)}…`;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value) && value.length <= 12 && value.every((item) => ['string', 'number', 'boolean'].includes(typeof item))) return value.join(', ');
  return '';
}
function pushFact(facts: JournalFact[], label: string, value: string): void { if (value) facts.push({ label, value }); }
function uniqueText(values: string[]): string[] { return [...new Set(values.map((value) => value.trim()).filter(Boolean))]; }
function uniqueFacts(values: JournalFact[]): JournalFact[] {
  const seen = new Set<string>();
  return values.filter((fact) => {
    const key = `${fact.label}\0${fact.value}`;
    if (!fact.value.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function titleCase(value: string): string { return value.replaceAll(/[-_]/gu, ' ').replace(/\b\w/gu, (letter) => letter.toUpperCase()); }
function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1_000));
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
