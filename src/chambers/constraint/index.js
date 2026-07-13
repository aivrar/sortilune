/**
 * The Constraint chamber.
 * Single-button reveal: optionally pick a category, draw a constraint from
 * its library via physical entropy. Accept, pass, or close.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { humanDate } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { ActionBar, ResultStage } from '../../ui/primitives.js';
import {
  dailyDerivedProvenance,
  readDailyRouteContext,
  relationsFromDailyRoute,
} from '../../features/today/route-context.js';

const meta = CHAMBER_BY_ID['constraint'];
export const id = 'constraint';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

let _ctx = null;
let _enabled = new Set();
let _pickedCategory = 'any';
let _last = null;
let _drawing = false;
let _settling = false;
let _libraryCache = {};
let _lifecycle = 0;
let _dailyResult = false;
let _libraries = [];
let _root = null;
let _unsubscribeContent = null;
let _route = null;

export async function mount(rootEl, ctx, route) {
  const lifecycle = ++_lifecycle;
  _ctx = ctx;
  _root = rootEl;
  _route = route;
  refreshLibraries(ctx.content.constraintLibraries());
  _unsubscribeContent?.();
  _unsubscribeContent = ctx.content.subscribe(() => {
    _libraryCache = {};
    refreshLibraries(ctx.content.constraintLibraries());
    if (_pickedCategory !== 'any' && !_libraries.some((library) => library.id === _pickedCategory)) _pickedCategory = 'any';
    if (_ctx === ctx && _root) render(_root);
  });
  const hydrated = await hydrateDailyConstraint(route);
  if (_ctx !== ctx || _lifecycle !== lifecycle) return;
  if (!hydrated && _dailyResult) {
    _dailyResult = false;
    _last = null;
  }
  render(rootEl);
}

export function unmount() {
  _lifecycle += 1;
  _ctx = null;
  _drawing = false;
  _settling = false;
  _unsubscribeContent?.();
  _unsubscribeContent = null;
  _root = null;
  _route = null;
}

function refreshLibraries(nextLibraries) {
  const previousIds = new Set(_libraries.map((library) => library.id));
  const nextIds = new Set(nextLibraries.map((library) => library.id));
  if (_enabled.size === 0) {
    _enabled = new Set(nextIds);
  } else {
    _enabled = new Set([
      ...[..._enabled].filter((id) => nextIds.has(id)),
      ...[...nextIds].filter((id) => !previousIds.has(id)),
    ]);
  }
  _libraries = nextLibraries;
}

async function loadLibrary(catId) {
  if (_libraryCache[catId]) return _libraryCache[catId];
  try {
    const definition = _libraries.find((library) => library.id === catId);
    if (!definition) throw new RangeError(`unknown constraint library: ${catId}`);
    const arr = await definition.load();
    _libraryCache[catId] = arr;
    return arr;
  } catch (e) {
    console.error(`failed to load ${catId} library`, e);
    return [];
  }
}

async function hydrateDailyConstraint(route) {
  const daily = readDailyRouteContext(route);
  if (!daily || daily.params.daily_stream !== 'constraint') return false;
  const category = daily.params.daily_category;
  const itemIndex = Number(daily.params.daily_item_index);
  if (!_libraries.some((candidate) => candidate.id === category && candidate.source.type === 'builtin') || !Number.isSafeInteger(itemIndex)) {
    throw new TypeError('Today Constraint handoff is invalid');
  }
  const library = await loadLibrary(category);
  if (itemIndex < 0 || itemIndex >= library.length) {
    throw new RangeError('Today Constraint item is outside the built-in library');
  }
  const raw = `${daily.dailyRecordId}:${category}:${itemIndex}`;
  const provenance = dailyDerivedProvenance(route, raw, 'Constraint');
  if (!provenance) throw new TypeError('Today Constraint provenance is incomplete');
  _pickedCategory = category;
  _dailyResult = true;
  _last = {
    category,
    text: library[itemIndex].text,
    item_id: library[itemIndex].id,
    category_label: _libraries.find((candidate) => candidate.id === category)?.label || category,
    provenance,
    drawn_at: provenance.fetched_at,
    request: { pickedCategory: category, enabled: [category] },
    id: (await sha256Hex(raw)).slice(0, 10),
    archive_relations: relationsFromDailyRoute(route),
  };
  return true;
}

function render(rootEl) {
  clear(rootEl);
  const busy = _drawing || _settling;
  const frame = h('div', { class: `chamber-frame constraint-frame reveal${_last ? ' has-result' : ''}` }, [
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
          h('li', null, ['When the result appears: ', h('strong', null, ['Accept & save']), ' writes it to the Archive; ', h('strong', null, ['Pass & repeat']), ' archives the pass before drawing another; ', h('strong', null, ['Clear']), ' dismisses it without saving.']),
        ]),
      ]),
    ]),

    h('section', { class: 'constraint-categories panel' }, [
      h('div', { class: 'label' }, ['Category']),
      h('div', { class: 'category-grid' },
        [{ id: 'any', label: 'Any enabled', description: 'Draw from any enabled category.' }, ..._libraries].map((c) =>
          h('button', {
            class: 'category-pill',
            'aria-current': c.id === _pickedCategory ? 'true' : 'false',
            disabled: busy,
            onclick: () => { _pickedCategory = c.id; render(rootEl); },
          }, [
            h('span', { class: 'cat-label' }, [c.label]),
            h('span', { class: 'cat-desc small muted' }, [c.description]),
            c.id !== 'any' ? h('label', {
              class: 'cat-enable',
              onclick: (e) => e.stopPropagation(),
            }, [
              h('input', {
                type: 'checkbox',
                checked: _enabled.has(c.id) ? true : null,
                disabled: busy,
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

    h('div', { class: 'center constraint-draw-action', style: { margin: '40px 0' } }, [
      h('button', {
        class: 'btn btn-primary btn-big',
        onclick: () => draw(rootEl),
        disabled: busy || Boolean(_last),
      }, [_drawing ? 'Drawing…' : (_last ? 'Clear result before a new draw' : 'Draw a constraint')]),
    ]),

    _drawing ? ResultStage({
      className: 'constraint-result constraint-loading',
      label: 'Drawing constraint',
      status: 'loading',
      children: [h('p', { class: 'muted center-x' }, ['Drawing a constraint…'])],
    }) : (_last ? buildResultPanel(_last, rootEl) : null),
  ]);
  rootEl.appendChild(frame);
}

async function draw(rootEl, repeatRequest = null) {
  if (_drawing || _settling) return;
  const ctx = _ctx;
  if (!ctx) return;
  const lifecycle = _lifecycle;
  const request = repeatRequest
    ? { pickedCategory: repeatRequest.pickedCategory, enabled: [...repeatRequest.enabled] }
    : { pickedCategory: _pickedCategory, enabled: [..._enabled] };
  _drawing = true;
  render(rootEl);

  try {
    let categoryId = request.pickedCategory;
    if (categoryId === 'any') {
      const pool = request.enabled;
      if (pool.length === 0) throw new Error('No categories enabled');
      const catPick = await ctx.entropy.request({ kind: 'integer', range: [0, pool.length - 1], source: 'preferred' });
      categoryId = pool[catPick.value];
    }
    const lib = await loadLibrary(categoryId);
    if (!lib.length) throw new Error(`No items in ${categoryId} library`);
    const pick = await ctx.entropy.request({ kind: 'integer', range: [0, lib.length - 1], source: 'preferred' });
    const constraint = lib[pick.value];
    const definition = _libraries.find((library) => library.id === categoryId);
    const packReference = definition?.source.type === 'pack'
      ? ctx.content.reference(definition.source, constraint.id, constraint)
      : undefined;
    const result = {
      category: categoryId,
      category_label: definition?.label || categoryId,
      text: constraint.text,
      item_id: constraint.id,
      provenance: pick.provenance,
      drawn_at: new Date().toISOString(),
      request,
      ...(packReference ? { pack_reference: packReference } : {}),
    };
    result.id = (await sha256Hex(result.text + result.drawn_at)).slice(0, 10);
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    _last = result;
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    _last = { error: String(e?.message || e), request };
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _drawing = false;
      render(rootEl);
    }
  }
}

function buildResultPanel(r, rootEl) {
  if (r.error) {
    return ResultStage({
      className: 'constraint-result constraint-error',
      label: 'Constraint draw error',
      status: 'error',
      children: [
        h('p', { role: 'alert' }, [r.error]),
        ActionBar({
          label: 'Constraint error actions',
          primary: [h('button', {
            class: 'btn btn-primary',
            disabled: _drawing || _settling,
            onclick: () => {
              _last = null;
              draw(rootEl, r.request);
            },
          }, ['Retry'])],
          secondary: [h('button', {
            class: 'btn',
            disabled: _drawing || _settling,
            onclick: () => clearResult(rootEl),
          }, ['Clear'])],
        }),
      ],
    });
  }
  const busy = _drawing || _settling;
  return ResultStage({
    className: 'constraint-result reveal',
    label: 'Drawn constraint',
    status: 'result',
    children: [
      h('div', { class: 'small muted center-x' }, [
        h('span', { class: 'badge badge-accent' }, [r.category_label || r.category]),
        h('span', null, [` · drawn at ${humanDate(r.drawn_at)}`]),
      ]),
      h('blockquote', { class: 'constraint-text' }, [r.text]),
      buildProvenance(r.provenance),
      ActionBar({
        label: 'Constraint result actions',
        primary: [h('button', {
          class: 'btn btn-primary',
          disabled: busy || Boolean(r.archived_disposition),
          onclick: () => accept(r, rootEl),
        }, [r.archived_disposition ? 'Saved' : (_settling ? 'Saving…' : 'Accept & save')])],
        secondary: [
          h('button', {
            class: 'btn',
            disabled: busy || Boolean(r.archived_disposition),
            onclick: () => pass(r, rootEl),
          }, [_settling ? 'Saving…' : 'Pass & repeat']),
          h('button', {
            class: 'btn btn-ghost',
            disabled: busy,
            onclick: () => clearResult(rootEl),
          }, ['Clear']),
        ],
      }),
    ],
  });
}

function clearResult(rootEl) {
  if (_drawing || _settling) return;
  _last = null;
  render(rootEl);
}

async function accept(r, rootEl) {
  if (_drawing || _settling || r.archived_disposition) return;
  const ctx = _ctx;
  if (!ctx?.archive) { toast('Archive not available', 'danger'); return; }
  const lifecycle = _lifecycle;
  _settling = true;
  render(rootEl);
  try {
    const rel = await writeConstraint(ctx, r, { accepted: true, passed: false });
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    r.archived_disposition = 'accepted';
    toast(`Saved → ${rel}`, 'success');
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    toast(`Save failed: ${e.message || e}`, 'danger');
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _settling = false;
      render(rootEl);
    }
  }
}

async function pass(r, rootEl) {
  if (_drawing || _settling || r.archived_disposition) return;
  const ctx = _ctx;
  if (!ctx?.archive) { toast('Archive not available; pass was not recorded', 'danger'); return; }
  const lifecycle = _lifecycle;
  _settling = true;
  render(rootEl);
  try {
    await writeConstraint(ctx, r, { accepted: false, passed: true });
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    toast('Passed constraint archived.', 'success');
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    toast(`Could not archive the pass: ${e.message || e}`, 'danger');
    _settling = false;
    render(rootEl);
    return;
  }
  _settling = false;
  _last = null;
  await draw(rootEl, r.request);
}

async function writeConstraint(ctx, r, disposition) {
  const verb = disposition.passed ? 'passed' : 'accepted';
  const {
    provenance,
    archived_disposition: _archivedDisposition,
    archive_relations: archiveRelations = [],
    pack_reference: packReference,
    ...result
  } = r;
  const saved = await ctx.archive.save({
    chamber: 'constraint',
    type: 'constraint',
    createdAt: r.drawn_at,
    summary: `Constraint ${verb} (${r.category}): "${r.text}"`,
    payload: { ...result, ...disposition, disposition_at: new Date().toISOString() },
    provenance,
    relations: ctx.projects.relations(_route, archiveRelations),
    pack: packReference,
  });
  return saved.path;
}
