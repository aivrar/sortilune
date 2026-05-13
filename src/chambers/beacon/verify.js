/**
 * Beacon entry verification.
 * Given a sealed entry's JSON, re-fetch the referenced NIST pulse and
 * recompute the entry hash. Returns { ok, details }.
 */

import { fetchJSON } from '../../lib/http.js';
import { sha256Hex } from '../../lib/hash.js';

const PULSE_BY_INDEX = (chainIndex, pulseIndex) =>
  `https://beacon.nist.gov/beacon/2.0/chain/${chainIndex}/pulse/${pulseIndex}`;

/** Verify a sealed entry. */
export async function verifyEntry(sealed) {
  const expected = sealed.entry_hash;
  if (!expected) return { ok: false, reason: 'entry has no entry_hash field' };
  const chain = sealed.pulse?.chainIndex;
  const idx = sealed.pulse?.pulseIndex;
  const outputValue = sealed.pulse?.outputValue;
  if (chain == null || idx == null || !outputValue) {
    return { ok: false, reason: 'entry is missing pulse reference' };
  }

  // Re-fetch the pulse from NIST
  let fetched;
  try {
    fetched = await fetchJSON(PULSE_BY_INDEX(chain, idx));
  } catch (e) {
    return { ok: false, reason: `could not fetch pulse from NIST: ${e.message || e}` };
  }
  const fetchedOutput = fetched?.pulse?.outputValue;
  if (!fetchedOutput) return { ok: false, reason: 'NIST returned no pulse outputValue' };
  if (fetchedOutput.toLowerCase() !== outputValue.toLowerCase()) {
    return { ok: false, reason: 'sealed pulse outputValue does not match NIST' };
  }

  // Recompute the entry hash
  const recomputed = await computeEntryHash(sealed.entry_text, sealed.file_hashes || [], outputValue);
  if (recomputed.toLowerCase() !== expected.toLowerCase()) {
    return { ok: false, reason: 'entry_hash mismatch: text or attached file hashes have changed' };
  }
  return { ok: true, pulseIndex: idx, chainIndex: chain };
}

/** Compute the canonical entry hash. */
export async function computeEntryHash(text, fileHashes, pulseOutputValue) {
  const parts = [text || '', '\n--files--\n', (fileHashes || []).join('\n'), '\n--pulse--\n', pulseOutputValue];
  return sha256Hex(parts.join(''));
}
