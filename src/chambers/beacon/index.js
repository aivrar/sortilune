/**
 * The Beacon chamber.
 * Write an entry. Seal it against the latest NIST beacon pulse. Anyone can
 * later re-fetch the pulse and recompute the same checksum. This is a
 * reproducible integrity recipe, not a third-party timestamp.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { shortHash } from '../../lib/format.js';
import { fetchJSON } from '../../lib/http.js';
import { toast } from '../lottery/_shared.js';
import { verifyEntry, computeEntryHash } from './verify.js';

const meta = CHAMBER_BY_ID['beacon'];
export const id = 'beacon';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

const NIST_LAST = 'https://beacon.nist.gov/beacon/2.0/pulse/last';

let _ctx = null;
let _entryText = '';
let _activeMode = 'compose'; // 'compose' | 'verify'
let _sealed = null;
let _verifyInput = '';
let _verifyResult = null;
let _sealing = false;

export function mount(rootEl, ctx) {
  _ctx = ctx;
  render(rootEl);
}

export function unmount() {
  _ctx = null;
}

function render(rootEl) {
  clear(rootEl);
  const frame = h('div', { class: 'chamber-frame reveal' }, [
    h('div', { class: 'chamber-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 05/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
      h('div', { class: 'segmented' }, [
        ['compose', 'Seal an entry'],
        ['verify', 'Verify an entry'],
      ].map(([id, label]) => h('button', {
        class: 'segmented-opt',
        'aria-pressed': _activeMode === id ? 'true' : 'false',
        onclick: () => { _activeMode = id; render(rootEl); },
      }, [label]))),
    ]),
    h('details', { class: 'chamber-intro', open: true }, [
      h('summary', null, ['What is the Beacon?']),
      h('div', { class: 'chamber-intro-body' }, [
        h('p', null, [
          h('strong', null, ['The Beacon creates a portable checksum recipe tied to a public NIST pulse.']),
          ' It can help detect accidental changes when you keep the expected hash separately.',
        ]),
        h('p', { class: 'muted small' }, [
          'It does not prove when the text was written, does not identify its author, and is not an adversarial tamper-proof timestamp. ',
          'The pulse and hash are public and recomputable. Your text is not encrypted; encrypt secrets before using this tool.',
        ]),
        h('h4', null, ['How it works']),
        h('ol', null, [
          h('li', null, ['You write an entry (any text).']),
          h('li', null, ['You click ', h('strong', null, ['Create checksum']), '. Sortilune fetches the latest public NIST randomness beacon pulse.']),
          h('li', null, ['Sortilune computes ', h('code', null, ['SHA-256(your text + pulse value)']), ' and stores the text, pulse reference, and checksum together.']),
          h('li', null, ['Later, the verifier re-fetches the pulse and recomputes the checksum. A match shows that the supplied fields are internally consistent; it does not establish when they were assembled.']),
        ]),
        h('h4', null, ['Good for']),
        h('ul', null, [
          h('li', null, ['Portable integrity checks where the expected hash is stored separately']),
          h('li', null, ['Learning how public randomness and SHA-256 can be combined']),
          h('li', null, ['Binding notes to a particular public pulse as a reproducible creative ritual']),
        ]),
        h('p', { class: 'muted small' }, [
          'The ', h('strong', null, ['Verify']), ' tab re-fetches the pulse and re-checks the checksum. For a real proof-of-existence timestamp, use a trusted timestamp authority or public append-only commitment service.',
        ]),
      ]),
    ]),
    _activeMode === 'compose' ? buildCompose(rootEl) : buildVerify(rootEl),
  ]);
  rootEl.appendChild(frame);
}

function buildCompose(rootEl) {
  return h('section', { class: 'panel beacon-panel' }, [
    h('p', { class: 'muted' }, [
        'Create a reproducible checksum from your text and a public NIST pulse. ',
        'This does not timestamp the text or prevent someone from recomputing the file after editing it. ',
        'Keep the expected hash in a separate trusted place if you want useful change detection.',
    ]),
    h('label', { class: 'stack-1', style: { marginTop: '16px' } }, [
      h('span', { class: 'label' }, ['Entry']),
      h('textarea', {
        class: 'textarea beacon-textarea', rows: 12,
        maxlength: 100000,
        placeholder: 'Markdown is fine. Whatever you write here will be hashed verbatim.',
        oninput: (e) => {
          _entryText = e.target.value.slice(0, 100_000);
          const action = e.currentTarget.closest('.beacon-panel')?.querySelector('[data-action="create-checksum"]');
          if (action) action.disabled = _sealing || !_entryText.trim();
        },
        value: _entryText,
      }),
    ]),
    h('div', { class: 'row center', style: { gap: '12px', marginTop: '20px' } }, [
      h('button', {
        class: 'btn btn-primary btn-big',
        'data-action': 'create-checksum',
        onclick: () => doSeal(rootEl),
        disabled: _sealing || !_entryText.trim(),
      }, [_sealing ? 'creating…' : 'Create checksum']),
      _sealed ? h('button', { class: 'btn', onclick: () => { _sealed = null; render(rootEl); } }, ['Clear checksum']) : null,
    ]),
    _sealed ? buildSealedView() : null,
  ]);
}

function buildSealedView() {
  const e = _sealed;
  return h('section', { class: 'sealed-view stack-4' }, [
    h('hr', { class: 'hr-tick' }, ['CHECKSUM']),
    h('div', { class: 'sealed-badge panel-raised' }, [
      h('div', { class: 'row spread' }, [
        h('div', null, [
          h('div', { class: 'label' }, ['Bound to NIST pulse']),
          h('div', { class: 'sealed-pulse-id mono' }, [`#${e.pulse.pulseIndex}`]),
        ]),
        h('div', { class: 'row', style: { gap: '8px' } }, [
          h('span', { class: 'badge badge-accent' }, ['checksum created']),
        ]),
      ]),
      h('div', { class: 'sealed-grid' }, [
        sealField('pulse_time', e.pulse.timeStamp),
        sealField('chain', `${e.pulse.chainIndex} · pulse ${e.pulse.pulseIndex}`),
        sealField('output_value', shortHash(e.pulse.outputValue, 14), true),
        sealField('signature', shortHash(e.pulse.signatureValue || '', 14), true, true),
        sealField('entry_hash', shortHash(e.entry_hash, 14), true),
      ]),
      h('details', { class: 'sealed-verify' }, [
        h('summary', null, ['verification reference']),
        h('pre', { class: 'mono' }, [e.verify_instructions]),
      ]),
      h('div', { class: 'row', style: { gap: '12px', marginTop: '16px' } }, [
        h('button', { class: 'btn btn-primary', onclick: () => saveSealed() }, ['Save checksum entry']),
      ]),
    ]),
  ]);
}

function sealField(label, value, mono, sig) {
  return h('div', { class: 'seal-field' }, [
    h('div', { class: 'label' }, [label]),
    h('div', { class: `${mono ? 'mono' : ''} ${sig ? 'amber' : ''}` }, [String(value || '—')]),
  ]);
}

async function doSeal(rootEl) {
  if (_sealing) return;
  _sealing = true;
  render(rootEl);
  try {
    const pulseResp = await fetchJSON(NIST_LAST);
    const pulse = pulseResp?.pulse;
    if (!pulse || !Number.isSafeInteger(pulse.chainIndex) || pulse.chainIndex < 1 ||
        !Number.isSafeInteger(pulse.pulseIndex) || pulse.pulseIndex < 1 ||
        typeof pulse.outputValue !== 'string' || !/^[0-9a-f]{128}$/i.test(pulse.outputValue)) {
      throw new Error('NIST returned a malformed pulse');
    }

    const entryHash = await computeEntryHash(_entryText, [], pulse.outputValue);
    const verify = makeVerifyInstructions(pulse, entryHash);
    _sealed = {
      type: 'beacon-entry',
      entry_text: _entryText,
      entry_hash: entryHash,
      file_hashes: [],
      pulse: {
        chainIndex: pulse.chainIndex,
        pulseIndex: pulse.pulseIndex,
        uri: pulse.uri,
        timeStamp: pulse.timeStamp,
        outputValue: pulse.outputValue,
        signatureValue: pulse.signatureValue,
      },
      sealed_at: new Date().toISOString(),
      verify_instructions: verify,
    };
  } catch (e) {
    if (_ctx) toast(`Checksum failed: ${e.message || e}`, 'danger');
  }
  _sealing = false;
  if (!_ctx) return;
  render(rootEl);
}

async function saveSealed() {
  if (!_ctx?.archive || !_sealed) return;
  try {
    const summary = `Checksum entry bound to NIST pulse #${_sealed.pulse.pulseIndex} (${_sealed.entry_text.slice(0, 80).replace(/\s+/g, ' ').trim()}${_sealed.entry_text.length > 80 ? '…' : ''})`;
    const saved = await _ctx.archive.save({
      chamber: 'beacon',
      type: 'beacon-entry',
      createdAt: _sealed.sealed_at,
      summary,
      payload: _sealed,
      provenance: {
        source_id: 'nist-beacon',
        source_name: 'NIST Randomness Beacon',
        fetched_at: _sealed.sealed_at,
        raw: _sealed.pulse.outputValue,
        signature: _sealed.pulse.signatureValue || null,
        extra: { chain_index: _sealed.pulse.chainIndex, pulse_index: _sealed.pulse.pulseIndex, uri: _sealed.pulse.uri },
      },
    });
    toast(`Saved → ${saved.path}`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}

function makeVerifyInstructions(pulse, entryHash) {
  return [
    `# Re-fetch the pulse from NIST and verify it matches what is sealed here:`,
    `curl -sf https://beacon.nist.gov/beacon/2.0/chain/${pulse.chainIndex}/pulse/${pulse.pulseIndex} \\`,
    `  | jq -r '.pulse.outputValue'  # must equal: ${pulse.outputValue}`,
    ``,
    `# Recompute the checksum from entry_text + file_hashes + pulse.outputValue.`,
    `# Concatenation order: entry_text + "\\n--files--\\n" + file_hashes.join("\\n") + "\\n--pulse--\\n" + outputValue`,
    `# Expected SHA-256: ${entryHash}`,
  ].join('\n');
}

function buildVerify(rootEl) {
  return h('section', { class: 'panel beacon-panel' }, [
    h('p', { class: 'muted' }, ['Paste a checksum entry JSON below. ',
      'We will re-fetch the referenced pulse from NIST and recompute the hash. A match checks internal consistency only; it does not prove a creation time.']),
    h('label', { class: 'stack-1', style: { marginTop: '12px' } }, [
      h('span', { class: 'label' }, ['Sealed entry JSON']),
      h('textarea', {
        class: 'textarea', rows: 12,
        maxlength: 1000000,
        placeholder: '{ "type": "beacon-entry", "entry_text": "...", "pulse": { ... }, "entry_hash": "..." }',
        oninput: (e) => { _verifyInput = e.target.value; _verifyResult = null; },
        value: _verifyInput,
      }),
    ]),
    h('div', { class: 'row center', style: { marginTop: '16px' } }, [
      h('button', { class: 'btn btn-primary btn-big', onclick: () => doVerify(rootEl) }, ['Verify']),
    ]),
    _verifyResult ? buildVerifyResult(_verifyResult) : null,
  ]);
}

function buildVerifyResult(r) {
  if (r.ok) {
    return h('div', { class: 'panel-raised verify-result success', style: { marginTop: '16px' } }, [
      h('h3', { class: 'success' }, ['✓ Checksum matches']),
      h('p', { class: 'muted' }, [`Pulse #${r.pulseIndex} re-fetched from NIST matches and entry_hash recomputed correctly. This does not establish when the entry was created.`]),
    ]);
  }
  return h('div', { class: 'panel-raised verify-result fail', style: { marginTop: '16px' } }, [
    h('h3', { class: 'amber' }, ['Could not verify']),
    h('p', { class: 'muted' }, [r.reason || 'unknown reason']),
  ]);
}

async function doVerify(rootEl) {
  if (_verifyInput.length > 1_000_000) {
    _verifyResult = { ok: false, reason: 'Input exceeds the 1,000,000 character verification limit.' };
    render(rootEl);
    return;
  }
  let sealed;
  try {
    sealed = JSON.parse(_verifyInput);
  } catch {
    _verifyResult = { ok: false, reason: 'Input is not valid JSON.' };
    render(rootEl);
    return;
  }
  _verifyResult = { ok: false, reason: 'verifying…' };
  render(rootEl);
  try {
    _verifyResult = await verifyEntry(sealed);
  } catch (e) {
    _verifyResult = { ok: false, reason: `Verification failed safely: ${e.message || e}` };
  }
  if (_ctx) render(rootEl);
}
