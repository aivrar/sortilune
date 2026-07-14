import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeLegacyDiary, normalizeLegacyJson, parseFrontmatter } from '../src/archive/legacy.js';
import { validateArchiveRecord } from '../src/schemas/validate.ts';

test('legacy Diary frontmatter accepts LF and CRLF without losing nested provenance', () => {
  const lf = '---\ndate: 2024-01-01\nquestion: "Fixture?"\nprovenance:\n  source_id: fixture\n---\nBody';
  const crlf = lf.replaceAll('\n', '\r\n');
  for (const input of [lf, crlf]) {
    const parsed = parseFrontmatter(input);
    assert.equal(parsed.meta.question, 'Fixture?');
    assert.equal(parsed.meta.provenance.source_id, 'fixture');
    assert.equal(parsed.body, 'Body');
  }
});

test('legacy normalizers preserve unknown fields and reject non-object JSON', () => {
  const data = { type: 'future-record', future_field: { value: 1 } };
  const item = normalizeLegacyJson('oracle', '2024-01-01.json', 'archive/oracle/2024-01-01.json', data);
  assert.deepEqual(item.payload.future_field, { value: 1 });
  assert.equal(validateArchiveRecord(item), true, JSON.stringify(validateArchiveRecord.errors));
  assert.throws(() => normalizeLegacyJson('oracle', 'bad.json', 'archive/oracle/bad.json', []), /must be an object/);
  const diary = normalizeLegacyDiary('plain.md', 'archive/diary/plain.md', 'Plain text');
  assert.equal(diary.payload.body, 'Plain text');
  assert.equal(validateArchiveRecord(diary), true, JSON.stringify(validateArchiveRecord.errors));
});
