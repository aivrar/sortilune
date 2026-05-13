/**
 * System fallback: crypto.getRandomValues().
 * Honestly labeled. Only used when every external source has failed.
 */

export const id = 'system';
export const displayName = 'Local system randomness';
export const flavor = 'system';

export async function fetchRaw(byteCount) {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return {
    bytes,
    extra: {
      generator: 'crypto.getRandomValues',
    },
  };
}

export function describe(_extra) {
  return 'Local system randomness (no external source reachable). Honest local PRNG; not a public-provenance source.';
}
