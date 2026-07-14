/**
 * ANU Quantum Random Numbers — vacuum-fluctuation entropy.
 * The public endpoint is historically unreliable; on any error this adapter
 * throws and the engine demotes to the next source.
 */

import { fetchJSON } from '../../http.js';

export const id = 'anu-quantum';
export const displayName = 'ANU Quantum Vacuum';
export const flavor = 'quantum';

export async function fetchRaw(byteCount, { signal } = {}) {
  const total = Math.max(1, byteCount | 0);
  const bytes = new Uint8Array(total);
  let offset = 0;
  let requestCount = 0;
  while (offset < total) {
    const n = Math.min(1024, total - offset);
    const url = `https://qrng.anu.edu.au/API/jsonI.php?length=${n}&type=uint8`;
    const data = await fetchJSON(url, { signal });
    if (!data?.success || !Array.isArray(data.data) || data.data.length < n) {
      throw new Error('ANU Quantum: unsuccessful or short response');
    }
    const chunk = data.data.slice(0, n);
    if (!chunk.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)) {
      throw new Error('ANU Quantum: response contained a non-byte value');
    }
    bytes.set(chunk, offset);
    offset += n;
    requestCount += 1;
  }
  return {
    bytes,
    extra: {
      source_url: 'https://qrng.anu.edu.au/API/jsonI.php',
      fetched_count: total,
      request_count: requestCount,
      type: 'uint8',
    },
  };
}

export function describe(extra) {
  return `Quantum vacuum fluctuations measured by the ANU lab; ${extra?.fetched_count ?? '?'} bytes from a live photodetector stream.`;
}
