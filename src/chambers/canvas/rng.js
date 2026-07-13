/** Deterministic RNG seeded by a Uint8Array of entropy bytes. */
export function makeRng(bytes) {
  let i = 0;
  const get = () => bytes[i++ % bytes.length];
  return {
    next() {
      const a = get(), b = get(), c = get(), d = get();
      const v = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
      return v / 4294967296;
    },
    int(lo, hi) { return Math.floor(this.next() * (hi - lo + 1)) + lo; },
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; },
    range(lo, hi) { return lo + this.next() * (hi - lo); },
    angle() { return this.next() * Math.PI * 2; },
  };
}

/** Compute a deterministic accent color from bytes. */
export function deriveAccent(bytes, palette) {
  const palettes = Array.isArray(palette) && palette.length > 0 ? palette : [
    '#d4a574', '#7fb3d5', '#e08552', '#5fb3a5', '#c98a4a', '#9d8fc0', '#8db58a', '#c97171',
  ];
  return palettes[bytes[0] % palettes.length];
}
