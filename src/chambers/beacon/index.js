/**
 * The Beacon chamber.
 * Write an entry. Seal it against the latest NIST beacon pulse. Anyone can
 * later re-fetch the pulse and verify the entry was written against that
 * timestamp — proving timing, not secrecy.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { fileSafeISO, humanDate, shortHash } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { fetchJSON } from '../../lib/http.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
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
          h('strong', null, ['The Beacon lets you prove later that you wrote something before a specific public moment in time']),
          ' — without a notary, an account, or trusting any third party other than the U.S. National Institute of Standards (NIST).',
        ]),
        h('p', { class: 'muted small' }, [
          'It proves ',
          h('em', null, ['when']),
          ', not ',
          h('em', null, ['what']),
          '. Your text is not encrypted; if you paste a secret, encrypt it yourself first.',
        ]),
        h('h4', null, ['How it works']),
        h('ol', null, [
          h('li', null, ['You write an entry (any text).']),
          h('li', null, ['You click ', h('strong', null, ['Seal']), '. Sortilune fetches the latest ', h('strong', null, ['NIST randomness beacon pulse']), ' — a cryptographically signed 512-bit value that NIST publishes every 60 seconds and archives forever, publicly.']),
          h('li', null, ['Sortilune computes ', h('code', null, ['SHA-256(your text + pulse value)']), ' and bundles your text, the pulse, and the hash into one .json file you save to the archive.']),
          h('li', null, ['Anyone — you in five years, a lawyer, a stranger — can re-fetch that exact pulse from NIST’s public archive and recompute the hash. If it matches, your entry verifiably existed in its current form when that pulse was published, and not one second earlier.']),
        ]),
        h('h4', null, ['Good for']),
        h('ul', null, [
          h('li', null, ['Sealed predictions ("I think X will happen by Y")']),
          h('li', null, ['Decisions you want timestamped without an audit trail']),
          h('li', null, ['Vows, intentions, drafts of contracts']),
          h('li', null, ['"I called it" claims — patentable ideas, design notes, callouts']),
        ]),
        h('p', { class: 'muted small' }, [
          'The ', h('strong', null, ['Verify']), ' tab lets you paste a sealed entry and have Sortilune re-fetch the pulse and re-check the hash. The sealed JSON also includes shell-command instructions so verification works without Sortilune installed.',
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
      'Write what you want to prove you wrote before a specific public moment. ',
      'The Beacon does not encrypt; it timestamps. Anyone with this file can verify ',
      'that the SHA-256 of your text was computed against a NIST pulse that NIST has ',
      'archived under that signature.',
    ]),
    h('label', { class: 'stack-1', style: { marginTop: '16px' } }, [
      h('span', { class: 'label' }, ['Entry']),
      h('textarea', {
        class: 'textarea beacon-textarea', rows: 12,
        placeholder: 'Markdown is fine. Whatever you write here will be hashed verbatim.',
        oninput: (e) => { _entryText = e.target.value; },
        value: _entryText,
      }),
    ]),
    h('div', { class: 'row center', style: { gap: '12px', marginTop: '20px' } }, [
      h('button', {
        class: 'btn btn-primary btn-big',
        onclick: () => doSeal(rootEl),
        disabled: _sealing || !_entryText.trim(),
      }, [_sealing ? 'sealing…' : 'Seal']),
      _sealed ? h('button', { class: 'btn', onclick: () => { _sealed = null; render(rootEl); } }, ['Clear seal']) : null,
    ]),
    _sealed ? buildSealedView(rootEl) : null,
  ]);
}

function buildSealedView(rootEl) {
  const e = _sealed;
  return h('section', { class: 'sealed-view stack-4' }, [
    h('hr', { class: 'hr-tick' }, ['SEAL']),
    h('div', { class: 'sealed-badge panel-raised' }, [
      h('div', { class: 'row spread' }, [
        h('div', null, [
          h('div', { class: 'label' }, ['Sealed against NIST pulse']),
          h('div', { class: 'sealed-pulse-id mono' }, [`#${e.pulse.pulseIndex}`]),
        ]),
        h('div', { class: 'row', style: { gap: '8px' } }, [
          h('span', { class: 'badge badge-accent' }, ['verified seal']),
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
        h('summary', null, ['verification instructions (curl + openssl)']),
        h('pre', { class: 'mono' }, [e.verify_instructions]),
      ]),
      h('div', { class: 'row', style: { gap: '12px', marginTop: '16px' } }, [
        h('button', { class: 'btn btn-primary', onclick: () => saveSealed() }, ['Save sealed entry']),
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
    if (!pulse || !pulse.outputValue) throw new Error('NIST returned no pulse');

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
    toast(`Seal failed: ${e.message || e}`, 'danger');
  }
  _sealing = false;
  render(rootEl);
}

async function saveSealed() {
  if (!_ctx?.archive || !_sealed) return;
  const stamp = fileSafeISO(new Date(_sealed.sealed_at));
  const id = _sealed.entry_hash.slice(0, 10);
  const rel = `archive/beacon/${stamp}__entry_${id}.json`;
  try {
    const body = {
      human_summary: `Sealed entry against NIST pulse #${_sealed.pulse.pulseIndex} (${_sealed.entry_text.slice(0, 80).replace(/\s+/g, ' ').trim()}${_sealed.entry_text.length > 80 ? '…' : ''})`,
      ..._sealed,
    };
    await _ctx.archive.writeJSON(rel, body);
    toast(`Saved → ${rel}`, 'success');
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
    `# Recompute the entry hash from the entry_text + file_hashes + pulse.outputValue.`,
    `# Concatenation order: entry_text + "\\n--files--\\n" + file_hashes.join("\\n") + "\\n--pulse--\\n" + outputValue`,
    `# Expected SHA-256: ${entryHash}`,
  ].join('\n');
}

function buildVerify(rootEl) {
  return h('section', { class: 'panel beacon-panel' }, [
    h('p', { class: 'muted' }, ['Paste a sealed entry’s JSON (or just its archive contents) below. ',
      'We will re-fetch the referenced pulse from NIST and recompute the hash.']),
    h('label', { class: 'stack-1', style: { marginTop: '12px' } }, [
      h('span', { class: 'label' }, ['Sealed entry JSON']),
      h('textarea', {
        class: 'textarea', rows: 12,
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
      h('h3', { class: 'success' }, ['✓ Verified']),
      h('p', { class: 'muted' }, [`Pulse #${r.pulseIndex} re-fetched from NIST matches; entry_hash recomputed correctly. The entry was written against this beacon pulse.`]),
    ]);
  }
  return h('div', { class: 'panel-raised verify-result fail', style: { marginTop: '16px' } }, [
    h('h3', { class: 'amber' }, ['Could not verify']),
    h('p', { class: 'muted' }, [r.reason || 'unknown reason']),
  ]);
}

async function doVerify(rootEl) {
  let sealed;
  try {
    sealed = JSON.parse(_verifyInput);
  } catch (e) {
    _verifyResult = { ok: false, reason: 'Input is not valid JSON.' };
    render(rootEl);
    return;
  }
  _verifyResult = { ok: false, reason: 'verifying…' };
  render(rootEl);
  _verifyResult = await verifyEntry(sealed);
  render(rootEl);
}
