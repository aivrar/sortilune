/**
 * ANU Quantum Random Numbers — vacuum-fluctuation entropy.
 * The public endpoint is historically unreliable; on any error this adapter
 * throws and the engine demotes to the next source.
 */

import { fetchJSON } from '../../http.js';

export const id = 'anu-quantum';
export const displayName = 'ANU Quantum Vacuum';
export const flavor = 'quantum';

export async function fetchRaw(byteCount) {
  const n = Math.max(1, Math.min(1024, byteCount | 0));
  const url = `https://qrng.anu.edu.au/API/jsonI.php?length=${n}&type=uint8`;
  const data = await fetchJSON(url);
  if (!data?.success || !Array.isArray(data.data) || data.data.length < n) {
    throw new Error('ANU Quantum: unsuccessful or short response');
  }
  const bytes = new Uint8Array(data.data.slice(0, n));
  return {
    bytes,
    extra: {
      source_url: url,
      fetched_count: n,
      type: 'uint8',
    },
  };
}

export function describe(extra) {
  return `Quantum vacuum fluctuations measured by the ANU lab; ${extra?.fetched_count ?? '?'} bytes from a live photodetector stream.`;
}
