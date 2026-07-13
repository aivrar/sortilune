import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  assertCompactTokenCapacity,
  assertNoCompactTokens,
  COMPACT_TOKEN_LIMIT,
  COMPACT_TOKEN_START,
} from '../scripts/lib/compact-content.mjs';
import { inflateDeck } from '../src/chambers/oracle/decks/generated/inflate.js';
import { phrases } from '../src/chambers/oracle/decks/generated/phrases.generated.js';

const deckNames = ['tarot', 'i-ching', 'runes', 'cosmic'];

for (const deckName of deckNames) {
  test(`generated ${deckName} deck is byte-for-byte data equivalent to its source JSON`, async () => {
    const sourceUrl = new URL(`../src/chambers/oracle/decks/${deckName}.json`, import.meta.url);
    const generatedUrl = new URL(`../src/chambers/oracle/decks/generated/${deckName}.generated.js`, import.meta.url);
    const expected = JSON.parse(await readFile(sourceUrl, 'utf8'));
    const generated = (await import(generatedUrl.href)).default;
    assert.deepEqual(generated, expected);
  });
}

test('compact content rejects the decoder\'s complete reserved token range', () => {
  assert.throws(
    () => assertNoCompactTokens([String.fromCodePoint(COMPACT_TOKEN_START)]),
    /reserved compact-content token/,
  );
  assert.throws(
    () => assertNoCompactTokens([String.fromCodePoint(COMPACT_TOKEN_LIMIT - 1)]),
    /reserved compact-content token/,
  );
  assert.doesNotThrow(() => assertNoCompactTokens([String.fromCodePoint(COMPACT_TOKEN_LIMIT)]));
});

test('compact content bounds generated tokens to decoder capacity', () => {
  assert.doesNotThrow(() => assertCompactTokenCapacity(COMPACT_TOKEN_LIMIT - COMPACT_TOKEN_START));
  assert.throws(
    () => assertCompactTokenCapacity((COMPACT_TOKEN_LIMIT - COMPACT_TOKEN_START) + 1),
    /token count must be an integer/,
  );
});

test('deck inflation restores phrase tokens in nested future record fields', () => {
  const token = String.fromCodePoint(COMPACT_TOKEN_START);
  const [record] = inflateDeck(['nested'], {}, [[{ copy: `before${token}after`, list: [token] }]]);
  assert.deepEqual(record, {
    nested: { copy: `before${phrases[0]}after`, list: [phrases[0]] },
  });
});
