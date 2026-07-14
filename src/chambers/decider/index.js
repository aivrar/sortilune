/**
 * The Decider chamber.
 * Pose a question. List options. Pick a source / stakes. Decide.
 * High-stakes mode requires NIST Beacon without silent fallback.
 * Re-rolling is allowed; the previous draw is also saved with a re-roll note.
 */

import { h, svg, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { humanDate } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { exportDecisionReceipt } from './certificate.js';
import { ActionBar, ResultStage } from '../../ui/primitives.js';

const DECISION_HASH_ALGORITHM = 'sha256:sortilune-decider-receipt-v2';

const meta = CHAMBER_BY_ID['decider'];
export const id = 'decider';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

let _ctx = null;
let _question = '';
let _options = [
  { text: '', weight: 1 },
  { text: '', weight: 1 },
];
let _stakes = 'casual';     // 'casual' | 'high'
let _source = 'preferred';
let _useWeights = false;
let _last = null;           // most recent decision result (saved or not)
let _prior = null;          // previous decision (for re-roll receipt)
let _deciding = false;
let _route = null;

export function mount(rootEl, ctx, route) {
  _ctx = ctx;
  _route = route;
  // Reset transient state when entering the chamber.
  if (!_question && _options.every((o) => !o.text)) {
    _options = [
      { text: 'Yes', weight: 1 },
      { text: 'No',  weight: 1 },
    ];
  }
  render(rootEl);
}

export function unmount() {
  _ctx = null;
  _route = null;
}

function render(rootEl) {
  clear(rootEl);
  const left = h('section', { class: 'decider-input panel' }, [
    h('label', { class: 'stack-1' }, [
      h('span', { class: 'label' }, ['Your question']),
      h('textarea', {
        class: 'textarea', rows: 3, placeholder: 'What needs deciding?',
        maxlength: 2000,
        oninput: (e) => { _question = e.target.value.slice(0, 2000); },
        value: _question,
      }),
    ]),

    h('div', { class: 'stack-3', style: { marginTop: '24px' } }, [
      h('div', { class: 'spread' }, [
        h('span', { class: 'label' }, ['Options']),
        h('div', { class: 'row', style: { gap: '8px' } }, [
          h('label', { class: 'row', style: { gap: '6px', cursor: 'pointer' } }, [
            h('input', { type: 'checkbox', checked: _useWeights ? true : null, onchange: (e) => { _useWeights = e.target.checked; render(rootEl); } }),
            h('span', { class: 'small muted' }, ['weighted']),
          ]),
        ]),
      ]),
      h('div', { class: 'option-list' },
        _options.map((opt, idx) => optionRow(opt, idx))
      ),
      h('div', { class: 'row', style: { gap: '8px' } }, [
        h('button', {
          class: 'btn btn-ghost small',
          disabled: _options.length >= 100,
          onclick: () => { _options.push({ text: '', weight: 1 }); render(rootEl); },
        }, ['+ option']),
        _options.length > 2
          ? h('button', { class: 'btn btn-ghost small', onclick: () => { _options.pop(); render(rootEl); } }, ['− remove last'])
          : null,
      ]),
    ]),

    h('div', { class: 'stack-3', style: { marginTop: '24px' } }, [
      h('div', { class: 'spread' }, [
        h('span', { class: 'label' }, ['Stakes']),
        buildSegmented([
          { id: 'casual', label: 'Casual' },
          { id: 'high',   label: 'High stakes' },
        ], _stakes, (v) => { _stakes = v; if (v === 'high') _source = 'nist-beacon'; render(rootEl); }),
      ]),
      h('div', { class: 'spread' }, [
        h('span', { class: 'label' }, ['Source']),
        h('select', {
          class: 'select', style: { width: '240px' },
          'aria-label': 'Entropy source',
          disabled: _stakes === 'high',
          onchange: (e) => { _source = e.target.value; },
        },
          [
            ['preferred', 'Preferred (fallback chain)'],
            ['nist-beacon', 'NIST Beacon (signed)'],
            ['anu-quantum', 'ANU Quantum'],
            ['random-org', 'random.org (atmospheric)'],
            ['usgs-seismic', 'USGS earthquakes'],
            ['open-meteo', 'Open-Meteo weather'],
            ['system', 'On-device randomness'],
          ].map(([v, l]) => h('option', { value: v, selected: v === _source ? true : null }, [l]))
        ),
      ]),
    ]),

    h('div', { class: 'row center', style: { marginTop: '32px' } }, [
      h('button', {
        class: 'btn btn-primary btn-big',
        onclick: () => decide(rootEl),
        disabled: _deciding,
      }, [_deciding ? 'deciding…' : (_last ? 'Apply changes & decide' : 'Decide')]),
    ]),
  ]);

  const right = h('section', { class: 'decider-result' },
    _last ? [buildResultPanel(_last, _prior, rootEl)] : [buildEmptyResult()]
  );

  const frame = h('div', { class: 'chamber-frame full-bleed reveal' }, [
    h('div', { class: 'lottery-header decider-chamber-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 02/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
    ]),
    h('div', { class: `decider-body${_last ? ' has-result' : ''}` }, _last ? [right, left] : [left, right]),
  ]);
  rootEl.appendChild(frame);
}

function optionRow(opt, idx) {
  return h('div', { class: 'option-row' }, [
    h('span', { class: 'option-tick mono small' }, [String(idx + 1).padStart(2, '0')]),
    h('input', {
      class: 'input', type: 'text', placeholder: `Option ${idx + 1}`,
      maxlength: 500,
      oninput: (e) => { _options[idx].text = e.target.value.slice(0, 500); },
      value: opt.text,
    }),
    _useWeights
      ? h('input', {
          class: 'input', type: 'number', min: 1, max: 999, value: String(opt.weight),
          style: { width: '90px' },
          oninput: (e) => { _options[idx].weight = Math.max(1, Math.min(999, parseInt(e.target.value, 10) || 1)); },
        })
      : null,
  ]);
}

function buildSegmented(opts, current, onChange) {
  return h('div', { class: 'segmented' }, opts.map((o) =>
    h('button', {
      class: 'segmented-opt',
      'aria-pressed': o.id === current ? 'true' : 'false',
      onclick: () => onChange(o.id),
    }, [o.label])
  ));
}

function buildEmptyResult() {
  return h('div', { class: 'decider-empty' }, [
    h('div', { class: 'placeholder-hero' }, [
      svg(meta.icon),
    ]),
    h('p', { class: 'muted center-x' }, ['Pose your question. The universe will choose.']),
  ]);
}

async function decide(rootEl, suppliedInput = null) {
  if (_deciding) return;
  const context = _ctx;
  if (!context?.entropy || !context?.archive) { toast('Decision services are unavailable', 'danger'); return; }
  const input = suppliedInput || currentDecisionInput();
  const opts = input.options.filter((option) => option.text.trim());
  if (opts.length < 2) { toast('Need at least 2 options', 'danger'); return; }
  if (!input.question.trim()) { toast('Add a question first', 'danger'); return; }

  _deciding = true;
  render(rootEl);

  // Persist the visible result before a re-roll so a later draw cannot erase it.
  const prior = _last;
  if (prior) {
    try {
      await writeDecision(prior, {
        outcome_status: 'reroll-pending',
        rerolled_from: prior.rerolled_from || (_prior ? decisionRef(_prior) : null),
      }, context.archive);
    } catch (e) {
      _deciding = false;
      if (_ctx) toast(`Could not preserve the previous draw: ${e.message || e}`, 'danger');
      if (!_ctx) return;
      render(rootEl);
      return;
    }
  }

  try {
    const source = input.stakes === 'high' ? 'nist-beacon' : input.source;
    let chosenIdx;
    let result;
    if (input.useWeights) {
      const totalWeight = opts.reduce((sum, option) => sum + option.weight, 0);
      result = await context.entropy.request({ kind: 'integer', range: [1, totalWeight], source });
      chosenIdx = weightedIndex(opts, result.value);
    } else {
      result = await context.entropy.request({ kind: 'integer', range: [0, opts.length - 1], source });
      chosenIdx = result.value;
    }
    const chosenText = opts[chosenIdx].text;
    const decisionInputs = {
      question: input.question,
      options: opts.map((o) => ({ text: o.text, weight: input.useWeights ? o.weight : 1 })),
      chosen: chosenText,
      chosen_index: chosenIdx,
      stakes: input.stakes,
      weighted: input.useWeights,
      requested_source: source,
      source: result.provenance.source_id,
      drawn_at: new Date().toISOString(),
      provenance: result.provenance,
      rerolled_from: prior ? decisionRef(prior) : null,
      verification_algorithm: DECISION_HASH_ALGORITHM,
    };
    decisionInputs.verification_hash = await decisionVerificationHash(decisionInputs);
    decisionInputs.id = decisionInputs.verification_hash.slice(0, 12);
    _prior = prior;
    _last = decisionInputs;

    if (prior) {
      try {
        await writeDecision(prior, {
          outcome_status: 'rerolled',
          rerolled_from: prior.rerolled_from || null,
          rerolled_to: decisionRef(decisionInputs),
        }, context.archive);
      } catch (e) {
        if (_ctx) toast(`New draw completed, but the re-roll link could not be updated: ${e.message || e}`, 'danger');
      }
    }
  } catch (e) {
    if (_ctx) toast(`Decide failed: ${e.message || e}`, 'danger');
    if (prior) {
      try {
        await writeDecision(prior, {
          outcome_status: 'saved',
          rerolled_from: prior.rerolled_from || (_prior ? decisionRef(_prior) : null),
        }, context.archive);
      } catch (restoreError) {
        if (_ctx) toast(`Previous draw remains marked pending: ${restoreError.message || restoreError}`, 'danger');
      }
    }
  }
  _deciding = false;
  if (!_ctx) return;
  render(rootEl);
}

function currentDecisionInput() {
  return {
    question: _question,
    options: _options.map((option) => ({ ...option })),
    stakes: _stakes,
    source: _source,
    useWeights: _useWeights,
  };
}

function repeatedDecisionInput(decision) {
  return {
    question: decision.question,
    options: decision.options.map((option) => ({ ...option })),
    stakes: decision.stakes,
    source: decision.requested_source || decision.source,
    useWeights: decision.weighted ?? decision.options.some((option) => option.weight !== 1),
  };
}

export function weightedIndex(options, ticket) {
  if (!Array.isArray(options) || options.length < 1) throw new TypeError('weighted options must be a non-empty array');
  const total = options.reduce((sum, option) => {
    if (!Number.isSafeInteger(option?.weight) || option.weight < 1) throw new TypeError('weights must be positive safe integers');
    return sum + option.weight;
  }, 0);
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(ticket) || ticket < 1 || ticket > total) {
    throw new RangeError('weighted ticket is outside the available weight range');
  }
  let cursor = ticket;
  return options.findIndex((option) => {
    cursor -= option.weight;
    return cursor <= 0;
  });
}

export async function decisionVerificationHash(decision) {
  const seed = JSON.stringify([
    decision.verification_algorithm || DECISION_HASH_ALGORITHM,
    decision.question,
    decision.options.map((option) => [option.text, option.weight]),
    decision.chosen,
    decision.chosen_index,
    decision.stakes,
    Boolean(decision.weighted),
    decision.requested_source,
    decision.source,
    decision.drawn_at,
    decision.provenance?.source_id,
    decision.provenance?.fetched_at,
    decision.provenance?.raw,
    decision.provenance?.signature ?? null,
    decision.rerolled_from
      ? [decision.rerolled_from.id, decision.rerolled_from.chosen, decision.rerolled_from.drawn_at]
      : null,
  ]);
  return sha256Hex(seed);
}

function buildResultPanel(decision, prior, rootEl) {
  const lines = [
    h('div', { class: 'cert-tagline' }, ['DECISION  RECEIPT']),
    h('div', { class: 'spread' }, [
      h('div', { class: 'mono small muted' }, [decision.drawn_at]),
      h('div', { class: 'mono small muted' }, [`id ${decision.id}`]),
    ]),
    h('hr', { class: 'hr' }),
    h('div', { class: 'cert-chosen' }, [
      h('div', { class: 'label' }, ['Chosen']),
      h('div', { class: 'cert-chosen-big' }, [decision.chosen]),
    ]),
    h('div', { class: 'small muted', style: { marginTop: '6px' } }, [
      decision.stakes === 'high' ? 'high-stakes mode · NIST-anchored' : 'casual mode',
    ]),
    h('hr', { class: 'hr' }),
    h('div', { class: 'label' }, ['The question']),
    h('p', { class: 'cert-question' }, [decision.question]),
    h('details', { class: 'decider-receipt-details' }, [
      h('summary', null, ['Decision details']),
      h('div', { class: 'decider-receipt-details-body' }, [
        decision.weighted ? h('p', { class: 'small muted decider-allocation' }, ['Weighted allocation']) : null,
        h('div', { class: 'label' }, ['Options']),
        h('ul', { class: 'cert-options' },
          decision.options.map((o, index) => h('li', {
            class: isChosenOption(decision, o, index) ? 'is-chosen' : '',
          }, [
            h('span', { class: 'cert-mark' }, [isChosenOption(decision, o, index) ? '◆' : '○']),
            h('span', null, [o.text]),
            o.weight && o.weight !== 1 ? h('span', { class: 'small muted' }, [` · weight ${o.weight}`]) : null,
          ]))
        ),
        buildProvenance(decision.provenance),
        prior ? h('div', { class: 'panel-raised', style: { marginTop: '16px' } }, [
          h('div', { class: 'label' }, ['Previous draw (re-rolled)']),
          h('p', { class: 'muted small' }, [
            `${humanDate(prior.drawn_at)} — was ${prior.chosen}. Re-roll honesty: the previous draw remains in the archive.`,
          ]),
        ]) : null,
      ]),
    ]),
    ActionBar({
      label: 'Decision result actions',
      primary: [h('button', {
        class: 'btn btn-primary',
        disabled: _deciding,
        onclick: () => saveDecision(decision, prior),
      }, ['Save'])],
      secondary: [
        h('button', {
          class: 'btn',
          disabled: _deciding,
          title: 'Repeat this receipt with the same question, options, stakes, and requested source',
          onclick: () => decide(rootEl, repeatedDecisionInput(decision)),
        }, [_deciding ? 'Repeating…' : 'Repeat']),
        h('button', { class: 'btn', disabled: _deciding, onclick: () => exportReceipt(decision) }, ['Export']),
        h('button', {
          class: 'btn btn-ghost',
          disabled: _deciding,
          onclick: () => { _last = null; _prior = null; render(rootEl); },
        }, ['Clear']),
      ],
    }),
  ];
  return ResultStage({ className: 'cert reveal', label: 'Decision receipt', status: 'result', children: lines });
}

async function exportReceipt(decision) {
  try {
    await exportDecisionReceipt(decision);
  } catch (e) {
    toast(`Receipt export failed: ${e.message || e}`, 'danger');
  }
}

function isChosenOption(decision, option, index) {
  return Number.isInteger(decision.chosen_index)
    ? decision.chosen_index === index
    : option.text === decision.chosen;
}

async function saveDecision(decision, prior) {
  if (!_ctx?.archive) { toast('Archive not available', 'danger'); return; }
  try {
    const rel = await writeDecision(decision, {
      outcome_status: 'saved',
      rerolled_from: decision.rerolled_from || (prior ? decisionRef(prior) : null),
    }, _ctx.archive, _ctx.projects.relations(_route));
    toast(`Saved → ${rel}`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}

function decisionRef(decision) {
  return decision ? { id: decision.id, chosen: decision.chosen, drawn_at: decision.drawn_at } : null;
}

async function writeDecision(decision, links = {}, repository = _ctx?.archive, relations = []) {
  if (!repository) throw new Error('archive is not available');
  const { provenance, ...payload } = decision;
  const saved = await repository.save({
    chamber: 'decider',
    type: 'decider-decision',
    createdAt: decision.drawn_at,
    summary: `Decision: "${decision.question}" → ${decision.chosen} (${provenance.source_id})`,
    payload: {
      ...payload,
      outcome_status: links.outcome_status || 'saved',
      rerolled_from: links.rerolled_from || null,
      rerolled_to: links.rerolled_to || null,
    },
    provenance,
    relations,
  });
  return saved.path;
}
