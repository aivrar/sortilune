import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  validateArchiveAnnotationStore,
  validateArchiveRecord,
  validateAssetReference,
  validateProvenance,
  validateRelation,
  validateSettingsV2,
} from '../src/schemas/validate.ts';

async function fixture(kind, name) {
  return JSON.parse(await readFile(new URL(`./fixtures/schemas/${kind}/${name}.json`, import.meta.url), 'utf8'));
}

test('standalone validators accept committed valid fixtures', async () => {
  const record = await fixture('valid', 'archive-record');
  const settings = await fixture('valid', 'settings-v2');
  assert.equal(validateArchiveRecord(record), true, JSON.stringify(validateArchiveRecord.errors));
  assert.equal(validateProvenance(record.provenance[0]), true, JSON.stringify(validateProvenance.errors));
  assert.equal(validateRelation(record.relations[0]), true, JSON.stringify(validateRelation.errors));
  assert.equal(validateAssetReference(record.assets[0]), true, JSON.stringify(validateAssetReference.errors));
  assert.equal(validateSettingsV2(settings), true, JSON.stringify(validateSettingsV2.errors));
  assert.equal(validateArchiveAnnotationStore({
    schema: 'sortilune.archive-annotations',
    schema_version: 1,
    updated_at: '2026-07-13T00:00:00.000Z',
    records: {},
    collections: {},
  }), true, JSON.stringify(validateArchiveAnnotationStore.errors));
});

test('standalone validators reject malformed and unknown fields', async () => {
  assert.equal(validateArchiveRecord(await fixture('invalid', 'archive-record')), false);
  assert.ok(validateArchiveRecord.errors?.some((error) => error.keyword === 'additionalProperties'));
  assert.equal(validateSettingsV2(await fixture('invalid', 'settings-v2')), false);
  assert.ok((validateSettingsV2.errors?.length ?? 0) >= 1);
});

test('standalone runtime formats reject impossible timestamps and relative URIs', async () => {
  const record = await fixture('valid', 'archive-record');
  record.created_at = '2026-13-40T25:61:61Z';
  assert.equal(validateArchiveRecord(record), false);

  const provenance = (await fixture('valid', 'archive-record')).provenance[0];
  provenance.source.url = '/relative/not-an-absolute-uri';
  assert.equal(validateProvenance(provenance), false);
});

test('generated validators contain no dynamic code evaluation', async () => {
  const source = await readFile(new URL('../src/schemas/generated/validators.generated.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(?:eval|Function)\s*\(/);
  assert.doesNotMatch(source, /from ["']ajv["']/);
  assert.doesNotMatch(source, /ajv-formats/);
  assert.doesNotMatch(source, /^const schema\d+ = \{.*"\$schema"/m);
});
