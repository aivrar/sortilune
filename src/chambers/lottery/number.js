/**
 * Random number: give range, get value(s).
 */

import { h, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { ceremoniously, settleAfter, buildProvenance, saveLotteryItem, receiptButton } from './_shared.js';

export const id = 'number';
export const label = 'Number';

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;

  let lo = 1;
  let hi = 100;
  let count = 1;
  let last = null;
  let drawing = false;

  function render() {
    clear(rootEl);
    rootEl.appendChild(h('div', { class: 'lottery-picker number-picker stack-5' }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['A number from the universe. Uniform across the range.']),
      ]),
      h('div', { class: 'number-controls row center', style: { gap: '20px' } }, [
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Min']),
          h('input', { type: 'number', class: 'input', value: String(lo), style: { width: '110px' }, oninput: (e) => { lo = parseInt(e.target.value, 10) || 0; } }),
        ]),
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Max']),
          h('input', { type: 'number', class: 'input', value: String(hi), style: { width: '110px' }, oninput: (e) => { hi = parseInt(e.target.value, 10) || 0; } }),
        ]),
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['How many']),
          h('input', { type: 'number', class: 'input', value: String(count), min: 1, max: 50, style: { width: '90px' }, oninput: (e) => { count = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)); } }),
        ]),
      ]),
      h('div', { class: 'number-display center' }, [
        last && last.values
          ? h('div', { class: 'number-result mono' }, [last.values.join(' · ')])
          : h('div', { class: 'number-placeholder mono' }, ['—']),
      ]),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doDraw(),
          disabled: drawing,
        }, [drawing ? 'drawing…' : (last ? 'Draw again' : 'Draw')]),
      ]),
      last && !drawing ? h('div', { class: 'lottery-result' }, [buildResultPanel(last)]) : null,
    ]));
  }

  async function doDraw() {
    if (drawing) return;
    if (hi < lo) { last = { error: 'max must be ≥ min' }; render(); return; }
    drawing = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'integer', range: [lo, hi], count, source: 'preferred' })
      );
      const values = Array.isArray(result.value) ? result.value : [result.value];
      last = { values, lo, hi, count, provenance: result.provenance, drawn_at: new Date().toISOString() };
      onPushRecent({
        type: 'number',
        summary: `[${lo},${hi}] → ${values.slice(0, 6).join(', ')}${values.length > 6 ? '…' : ''}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    drawing = false;
    render();
  }

  function buildResultPanel(r) {
    if (r.error) {
      return h('div', { class: 'panel reveal' }, [
        h('h3', { class: 'amber' }, ['could not draw']),
        h('p', { class: 'muted' }, [r.error]),
      ]);
    }
    return h('div', { class: 'panel reveal stack-4' }, [
      h('p', { class: 'muted center-x' }, [`${r.count} number${r.count === 1 ? '' : 's'} in [${r.lo}, ${r.hi}] · drawn at ${humanDate(r.drawn_at)}`]),
      buildProvenance(r.provenance),
      h('div', { class: 'row center' }, [
        h('button', { class: 'btn', onclick: () => save(r) }, ['Save to archive']),
        receiptButton(ceremony, { type: 'number', summary: `[${r.lo}, ${r.hi}] → ${r.values.join(', ')}`, drawn_at: r.drawn_at, provenance: r.provenance }),
      ]),
    ]);
  }

  async function save(r) {
    await saveLotteryItem(ctx, 'number', {
      human_summary: `${r.count} number${r.count === 1 ? '' : 's'} in [${r.lo}, ${r.hi}]: ${r.values.join(', ')}`,
      lo: r.lo, hi: r.hi, count: r.count, values: r.values,
      drawn_at: r.drawn_at, provenance: r.provenance,
    });
  }

  render();
}

export function unmount() { /* */ }
