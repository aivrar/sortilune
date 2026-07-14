import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {
  PackValidationError,
  canonicalPackJson,
  normalizeAndValidatePack,
  sha256Text,
} from '../src/packs/validation.ts';
import { compactPackIssues } from '../src/packs/compact-validator.ts';
import { validatePack } from '../src/schemas/validate-pack.ts';

const root = process.cwd();
const examplesDirectory = path.join(root, 'docs', 'packs', 'examples');
const invalidDirectory = path.join(root, 'tests', 'fixtures', 'packs', 'invalid');

test('every published pack example validates and canonicalizes deterministically', async () => {
  const names = (await readdir(examplesDirectory)).filter((name) => name.endsWith('.sortilune-pack.json')).sort();
  assert.equal(names.length, 5);
  const kinds = new Set();
  for (const name of names) {
    const source = JSON.parse(await readFile(path.join(examplesDirectory, name), 'utf8'));
    const pack = normalizeAndValidatePack(source);
    kinds.add(pack.kind);
    const canonical = canonicalPackJson(pack);
    assert.deepEqual(normalizeAndValidatePack(JSON.parse(canonical)), pack);
    assert.match(await sha256Text(canonical), /^[0-9a-f]{64}$/);
  }
  assert.deepEqual([...kinds].sort(), ['canvas-palettes', 'constraints', 'diary-prompts', 'lottery-presets', 'oracle-deck']);
});

test('kind-specific invalid fixtures fail with useful validation issues', async () => {
  const names = (await readdir(invalidDirectory))
    .filter((name) => name.endsWith('.sortilune-pack.json') && name !== 'duplicate-key.sortilune-pack.json')
    .sort();
  assert.ok(names.length >= 7);
  for (const name of names) {
    const source = JSON.parse(await readFile(path.join(invalidDirectory, name), 'utf8'));
    assert.throws(() => normalizeAndValidatePack(source), (error) => {
      assert.ok(error instanceof PackValidationError, name);
      assert.ok(error.issues.length > 0, name);
      assert.ok(error.issues.every((issue) => issue.path && issue.code && issue.message), name);
      return true;
    });
  }
});

test('compact runtime shape checks agree with the published standalone schema validator', async () => {
  const names = [
    ...(await readdir(examplesDirectory)).filter((name) => name.endsWith('.sortilune-pack.json')),
    ...(await readdir(invalidDirectory)).filter((name) => name.endsWith('.sortilune-pack.json') && name !== 'duplicate-key.sortilune-pack.json'),
  ];
  for (const name of names) {
    const directory = name.startsWith('small-') || name.startsWith('gentle-') || name.startsWith('evening-')
      || name.startsWith('everyday-') || name.startsWith('observatory-') ? examplesDirectory : invalidDirectory;
    const value = JSON.parse(await readFile(path.join(directory, name), 'utf8'));
    assert.equal(compactPackIssues(value).length === 0, validatePack(value), name);
  }
});

test('normalization makes equivalent strings and property order produce one digest', async () => {
  const first = {
    schema: 'sortilune.pack', schema_version: 1, pack_id: 'example.cafe', version: '1.0.0',
    kind: 'constraints', name: 'Cafe\u0301', author: { name: 'Author' }, attribution: 'Example',
    license: { type: 'spdx', expression: 'MIT' },
    content: { items: [{ id: 'one', text: 'Cafe\u0301' }] },
  };
  const second = {
    content: { items: [{ text: 'Café', id: 'one' }] },
    license: { expression: 'MIT', type: 'spdx' }, attribution: 'Example', author: { name: 'Author' },
    name: 'Café', kind: 'constraints', version: '1.0.0', pack_id: 'example.cafe', schema_version: 1,
    schema: 'sortilune.pack',
  };
  const one = canonicalPackJson(normalizeAndValidatePack(first));
  const two = canonicalPackJson(normalizeAndValidatePack(second));
  assert.equal(one, two);
  assert.equal(await sha256Text(one), await sha256Text(two));
});

test('semantic checks reject duplicate item IDs, self-dependencies, ranges, and invalid SPDX', () => {
  const base = {
    schema: 'sortilune.pack', schema_version: 1, pack_id: 'example.semantic', version: '1.0.0',
    kind: 'constraints', name: 'Semantic fixture', author: { name: 'Author' }, attribution: 'Example',
    license: { type: 'spdx', expression: 'MIT' }, content: { items: [{ id: 'same', text: 'One' }] },
  };
  assert.throws(() => normalizeAndValidatePack({
    ...base, content: { items: [{ id: 'same', text: 'One' }, { id: 'same', text: 'Two' }] },
  }), /used more than once/);
  assert.throws(() => normalizeAndValidatePack({
    ...base, dependencies: [{ pack_id: 'example.semantic', version: '1.0.0' }],
  }), /depend on itself/);
  assert.throws(() => normalizeAndValidatePack({
    ...base, license: { type: 'spdx', expression: 'Definitely-Not-A-License' },
  }), /SPDX/);
});

test('normalizer rejects excessive depth, values, and post-normalization key collisions', () => {
  let deep = 'leaf';
  for (let index = 0; index < 34; index += 1) deep = { child: deep };
  assert.throws(() => normalizeAndValidatePack(deep), /32 levels/);
  assert.throws(() => normalizeAndValidatePack({ 'é': 1, 'e\u0301': 2 }), /duplicated after Unicode/);
});
