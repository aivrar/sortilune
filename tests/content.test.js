import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));

test('Oracle deck sizes and IDs are valid', () => {
  for (const [name, expected] of Object.entries({ tarot: 78, 'i-ching': 64, runes: 24, cosmic: 36 })) {
    const deck = read(`../src/chambers/oracle/decks/${name}.json`);
    assert.equal(deck.length, expected, name);
    assert.equal(new Set(deck.map((card) => card.id ?? card.name)).size, expected, `${name} IDs`);
  }
});

test('Diary and Constraint libraries contain no blanks or duplicates', () => {
  const paths = [
    '../src/chambers/diary/prompts.json',
    '../src/chambers/diary/words.json',
    ...['creative', 'behavioral', 'perceptual', 'linguistic', 'whimsical']
      .map((name) => `../src/chambers/constraint/libraries/${name}.json`),
  ];
  for (const path of paths) {
    const values = read(path);
    assert.ok(values.every((value) => String(value).trim()), path);
    assert.equal(new Set(values).size, values.length, path);
  }
});
