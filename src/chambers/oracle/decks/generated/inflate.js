import { phrases } from './phrases.generated.js';

const TOKEN_START = 0xE000;
const TOKEN_PATTERN = /[\uE000-\uE0FF]/gu;

/** Restore the public record shape of trusted, build-generated deck data. */
export function inflateDeck(keys, dictionaries, rows) {
  return rows.map((row) => {
    const record = {};
    for (let index = 0; index < keys.length; index += 1) {
      const dictionary = dictionaries[index];
      const encoded = row[index];
      const value = dictionary
        ? Array.isArray(encoded)
          ? encoded.map((entry) => dictionary[entry])
          : dictionary[encoded]
        : encoded;
      record[keys[index]] = expandPhrases(value);
    }
    return record;
  });
}

function expandPhrases(value) {
  if (typeof value === 'string') {
    return value.replace(TOKEN_PATTERN, (token) => phrases[token.codePointAt(0) - TOKEN_START]);
  }
  if (Array.isArray(value)) return value.map(expandPhrases);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, expandPhrases(entry)]));
  }
  return value;
}
