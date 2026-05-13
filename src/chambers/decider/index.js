/**
 * The Decider chamber.
 * Pose a question. List options. Pick a source / stakes. Decide.
 * High-stakes mode pins NIST Beacon for cryptographic provenance.
 * Re-rolling is allowed; the previous draw is also saved with a re-roll note.
 */

import { h, svg, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { humanDate, fileSafeISO, shortHash } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { renderCertificate, exportCertificate } from './certificate.js';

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

export function mount(rootEl, ctx) {
  _ctx = ctx;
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
}

function render(rootEl) {
  clear(rootEl);
  const left = h('section', { class: 'decider-input panel' }, [
    h('label', { class: 'stack-1' }, [
      h('span', { class: 'label' }, ['Your question']),
      h('textarea', {
        class: 'textarea', rows: 3, placeholder: 'What needs deciding?',
        oninput: (e) => { _question = e.target.value; },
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
        _options.map((opt, idx) => optionRow(opt, idx, rootEl))
      ),
      h('div', { class: 'row', style: { gap: '8px' } }, [
        h('button', { class: 'btn btn-ghost small', onclick: () => { _options.push({ text: '', weight: 1 }); render(rootEl); } }, ['+ option']),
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
            ['system', 'System fallback'],
          ].map(([v, l]) => h('option', { value: v, selected: v === _source ? true : null }, [l]))
        ),
      ]),
    ]),

    h('div', { class: 'row center', style: { marginTop: '32px' } }, [
      h('button', {
        class: 'btn btn-primary btn-big',
        onclick: () => decide(rootEl),
      }, [_last ? 'Decide again' : 'Decide']),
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
    h('div', { class: 'decider-body' }, [left, right]),
  ]);
  rootEl.appendChild(frame);
}

function optionRow(opt, idx, rootEl) {
  return h('div', { class: 'option-row' }, [
    h('span', { class: 'option-tick mono small' }, [String(idx + 1).padStart(2, '0')]),
    h('input', {
      class: 'input', type: 'text', placeholder: `Option ${idx + 1}`,
      oninput: (e) => { _options[idx].text = e.target.value; },
      value: opt.text,
    }),
    _useWeights
      ? h('input', {
          class: 'input', type: 'number', min: 1, max: 999, value: String(opt.weight),
          style: { width: '90px' },
          oninput: (e) => { _options[idx].weight = Math.max(1, parseInt(e.target.value, 10) || 1); },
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

async function decide(rootEl) {
  const opts = _options.filter((o) => o.text.trim());
  if (opts.length < 2) { toast('Need at least 2 options', 'danger'); return; }
  if (!_question.trim()) { toast('Add a question first', 'danger'); return; }

  // record the prior for re-roll honesty
  if (_last) _prior = _last;

  try {
    const source = _stakes === 'high' ? 'nist-beacon' : _source;
    let chosenIdx;
    let result;
    if (_useWeights) {
      // Build a weighted-by-count expansion (each option appears weight times)
      const expanded = [];
      opts.forEach((o, i) => { for (let k = 0; k < o.weight; k++) expanded.push(i); });
      result = await _ctx.entropy.request({ kind: 'integer', range: [0, expanded.length - 1], source });
      chosenIdx = expanded[result.value];
    } else {
      result = await _ctx.entropy.request({ kind: 'integer', range: [0, opts.length - 1], source });
      chosenIdx = result.value;
    }
    const chosenText = opts[chosenIdx].text;
    const decisionInputs = {
      question: _question,
      options: opts.map((o) => ({ text: o.text, weight: _useWeights ? o.weight : 1 })),
      chosen: chosenText,
      stakes: _stakes,
      source: result.provenance.source_id,
      drawn_at: new Date().toISOString(),
      provenance: result.provenance,
    };
    decisionInputs.id = await deterministicId(decisionInputs);
    _last = decisionInputs;
  } catch (e) {
    toast(`Decide failed: ${e.message || e}`, 'danger');
    return;
  }
  render(rootEl);
}

async function deterministicId(d) {
  const seed = [d.question, JSON.stringify(d.options), d.chosen, d.drawn_at, d.provenance?.raw].join('|');
  const hex = await sha256Hex(seed);
  return hex.slice(0, 12);
}

function buildResultPanel(decision, prior, rootEl) {
  const lines = [
    h('div', { class: 'cert-tagline' }, ['DECISION  CERTIFICATE']),
    h('div', { class: 'spread' }, [
      h('div', { class: 'mono small muted' }, [decision.drawn_at]),
      h('div', { class: 'mono small muted' }, [`id ${decision.id}`]),
    ]),
    h('hr', { class: 'hr' }),
    h('div', { class: 'label' }, ['The question']),
    h('p', { class: 'cert-question' }, [decision.question]),
    h('div', { class: 'label', style: { marginTop: '20px' } }, ['Options']),
    h('ul', { class: 'cert-options' },
      decision.options.map((o) => h('li', {
        class: o.text === decision.chosen ? 'is-chosen' : '',
      }, [
        h('span', { class: 'cert-mark' }, [o.text === decision.chosen ? '◆' : '○']),
        h('span', null, [o.text]),
        o.weight && o.weight !== 1 ? h('span', { class: 'small muted' }, [` · weight ${o.weight}`]) : null,
      ]))
    ),
    h('hr', { class: 'hr' }),
    h('div', { class: 'cert-chosen' }, [
      h('div', { class: 'label' }, ['Chosen']),
      h('div', { class: 'cert-chosen-big' }, [decision.chosen]),
    ]),
    h('div', { class: 'small muted', style: { marginTop: '6px' } }, [
      decision.stakes === 'high' ? 'high-stakes mode · NIST-anchored' : 'casual mode',
    ]),
    buildProvenance(decision.provenance),
    prior ? h('div', { class: 'panel-raised', style: { marginTop: '16px' } }, [
      h('div', { class: 'label' }, ['Previous draw (re-rolled)']),
      h('p', { class: 'muted small' }, [
        `${humanDate(prior.drawn_at)} — was ${prior.chosen}. Re-roll honesty: the previous draw remains in the archive.`,
      ]),
    ]) : null,
    h('div', { class: 'row center', style: { marginTop: '20px', gap: '12px' } }, [
      h('button', { class: 'btn', onclick: () => saveDecision(decision, prior) }, ['Save to archive']),
      h('button', { class: 'btn', onclick: () => exportCertificate(decision) }, ['Export as image']),
      h('button', { class: 'btn btn-ghost', onclick: () => { _last = null; _prior = null; render(rootEl); } }, ['Clear']),
    ]),
  ];
  return h('div', { class: 'cert reveal' }, lines);
}

async function saveDecision(decision, prior) {
  if (!_ctx?.archive) return;
  const stamp = fileSafeISO(new Date(decision.drawn_at));
  const rel = `archive/decider/${stamp}__decision_${decision.id}.json`;
  const body = {
    human_summary: `Decision: "${decision.question}" → ${decision.chosen} (${decision.provenance.source_id})`,
    type: 'decider-decision',
    ...decision,
    rerolled_from: prior ? { id: prior.id, chosen: prior.chosen, drawn_at: prior.drawn_at } : null,
  };
  try {
    await _ctx.archive.writeJSON(rel, body);
    toast(`Saved → ${rel}`, 'success');
    if (prior) {
      const priorRel = `archive/decider/${fileSafeISO(new Date(prior.drawn_at))}__decision_${prior.id}.json`;
      await _ctx.archive.writeJSON(priorRel, {
        human_summary: `Decision: "${prior.question}" → ${prior.chosen} (re-rolled)`,
        type: 'decider-decision',
        ...prior,
        rerolled_to: { id: decision.id, chosen: decision.chosen, drawn_at: decision.drawn_at },
      });
    }
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}
