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
import { verifyReceipt } from '../../receipts/receipt.ts';
import { ActionBar, ErrorState, ProvenanceDisclosure, ResultStage, Skeleton } from '../../ui/primitives.js';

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
let _saving = false;
let _verifying = false;
let _sealError = null;
let _lifecycle = 0;

export function mount(rootEl, ctx) {
  _lifecycle += 1;
  _ctx = ctx;
  render(rootEl);
}

export function unmount() {
  _lifecycle += 1;
  _ctx = null;
  _sealing = false;
  _saving = false;
  _verifying = false;
}

function render(rootEl) {
  clear(rootEl);
  const busy = _sealing || _saving || _verifying;
  const hasResultState = _activeMode === 'compose'
    ? Boolean(_sealing || _sealError || _sealed)
    : Boolean(_verifying || _verifyResult);
  const frame = h('div', { class: `chamber-frame beacon-frame reveal${hasResultState ? ' has-result' : ''}` }, [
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
        disabled: busy,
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
  const busy = _sealing || _saving || _verifying;
  return h('div', { class: `beacon-workflow${_sealed ? ' has-result' : ''}` }, [
    _sealing ? ResultStage({
      className: 'sealed-view beacon-loading',
      label: 'Creating checksum',
      status: 'loading',
      children: [Skeleton(3)],
    }) : (_sealError ? buildSealError(rootEl) : (_sealed ? buildSealedView(rootEl) : null)),
    h('section', { class: 'panel beacon-panel beacon-compose' }, [
      h('p', { class: 'muted' }, [
          'Create a reproducible checksum from your text and a public NIST pulse. ',
          'This does not timestamp the text or prevent someone from recomputing the file after editing it. ',
          'Keep the expected hash in a separate trusted place if you want useful change detection.',
      ]),
      h('label', { class: 'stack-1', style: { marginTop: '16px' } }, [
        h('span', { class: 'label' }, ['Entry']),
        h('textarea', {
          class: 'textarea beacon-textarea', rows: _sealed ? 5 : 12,
          maxlength: 100000,
          disabled: busy || Boolean(_sealed),
          placeholder: 'Markdown is fine. Whatever you write here will be hashed verbatim.',
          oninput: (e) => {
            _entryText = e.target.value.slice(0, 100_000);
            const action = e.currentTarget.closest('.beacon-panel')?.querySelector('[data-action="create-checksum"]');
            if (action) action.disabled = _sealing || !_entryText.trim();
          },
          value: _entryText,
        }),
      ]),
      h('div', { class: 'row center beacon-compose-actions' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          'data-action': 'create-checksum',
          onclick: () => doSeal(rootEl),
          disabled: busy || Boolean(_sealed) || !_entryText.trim(),
        }, [_sealing ? 'Creating…' : (_sealed ? 'Clear result before another checksum' : 'Create checksum')]),
      ]),
    ]),
  ]);
}

function buildSealError(rootEl) {
  return ResultStage({
    className: 'sealed-view beacon-error',
    label: 'Checksum creation error',
    status: 'error',
    children: [ErrorState(
      'Checksum was not created',
      _sealError,
      ActionBar({
        label: 'Checksum error actions',
        primary: [h('button', { class: 'btn btn-primary', onclick: () => doSeal(rootEl) }, ['Retry'])],
        secondary: [h('button', {
          class: 'btn',
          onclick: () => {
            _sealError = null;
            render(rootEl);
          },
        }, ['Clear'])],
      }),
    )],
  });
}

function buildSealedView(rootEl) {
  const e = _sealed;
  const provenance = sealedProvenance(e);
  return ResultStage({
    className: 'sealed-view',
    label: 'Created checksum',
    status: 'result',
    children: [
    h('hr', { class: 'hr-tick' }, ['CHECKSUM']),
    h('div', { class: 'sealed-badge' }, [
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
        h('summary', null, ['Verification reference']),
        h('pre', { class: 'mono' }, [e.verify_instructions]),
      ]),
      ProvenanceDisclosure(provenance),
    ]),
    ActionBar({
      label: 'Checksum result actions',
      primary: [h('button', {
        class: 'btn btn-primary',
        disabled: _saving || Boolean(e.saved_path),
        onclick: () => saveSealed(rootEl),
      }, [e.saved_path ? 'Saved' : (_saving ? 'Saving…' : 'Save')])],
      secondary: [h('button', {
        class: 'btn btn-ghost',
        disabled: _saving,
        onclick: () => clearSealed(rootEl),
      }, ['Clear'])],
    }),
    ],
  });
}

function sealedProvenance(sealed) {
  return {
    source_id: 'nist-beacon',
    source_name: 'NIST Randomness Beacon',
    fetched_at: sealed.sealed_at,
    raw: sealed.pulse.outputValue,
    signature: sealed.pulse.signatureValue || null,
    extra: {
      chain_index: sealed.pulse.chainIndex,
      pulse_index: sealed.pulse.pulseIndex,
      uri: sealed.pulse.uri,
      verification_state: sealed.pulse.signatureValue ? 'signature recorded' : 'signature unavailable',
    },
  };
}

function clearSealed(rootEl) {
  if (_sealing || _saving) return;
  _sealed = null;
  _sealError = null;
  render(rootEl);
}

function sealField(label, value, mono, sig) {
  return h('div', { class: 'seal-field' }, [
    h('div', { class: 'label' }, [label]),
    h('div', { class: `${mono ? 'mono' : ''} ${sig ? 'amber' : ''}` }, [String(value || '—')]),
  ]);
}

async function doSeal(rootEl) {
  if (_sealing || _saving || _verifying || _sealed || !_entryText.trim()) return;
  const ctx = _ctx;
  if (!ctx) return;
  const lifecycle = _lifecycle;
  const entryText = _entryText;
  _sealing = true;
  _sealError = null;
  render(rootEl);
  try {
    const pulseResp = await fetchJSON(NIST_LAST);
    const pulse = pulseResp?.pulse;
    if (!pulse || !Number.isSafeInteger(pulse.chainIndex) || pulse.chainIndex < 1 ||
        !Number.isSafeInteger(pulse.pulseIndex) || pulse.pulseIndex < 1 ||
        typeof pulse.outputValue !== 'string' || !/^[0-9a-f]{128}$/i.test(pulse.outputValue)) {
      throw new Error('NIST returned a malformed pulse');
    }

    const entryHash = await computeEntryHash(entryText, [], pulse.outputValue);
    const verify = makeVerifyInstructions(pulse, entryHash);
    const sealed = {
      type: 'beacon-entry',
      entry_text: entryText,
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
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    _sealed = sealed;
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    _sealError = String(e?.message || e);
    toast(`Checksum failed: ${_sealError}`, 'danger');
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _sealing = false;
      render(rootEl);
    }
  }
}

async function saveSealed(rootEl) {
  if (_sealing || _saving || !_ctx?.archive || !_sealed || _sealed.saved_path) return;
  const ctx = _ctx;
  const lifecycle = _lifecycle;
  const sealed = _sealed;
  _saving = true;
  render(rootEl);
  try {
    const summary = `Checksum entry bound to NIST pulse #${sealed.pulse.pulseIndex} (${sealed.entry_text.slice(0, 80).replace(/\s+/g, ' ').trim()}${sealed.entry_text.length > 80 ? '…' : ''})`;
    const { saved_path: _savedPath, ...payload } = sealed;
    const saved = await ctx.archive.save({
      chamber: 'beacon',
      type: 'beacon-entry',
      createdAt: sealed.sealed_at,
      summary,
      payload,
      provenance: sealedProvenance(sealed),
    });
    if (_ctx !== ctx || _lifecycle !== lifecycle || _sealed !== sealed) return;
    sealed.saved_path = saved.path;
    toast(`Saved → ${saved.path}`, 'success');
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    toast(`Save failed: ${e.message || e}`, 'danger');
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _saving = false;
      render(rootEl);
    }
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
  return h('div', { class: `beacon-workflow${_verifyResult ? ' has-result' : ''}` }, [
    _verifying ? ResultStage({
      className: 'verify-result beacon-loading',
      label: 'Verifying checksum',
      status: 'loading',
      children: [Skeleton(3)],
    }) : (_verifyResult ? buildVerifyResult(_verifyResult, rootEl) : null),
    h('section', { class: 'panel beacon-panel beacon-verify' }, [
      h('p', { class: 'muted' }, ['Paste a Beacon checksum entry or a portable Sortilune receipt below. ',
        'Beacon entries re-fetch their NIST pulse; portable receipts are checked locally. Neither proves authorship or a creation time.']),
      h('label', { class: 'stack-1', style: { marginTop: '12px' } }, [
        h('span', { class: 'label' }, ['Load a receipt file']),
        h('input', {
          class: 'input', type: 'file', accept: '.json,.sortilune-receipt.json,application/json', disabled: _verifying,
          onchange: (event) => void loadVerifyFile(event, rootEl),
        }),
      ]),
      h('label', { class: 'stack-1', style: { marginTop: '12px' } }, [
        h('span', { class: 'label' }, ['Receipt or sealed entry JSON']),
        h('textarea', {
          class: 'textarea', rows: _verifyResult ? 6 : 12,
          maxlength: 1000000,
          disabled: _verifying,
          placeholder: '{ "schema": "sortilune.receipt", ... }',
          oninput: (e) => {
            _verifyInput = e.target.value;
            _verifyResult = null;
            const workflow = e.currentTarget.closest('.beacon-workflow');
            workflow?.querySelector('.verify-result')?.remove();
            workflow?.classList.remove('has-result');
            e.currentTarget.closest('.beacon-frame')?.classList.remove('has-result');
            const action = workflow?.querySelector('[data-action="verify-entry"]');
            if (action) action.disabled = _verifying || !_verifyInput.trim();
          },
          value: _verifyInput,
        }),
      ]),
      h('div', { class: 'row center beacon-compose-actions' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          'data-action': 'verify-entry',
          disabled: _verifying || !_verifyInput.trim(),
          onclick: () => doVerify(rootEl),
        }, [_verifying ? 'Verifying…' : 'Verify']),
      ]),
    ]),
  ]);
}

function buildVerifyResult(r, rootEl) {
  if (r.receipt) return buildReceiptVerifyResult(r.verification, rootEl);
  if (r.ok) {
    return ResultStage({
      className: 'verify-result success',
      label: 'Checksum verification result',
      status: 'result',
      children: [
        h('h3', { class: 'success' }, ['✓ Checksum matches']),
        h('p', { class: 'muted' }, [`Pulse #${r.pulseIndex} re-fetched from NIST matches and entry_hash recomputed correctly. This does not establish when the entry was created.`]),
        ActionBar({
          label: 'Verification result actions',
          secondary: [h('button', { class: 'btn', onclick: () => clearVerifyResult(rootEl) }, ['Clear'])],
        }),
      ],
    });
  }
  return ResultStage({
    className: 'verify-result fail',
    label: 'Checksum verification error',
    status: 'error',
    children: [ErrorState(
      'Could not verify',
      r.reason || 'Unknown reason',
      ActionBar({
        label: 'Verification error actions',
        primary: [h('button', { class: 'btn btn-primary', onclick: () => doVerify(rootEl) }, ['Retry'])],
        secondary: [h('button', { class: 'btn', onclick: () => clearVerifyResult(rootEl) }, ['Clear'])],
      }),
    )],
  });
}

function buildReceiptVerifyResult(verification, rootEl) {
  if (verification.status === 'valid') {
    return ResultStage({
      className: 'verify-result success receipt-verification',
      label: 'Portable receipt verification result',
      status: 'result',
      children: [
        h('h3', { class: 'success' }, ['✓ Receipt is intact']),
        h('p', null, [verification.receipt.source.title]),
        h('p', { class: 'muted' }, ['The local SHA-256 value matches this receipt snapshot. This does not prove authorship or trusted time.']),
        h('ul', { class: 'small muted' }, verification.receipt.limitations.map((item) => h('li', null, [item]))),
        h('div', { class: 'small mono selectable' }, [verification.actual]),
        ActionBar({
          label: 'Receipt verification actions',
          secondary: [h('button', { class: 'btn', onclick: () => clearVerifyResult(rootEl) }, ['Clear'])],
        }),
      ],
    });
  }
  const title = verification.status === 'changed' ? 'Receipt content changed'
    : verification.status === 'unsupported' ? 'Receipt version is unsupported' : 'Receipt is malformed';
  const reason = verification.status === 'changed'
    ? 'The stored checksum does not match the supplied receipt content.'
    : verification.reason;
  return ResultStage({
    className: 'verify-result fail receipt-verification',
    label: 'Portable receipt verification error',
    status: 'error',
    children: [ErrorState(
      title,
      reason,
      ActionBar({
        label: 'Receipt verification error actions',
        secondary: [h('button', { class: 'btn', onclick: () => clearVerifyResult(rootEl) }, ['Clear'])],
      }),
    )],
  });
}

function clearVerifyResult(rootEl) {
  if (_verifying) return;
  _verifyResult = null;
  render(rootEl);
}

async function doVerify(rootEl) {
  if (_verifying || _sealing || _saving) return;
  const ctx = _ctx;
  if (!ctx) return;
  const lifecycle = _lifecycle;
  const input = _verifyInput;
  if (input.length > 1_000_000) {
    _verifyResult = { ok: false, reason: 'Input exceeds the 1,000,000 character verification limit.' };
    render(rootEl);
    return;
  }
  let sealed;
  try {
    sealed = JSON.parse(input);
  } catch {
    _verifyResult = { ok: false, reason: 'Input is not valid JSON.' };
    render(rootEl);
    return;
  }
  _verifyResult = null;
  _verifying = true;
  render(rootEl);
  try {
    const result = sealed?.schema === 'sortilune.receipt'
      ? { receipt: true, verification: await verifyReceipt(sealed) }
      : await verifyEntry(sealed);
    if (_ctx !== ctx || _lifecycle !== lifecycle || _verifyInput !== input) return;
    _verifyResult = result;
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle || _verifyInput !== input) return;
    _verifyResult = { ok: false, reason: `Verification failed safely: ${e.message || e}` };
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _verifying = false;
      render(rootEl);
      requestAnimationFrame(() => {
        const result = rootEl.querySelector('.verify-result');
        result?.setAttribute('tabindex', '-1');
        result?.focus({ preventScroll: true });
        result?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }
  }
}

async function loadVerifyFile(event, rootEl) {
  const file = event.currentTarget?.files?.[0];
  if (!file) return;
  if (file.size > 1_000_000) {
    _verifyInput = '';
    _verifyResult = { receipt: true, verification: { status: 'invalid', reason: 'Receipt file exceeds the 1 MB limit.' } };
    render(rootEl);
    return;
  }
  try {
    _verifyInput = await file.text();
    _verifyResult = null;
    render(rootEl);
  } catch (error) {
    _verifyResult = { receipt: true, verification: { status: 'invalid', reason: `Could not read receipt: ${error?.message || error}` } };
    render(rootEl);
  }
}
