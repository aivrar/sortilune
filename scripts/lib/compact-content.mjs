export const COMPACT_TOKEN_START = 0xE000;
export const COMPACT_TOKEN_LIMIT = 0xE100;

export function assertCompactTokenCapacity(tokenCount) {
  const capacity = COMPACT_TOKEN_LIMIT - COMPACT_TOKEN_START;
  if (!Number.isSafeInteger(tokenCount) || tokenCount < 0 || tokenCount > capacity) {
    throw new RangeError(`compact-content token count must be an integer from 0 through ${capacity}`);
  }
}

/**
 * The decoder recognizes the complete 256-code-point private-use token range.
 * Reject that entire range in source content so an unassigned source character
 * can never be mistaken for a generated phrase token.
 */
export function assertNoCompactTokens(sourceStrings) {
  for (const value of sourceStrings) {
    for (const character of value) {
      const codePoint = character.codePointAt(0);
      if (codePoint >= COMPACT_TOKEN_START && codePoint < COMPACT_TOKEN_LIMIT) {
        throw new TypeError('built-in content contains a reserved compact-content token');
      }
    }
  }
}
