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
  if (!sealed || typeof sealed !== 'object' || Array.isArray(sealed)) {
    return { ok: false, reason: 'entry must be a JSON object' };
  }
  const expected = sealed.entry_hash;
  if (typeof expected !== 'string' || !/^[0-9a-f]{64}$/i.test(expected)) {
    return { ok: false, reason: 'entry_hash must be a 64-character SHA-256 hex string' };
  }
  const chain = sealed.pulse?.chainIndex;
  const idx = sealed.pulse?.pulseIndex;
  const outputValue = sealed.pulse?.outputValue;
  if (!Number.isSafeInteger(chain) || chain < 1 || !Number.isSafeInteger(idx) || idx < 1 ||
      typeof outputValue !== 'string' || !/^[0-9a-f]{128}$/i.test(outputValue)) {
    return { ok: false, reason: 'entry is missing pulse reference' };
  }
  if (typeof sealed.entry_text !== 'string' || sealed.entry_text.length > 100_000) {
    return { ok: false, reason: 'entry_text must be a string no longer than 100,000 characters' };
  }
  if (!Array.isArray(sealed.file_hashes) || sealed.file_hashes.length > 1_000 ||
      !sealed.file_hashes.every((hash) => typeof hash === 'string' && /^[0-9a-f]{64}$/i.test(hash))) {
    return { ok: false, reason: 'file_hashes must contain at most 1,000 SHA-256 hex strings' };
  }

  // Re-fetch the pulse from NIST
  let fetched;
  try {
    fetched = await fetchJSON(PULSE_BY_INDEX(chain, idx));
  } catch (e) {
    return { ok: false, reason: `could not fetch pulse from NIST: ${e.message || e}` };
  }
  const fetchedOutput = fetched?.pulse?.outputValue;
  if (fetched?.pulse?.chainIndex !== chain || fetched?.pulse?.pulseIndex !== idx ||
      typeof fetchedOutput !== 'string' || !/^[0-9a-f]{128}$/i.test(fetchedOutput)) {
    return { ok: false, reason: 'NIST returned a malformed or mismatched pulse' };
  }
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
  if (typeof text !== 'string' || text.length > 100_000) throw new TypeError('entry text must be a string no longer than 100,000 characters');
  if (!Array.isArray(fileHashes) || fileHashes.length > 1_000 ||
      !fileHashes.every((hash) => typeof hash === 'string' && /^[0-9a-f]{64}$/i.test(hash))) {
    throw new TypeError('file hashes must contain at most 1,000 SHA-256 hex strings');
  }
  if (typeof pulseOutputValue !== 'string' || !/^[0-9a-f]{128}$/i.test(pulseOutputValue)) {
    throw new TypeError('pulse output must be a 128-character hex string');
  }
  const parts = [text, '\n--files--\n', fileHashes.join('\n'), '\n--pulse--\n', pulseOutputValue];
  return sha256Hex(parts.join(''));
}
