import test from 'node:test';
import assert from 'node:assert/strict';

import { createJournalDocument } from '../src/domain/journal.ts';
import { journalFilename, renderJournalHtml } from '../src/journal/html.ts';

const options = {
  title: 'Moon & Memory <Journal>',
  cover: true,
  theme: 'paper',
  order: 'oldest',
  provenance: 'summary',
  include_private_writing: false,
};

test('journal adapters exclude private writing by default and keep useful Today details', () => {
  const document = createJournalDocument({
    records: [diaryRecord(), todayRecord()],
    options,
    createdAt: '2026-07-13T12:00:00.000Z',
  });
  assert.deepEqual(document.manifest.selected_record_ids, [diaryRecord().id, todayRecord().id]);
  assert.equal(document.sections[0].paragraphs.includes('private words <script>alert(1)</script>'), false);
  assert.equal(document.sections[0].paragraphs.includes('Private diary writing excluded.'), true);
  assert.equal(document.sections[1].facts.some((fact) => fact.label === 'Oracle' && fact.value === 'The Moon'), true);
  assert.equal(document.sections[1].paragraphs.includes('Use only two colors.'), true);
  assert.deepEqual(document.sections[0].provenance, ['Local fixture · 2026-07-12T00:00:00.000Z']);
});

test('private writing is included only when explicitly selected', () => {
  const document = createJournalDocument({
    records: [diaryRecord()],
    options: { ...options, include_private_writing: true },
    createdAt: '2026-07-13T12:00:00.000Z',
  });
  assert.equal(document.sections[0].paragraphs.includes('private words <script>alert(1)</script>'), true);
});

test('self-contained HTML escapes content, embeds print CSS and a manifest, and is stable', () => {
  const document = createJournalDocument({
    records: [diaryRecord(), todayRecord()],
    options: { ...options, include_private_writing: true },
    createdAt: '2026-07-13T12:00:00.000Z',
  });
  const html = renderJournalHtml(document);
  assert.match(html, /^<!doctype html>/u);
  assert.match(html, /<meta charset="utf-8">/u);
  assert.match(html, /@media print/u);
  assert.match(html, /<main aria-label="Journal entries">/u);
  assert.match(html, /id="sortilune-export-manifest"/u);
  assert.match(html, /private words &lt;script&gt;alert\(1\)&lt;\/script&gt;/u);
  assert.doesNotMatch(html, /<script/u);
  assert.doesNotMatch(html, /(?:src|href)="https?:/u);
  assert.equal(renderJournalHtml(document), html);
  assert.equal(journalFilename(document), 'moon-memory-journal.html');
});

function diaryRecord() {
  return record({
    id: '11111111-1111-4111-8111-111111111111',
    chamber: 'diary',
    type: 'diary-entry',
    created_at: '2026-07-12T01:00:00.000Z',
    summary: 'Diary: What stayed with you?',
    payload: {
      prompt: { question: 'What stayed with you?', word: 'silver', number: 7, direction: 'east' },
      body: 'private words <script>alert(1)</script>',
    },
  });
}

function todayRecord() {
  return record({
    id: '22222222-2222-4222-8222-222222222222',
    chamber: 'today',
    type: 'daily-record',
    created_at: '2026-07-13T01:00:00.000Z',
    summary: '2026-07-13 · local fallback · edition 1',
    payload: {
      local_date: '2026-07-13', edition: 1,
      outputs: {
        oracle: { card: { name: 'The Moon' } },
        constraint: { text: 'Use only two colors.' },
        diary: { question: 'What changed?', word: 'tide', number: 3, direction: 'north' },
        symphony: { tempo_bpm: 64 },
      },
    },
  });
}

function record(input) {
  const recordValue = {
    schema: 'sortilune.archive-record', schema_version: 1,
    id: input.id, chamber: input.chamber, type: input.type, created_at: input.created_at,
    summary: input.summary, payload: input.payload,
    provenance: [{ source: { id: 'fixture', label: 'Local fixture', kind: 'fixture' }, fetched_at: '2026-07-12T00:00:00.000Z', raw: 'fixture' }],
    relations: [], assets: [],
  };
  return {
    status: 'ok', legacy: false, filename: `${input.id}.json`, path: `archive/${input.chamber}/${input.id}.json`,
    id: input.id, chamber: input.chamber, type: input.type, created_at: input.created_at, at: input.created_at,
    summary: input.summary, payload: input.payload, provenance: recordValue.provenance,
    relations: [], assets: [], data: input.payload, record: recordValue,
  };
}
