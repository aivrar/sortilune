/**
 * The Constraint chamber.
 * Single-button reveal: optionally pick a category, draw a constraint from
 * its library via physical entropy. Accept, pass, or close.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { humanDate, fileSafeISO } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';

const meta = CHAMBER_BY_ID['constraint'];
export const id = 'constraint';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

const CATEGORIES = [
  { id: 'creative',   label: 'Creative',   desc: 'Apply a discipline to your making.' },
  { id: 'behavioral', label: 'Behavioral', desc: 'A small move different from usual.' },
  { id: 'perceptual', label: 'Perceptual', desc: 'Something to notice, count, or watch.' },
  { id: 'linguistic', label: 'Linguistic', desc: 'A constraint on language and speech.' },
  { id: 'whimsical',  label: 'Whimsical',  desc: 'Slower, stranger, quieter.' },
];

let _ctx = null;
let _enabled = new Set(CATEGORIES.map((c) => c.id));
let _pickedCategory = 'any';
let _last = null;
let _drawing = false;
let _libraryCache = {};

export async function mount(rootEl, ctx) {
  _ctx = ctx;
  render(rootEl);
}

export function unmount() {
  _ctx = null;
}

async function loadLibrary(catId) {
  if (_libraryCache[catId]) return _libraryCache[catId];
  try {
    const mod = await import(`./libraries/${catId}.json`);
    const arr = mod.default || mod;
    _libraryCache[catId] = arr;
    return arr;
  } catch (e) {
    console.error(`failed to load ${catId} library`, e);
    return [];
  }
}

function render(rootEl) {
  clear(rootEl);
  const frame = h('div', { class: 'chamber-frame reveal' }, [
    h('div', { class: 'chamber-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 04/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
    ]),

    h('details', { class: 'chamber-intro', open: true }, [
      h('summary', null, ['What is the Constraint?']),
      h('div', { class: 'chamber-intro-body' }, [
        h('p', null, [
          h('strong', null, ['A small discipline drawn at random for the day.']),
          ' Inspired by Brian Eno and Peter Schmidt’s 1975 ',
          h('em', null, ['Oblique Strategies']),
          ' — a deck of cards they made to break creative deadlocks. The Constraint chamber draws one of ~250 short instructions from physical randomness and offers it as a discipline for the next while.',
        ]),
        h('p', { class: 'muted small' }, [
          'The point: perturb the day with something you wouldn’t have chosen yourself. Useful as a creative kick, a tiny self-experiment, or just a way to make a familiar day strange.',
        ]),
        h('h4', null, ['The five categories']),
        h('ul', null, [
          h('li', null, [h('strong', null, ['Creative']), ' — for making things. ', h('em', { class: 'muted' }, ['"Work in only two colors today."'])]),
          h('li', null, [h('strong', null, ['Behavioral']), ' — small actions. ', h('em', { class: 'muted' }, ['"Take a different route to a familiar place."'])]),
          h('li', null, [h('strong', null, ['Perceptual']), ' — what to notice. ', h('em', { class: 'muted' }, ['"Today, count how many things are blue."'])]),
          h('li', null, [h('strong', null, ['Linguistic']), ' — speech and writing. ', h('em', { class: 'muted' }, ['"Don’t use the word ‘I’ in any message you send."'])]),
          h('li', null, [h('strong', null, ['Whimsical']), ' — slower, stranger. ', h('em', { class: 'muted' }, ['"Sit in a chair you don’t usually sit in."'])]),
        ]),
        h('h4', null, ['How to use']),
        h('ol', null, [
          h('li', null, ['Below, pick a category (or "Any enabled" to let entropy choose) and toggle off any categories you don’t want drawn from.']),
          h('li', null, ['Click ', h('strong', null, ['Draw a constraint']), '.']),
          h('li', null, ['When the result appears: ', h('strong', null, ['Accept and archive']), ' saves it to the archive with today’s date; ', h('strong', null, ['Pass']), ' draws another (both are saved so the record stays honest); ', h('strong', null, ['Just close']), ' discards it.']),
        ]),
      ]),
    ]),

    h('section', { class: 'constraint-categories panel' }, [
      h('div', { class: 'label' }, ['Category']),
      h('div', { class: 'category-grid' },
        [{ id: 'any', label: 'Any enabled', desc: 'Draw from any enabled category.' }, ...CATEGORIES].map((c) =>
          h('button', {
            class: 'category-pill',
            'aria-current': c.id === _pickedCategory ? 'true' : 'false',
            onclick: () => { _pickedCategory = c.id; render(rootEl); },
          }, [
            h('span', { class: 'cat-label' }, [c.label]),
            h('span', { class: 'cat-desc small muted' }, [c.desc]),
            c.id !== 'any' ? h('label', {
              class: 'cat-enable',
              onclick: (e) => e.stopPropagation(),
            }, [
              h('input', {
                type: 'checkbox',
                checked: _enabled.has(c.id) ? true : null,
                onchange: (e) => {
                  if (e.target.checked) _enabled.add(c.id); else _enabled.delete(c.id);
                  render(rootEl);
                },
              }),
              h('span', { class: 'small muted' }, ['enabled']),
            ]) : null,
          ])
        )
      ),
    ]),

    h('div', { class: 'center', style: { margin: '40px 0' } }, [
      h('button', {
        class: 'btn btn-primary btn-big',
        onclick: () => draw(rootEl),
        disabled: _drawing,
      }, [_drawing ? 'drawing…' : (_last ? 'Draw another' : 'Draw a constraint')]),
    ]),

    _last && !_drawing ? buildResultPanel(_last, rootEl) : null,
  ]);
  rootEl.appendChild(frame);
}

async function draw(rootEl) {
  if (_drawing) return;
  _drawing = true;
  render(rootEl);

  try {
    let categoryId = _pickedCategory;
    if (categoryId === 'any') {
      const pool = [..._enabled];
      if (pool.length === 0) throw new Error('No categories enabled');
      const catPick = await _ctx.entropy.request({ kind: 'integer', range: [0, pool.length - 1], source: 'preferred' });
      categoryId = pool[catPick.value];
    }
    const lib = await loadLibrary(categoryId);
    if (!lib.length) throw new Error(`No items in ${categoryId} library`);
    const pick = await _ctx.entropy.request({ kind: 'integer', range: [0, lib.length - 1], source: 'preferred' });
    const constraint = lib[pick.value];
    _last = {
      category: categoryId,
      text: constraint,
      provenance: pick.provenance,
      drawn_at: new Date().toISOString(),
    };
    _last.id = (await sha256Hex(_last.text + _last.drawn_at)).slice(0, 10);
  } catch (e) {
    _last = { error: String(e?.message || e) };
  }
  _drawing = false;
  if (!_ctx) return;
  render(rootEl);
}

function buildResultPanel(r, rootEl) {
  if (r.error) {
    return h('div', {
      class: 'panel constraint-error',
      role: 'alert',
      style: { color: 'var(--danger)' },
    }, [r.error]);
  }
  return h('div', { class: 'constraint-result panel reveal stack-4' }, [
    h('div', { class: 'small muted center-x' }, [
      h('span', { class: 'badge badge-accent' }, [r.category]),
      h('span', null, [` · drawn at ${humanDate(r.drawn_at)}`]),
    ]),
    h('blockquote', { class: 'constraint-text' }, [r.text]),
    buildProvenance(r.provenance),
    h('div', { class: 'row center', style: { gap: '12px' } }, [
      h('button', { class: 'btn btn-primary', onclick: () => accept(r) }, ['Accept and archive']),
      h('button', { class: 'btn', onclick: () => pass(r, rootEl) }, ['Pass (archive and draw another)']),
      h('button', { class: 'btn btn-ghost', onclick: () => { _last = null; render(rootEl); } }, ['Just close']),
    ]),
  ]);
}

async function accept(r) {
  if (!_ctx?.archive) { toast('Archive not available', 'danger'); return; }
  try {
    const rel = await writeConstraint(r, { accepted: true, passed: false });
    toast(`Saved → ${rel}`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}

async function pass(r, rootEl) {
  if (!_ctx?.archive) { toast('Archive not available; pass was not recorded', 'danger'); return; }
  try {
    await writeConstraint(r, { accepted: false, passed: true });
    toast('Passed constraint archived.', 'success');
  } catch (e) {
    toast(`Could not archive the pass: ${e.message || e}`, 'danger');
    return;
  }
  await draw(rootEl);
}

async function writeConstraint(r, disposition) {
  const stamp = fileSafeISO(new Date(r.drawn_at));
  const rel = `archive/constraint/${stamp}__constraint_${r.id}.json`;
  const verb = disposition.passed ? 'passed' : 'accepted';
  await _ctx.archive.writeJSON(rel, {
    human_summary: `Constraint ${verb} (${r.category}): "${r.text}"`,
    type: 'constraint',
    ...r,
    ...disposition,
    disposition_at: new Date().toISOString(),
  });
  return rel;
}
