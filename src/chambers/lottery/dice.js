/**
 * Dice. N dice with M sides each. Default 2d6.
 * Rendered as monochrome SVG faces (with proper pip layout for d6, numeric otherwise).
 */

import { h, svg, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { ceremoniously, settleAfter, buildProvenance, saveLotteryItem, receiptButton } from './_shared.js';

export const id = 'dice';
export const label = 'Dice';

const SIDE_OPTIONS = [4, 6, 8, 10, 12, 20, 100];

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;

  let count = 2;
  let sides = 6;
  let last = null;
  let rolling = false;

  function render() {
    clear(rootEl);
    rootEl.appendChild(h('div', { class: 'lottery-picker dice-picker stack-5' }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, [`${count}d${sides} · roll N dice of M sides; entropy gives each face.`]),
      ]),
      h('div', { class: 'dice-controls row center', style: { gap: '24px' } }, [
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Dice']),
          h('input', { type: 'number', class: 'input', min: 1, max: 20, value: String(count), style: { width: '88px' }, oninput: (e) => { count = clamp(parseInt(e.target.value, 10) || 1, 1, 20); render(); } }),
        ]),
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Sides']),
          h('select', { class: 'select', style: { width: '110px' }, onchange: (e) => { sides = parseInt(e.target.value, 10); render(); } },
            SIDE_OPTIONS.map((s) => h('option', { value: String(s), selected: s === sides ? true : null }, [`d${s}`]))
          ),
        ]),
      ]),
      h('div', { class: 'dice-stage' + (rolling ? ' rolling' : '') },
        last && last.values ? last.values.map((v) => dieFace(v, sides)) : Array.from({ length: count }, () => dieFace(null, sides))
      ),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doRoll(),
          disabled: rolling,
        }, [rolling ? 'rolling…' : (last ? 'Roll again' : 'Roll')]),
      ]),
      last && !rolling ? h('div', { class: 'lottery-result' }, [buildResultPanel(last)]) : null,
    ]));
  }

  async function doRoll() {
    if (rolling) return;
    rolling = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'integer', range: [1, sides], count, source: 'preferred' })
      );
      const values = Array.isArray(result.value) ? result.value : [result.value];
      const sum = values.reduce((a, b) => a + b, 0);
      last = { values, sum, sides, count, provenance: result.provenance, drawn_at: new Date().toISOString() };
      onPushRecent({
        type: 'dice',
        summary: `${count}d${sides} → ${values.join(', ')} (Σ ${sum})`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    rolling = false;
    render();
  }

  function buildResultPanel(r) {
    if (r.error) {
      return h('div', { class: 'panel reveal' }, [
        h('h3', { class: 'amber' }, ['could not roll']),
        h('p', { class: 'muted' }, [r.error]),
      ]);
    }
    return h('div', { class: 'panel reveal stack-4' }, [
      h('div', { class: 'dice-result-row center' }, [
        h('div', { class: 'dice-values mono' }, [r.values.join(' · ')]),
        h('div', { class: 'dice-sum' }, [`Σ ${r.sum}`]),
      ]),
      h('p', { class: 'muted center-x' }, [`drawn at ${humanDate(r.drawn_at)}`]),
      buildProvenance(r.provenance),
      h('div', { class: 'row center' }, [
        h('button', { class: 'btn', onclick: () => save(r) }, ['Save to archive']),
        receiptButton(ceremony, { type: 'dice', summary: `${r.count}d${r.sides}: ${r.values.join(', ')} (sum ${r.sum})`, drawn_at: r.drawn_at, provenance: r.provenance }),
      ]),
    ]);
  }

  async function save(r) {
    await saveLotteryItem(ctx, 'dice', {
      human_summary: `${r.count}d${r.sides}: ${r.values.join(', ')} (sum ${r.sum})`,
      count: r.count,
      sides: r.sides,
      values: r.values,
      sum: r.sum,
      drawn_at: r.drawn_at,
      provenance: r.provenance,
    });
  }

  render();
}

export function unmount() { /* */ }

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function dieFace(value, sides) {
  const s = `fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`;
  // d6 uses pip layout, others use numeric
  if (sides === 6 && value != null && value >= 1 && value <= 6) {
    return svg(d6Face(value, s));
  }
  if (value == null) {
    return svg(`<svg viewBox="0 0 80 80" ${s} class="die"><rect x="6" y="6" width="68" height="68" rx="10"/><text x="40" y="50" text-anchor="middle" font-size="28" fill="currentColor" stroke="none">?</text></svg>`);
  }
  return svg(`<svg viewBox="0 0 80 80" ${s} class="die"><rect x="6" y="6" width="68" height="68" rx="10"/><text x="40" y="50" text-anchor="middle" font-size="${value > 99 ? 22 : 28}" fill="currentColor" stroke="none">${value}</text></svg>`);
}

function d6Face(v, s) {
  const pipPositions = {
    1: [[40, 40]],
    2: [[24, 24], [56, 56]],
    3: [[24, 24], [40, 40], [56, 56]],
    4: [[24, 24], [56, 24], [24, 56], [56, 56]],
    5: [[24, 24], [56, 24], [40, 40], [24, 56], [56, 56]],
    6: [[24, 22], [56, 22], [24, 40], [56, 40], [24, 58], [56, 58]],
  };
  const pips = pipPositions[v].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5" fill="currentColor" stroke="none"/>`).join('');
  return `<svg viewBox="0 0 80 80" ${s} class="die"><rect x="6" y="6" width="68" height="68" rx="10"/>${pips}</svg>`;
}
