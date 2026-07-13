const encoder = new TextEncoder();

export function utf8(value: string): Uint8Array {
  return encoder.encode(value);
}

export function concatBytes(...values: ReadonlyArray<Uint8Array>): Uint8Array {
  const length = values.reduce((sum, value) => sum + value.byteLength, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const value of values) {
    output.set(value, offset);
    offset += value.byteLength;
  }
  return output;
}

export function toArrayBuffer(value: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy.buffer;
}

export function hexToBytesStrict(value: string, expectedBytes?: number): Uint8Array {
  if (!/^[0-9a-f]*$/iu.test(value) || value.length % 2 !== 0) {
    throw new TypeError('hexadecimal input must contain complete byte pairs');
  }
  const bytes = value.length / 2;
  if (expectedBytes !== undefined && bytes !== expectedBytes) {
    throw new RangeError(`hexadecimal input must contain exactly ${expectedBytes} bytes`);
  }
  const output = new Uint8Array(bytes);
  for (let index = 0; index < bytes; index += 1) {
    output[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return output;
}

export function bytesToHexLower(value: Uint8Array): string {
  return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function digest(name: 'SHA-256' | 'SHA-512', value: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(name, toArrayBuffer(value)));
}

async function hmacSha256(key: Uint8Array, value: Uint8Array): Promise<Uint8Array> {
  const imported = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', imported, toArrayBuffer(value)));
}

/** RFC 5869 HKDF using SHA-256. */
export async function hkdfSha256(
  inputKeyMaterial: Uint8Array,
  options: { salt?: Uint8Array; info?: Uint8Array; length: number },
): Promise<Uint8Array> {
  if (!(inputKeyMaterial instanceof Uint8Array)) throw new TypeError('HKDF input must be bytes');
  const { length } = options;
  if (!Number.isSafeInteger(length) || length < 1 || length > 255 * 32) {
    throw new RangeError('HKDF output length must be an integer from 1 through 8160 bytes');
  }
  const salt = options.salt ?? new Uint8Array(32);
  const info = options.info ?? new Uint8Array();
  if (!(salt instanceof Uint8Array) || !(info instanceof Uint8Array)) {
    throw new TypeError('HKDF salt and info must be bytes');
  }
  if (info.byteLength > 65_535) throw new RangeError('HKDF info exceeds 65535 bytes');

  const pseudorandomKey = await hmacSha256(salt, inputKeyMaterial);
  const output = new Uint8Array(length);
  let previous: Uint8Array = new Uint8Array();
  let offset = 0;
  for (let counter = 1; offset < length; counter += 1) {
    previous = await hmacSha256(
      pseudorandomKey,
      concatBytes(previous, info, Uint8Array.of(counter)),
    );
    const take = Math.min(previous.byteLength, length - offset);
    output.set(previous.subarray(0, take), offset);
    offset += take;
  }
  return output;
}
