/**
 * On-device source: crypto.getRandomValues().
 * Honestly labeled. Only used when every external source has failed.
 */

export const id = 'system';
export const displayName = 'On-device randomness';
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
  return 'On-device cryptographic randomness from WebView2 (crypto.getRandomValues). No network request; not a public-provenance source.';
}
