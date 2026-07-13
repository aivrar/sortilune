/**
 * Dice. N dice with M sides each. Default 2d6.
 * Rendered as monochrome SVG faces (with proper pip layout for d6, numeric otherwise).
 */

import { h, svg, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import {
  buildLotteryResult, buildPresetControl, ceremoniously, createLotteryActions, presetKey, presetReference, settleAfter,
} from './_shared.js';

export const id = 'dice';
export const label = 'Dice';

const SIDE_OPTIONS = [4, 6, 8, 10, 12, 20, 100];
let stopActive = null;

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;
  const presets = opts.presets || [];

  let count = 2;
  let sides = 6;
  let last = null;
  let rolling = false;
  let activePreset = null;
  const actions = createLotteryActions({
    ctx, type: 'dice', ceremony, render, current: () => last, isRunning: () => rolling,
  });
  stopActive = () => actions.stop();

  function render() {
    if (!actions.active) return;
    clear(rootEl);
    const displaySides = last?.sides || sides;
    rootEl.appendChild(h('div', { class: `lottery-picker dice-picker stack-5${last && !rolling ? ' has-result' : ''}` }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, [`${count}d${sides} · roll N dice of M sides; entropy gives each face.`]),
      ]),
      buildPresetControl(presets, presetKey(activePreset), (preset) => {
        activePreset = preset;
        if (preset) { count = preset.count; sides = preset.sides; }
        render();
      }, rolling || actions.busy),
      h('div', { class: 'dice-controls row center', style: { gap: '24px' } }, [
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Dice']),
          h('input', { type: 'number', class: 'input', min: 1, max: 20, value: String(count), disabled: rolling || actions.busy, style: { width: '88px' }, oninput: (e) => { count = clamp(parseInt(e.target.value, 10) || 1, 1, 20); activePreset = null; render(); } }),
        ]),
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Sides']),
          h('select', { class: 'select', disabled: rolling || actions.busy, style: { width: '110px' }, onchange: (e) => { sides = parseInt(e.target.value, 10); activePreset = null; render(); } },
            [...new Set([...SIDE_OPTIONS, sides])].sort((a, b) => a - b).map((s) => h('option', { value: String(s), selected: s === sides ? true : null }, [`d${s}`]))
          ),
        ]),
      ]),
      h('div', { class: 'dice-stage' + (rolling ? ' rolling' : '') },
        last && last.values ? last.values.map((v) => dieFace(v, displaySides)) : Array.from({ length: count }, () => dieFace(null, sides))
      ),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doRoll(),
          disabled: rolling || actions.busy,
        }, [rolling ? 'Rolling…' : (last ? 'Apply changes & roll' : 'Roll')]),
      ]),
      last && !rolling ? buildResultPanel(last) : null,
    ]));
  }

  async function doRoll(repeatRequest = null) {
    if (rolling || actions.busy) return;
    const request = repeatRequest
      ? { count: repeatRequest.count, sides: repeatRequest.sides, preset: repeatRequest.preset || null }
      : { count, sides, preset: activePreset ? structuredClone(activePreset) : null };
    rolling = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'integer', range: [1, request.sides], count: request.count, source: 'preferred' })
      );
      if (!actions.active) return;
      const values = Array.isArray(result.value) ? result.value : [result.value];
      const sum = values.reduce((a, b) => a + b, 0);
      last = {
        values, sum, sides: request.sides, count: request.count, request,
        provenance: result.provenance, drawn_at: new Date().toISOString(),
        ...(request.preset ? { pack_reference: presetReference(ctx, request.preset) } : {}),
      };
      onPushRecent({
        type: 'dice',
        summary: `${request.count}d${request.sides} → ${values.join(', ')} (Σ ${sum})`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      if (!actions.active) return;
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    if (!actions.active) return;
    rolling = false;
    render();
  }

  function buildResultPanel(r) {
    const receipt = r.error ? null : receiptFor(r);
    return buildLotteryResult({
      label: 'Dice roll',
      result: r,
      content: r.error ? [] : [h('div', { class: 'dice-result-row center' }, [
        h('div', { class: 'dice-values mono' }, [r.values.join(' · ')]),
        h('div', { class: 'dice-sum' }, [`Σ ${r.sum}`]),
      ])],
      meta: r.error ? '' : `Drawn at ${humanDate(r.drawn_at)}`,
      busyAction: actions.busyAction,
      ceremony,
      receipt,
      onSave: () => actions.save(r, {
        human_summary: `${r.count}d${r.sides}: ${r.values.join(', ')} (sum ${r.sum})`,
        count: r.count, sides: r.sides, values: r.values, sum: r.sum,
        drawn_at: r.drawn_at, provenance: r.provenance,
      }),
      onExport: () => actions.export(receiptFor(r)),
      onRepeat: () => doRoll(r.request),
      onClear: () => {
        if (rolling || actions.busy) return;
        last = null;
        render();
      },
    });
  }

  render();
}

export function unmount() {
  stopActive?.();
  stopActive = null;
}

function receiptFor(r) {
  return { type: 'dice', summary: `${r.count}d${r.sides}: ${r.values.join(', ')} (sum ${r.sum})`, drawn_at: r.drawn_at, provenance: r.provenance };
}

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
