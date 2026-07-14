import { convert, neededBytes } from '../../lib/entropy/convert.js';

export function spreadSelectionByteCount(deckLength) {
  validateDeckAndCount(deckLength, 1);
  return neededBytes({
    kind: 'permutation',
    choices: Array.from({ length: deckLength }, (_, index) => index),
  });
}

export function selectSpreadIndices(bytes, deckLength, count) {
  validateDeckAndCount(deckLength, count);
  if (!(bytes instanceof Uint8Array)) throw new TypeError('selection bytes must be a Uint8Array');
  const choices = Array.from({ length: deckLength }, (_, index) => index);
  const required = neededBytes({ kind: 'permutation', choices });
  if (bytes.length < required) throw new RangeError(`selection requires at least ${required} bytes`);
  return convert(bytes.subarray(0, required), { kind: 'permutation', choices }).value.slice(0, count);
}

function validateDeckAndCount(deckLength, count) {
  if (!Number.isSafeInteger(deckLength) || deckLength < 1 || deckLength > 10_000) {
    throw new RangeError('deck length must be an integer from 1 through 10000');
  }
  if (!Number.isSafeInteger(count) || count < 1 || count > deckLength) {
    throw new RangeError('spread count must be an integer from 1 through the deck length');
  }
}
