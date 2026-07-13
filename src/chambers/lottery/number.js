/**
 * Random number: give range, get value(s).
 */

import { h, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import {
  buildLotteryResult, buildPresetControl, ceremoniously, createLotteryActions, presetKey, presetReference, settleAfter,
} from './_shared.js';

export const id = 'number';
export const label = 'Number';

let stopActive = null;

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;
  const presets = opts.presets || [];

  let lo = 1;
  let hi = 100;
  let count = 1;
  let last = null;
  let drawing = false;
  let activePreset = null;
  const actions = createLotteryActions({
    ctx, type: 'number', ceremony, render, current: () => last, isRunning: () => drawing,
  });
  stopActive = () => actions.stop();

  function render() {
    if (!actions.active) return;
    clear(rootEl);
    rootEl.appendChild(h('div', { class: `lottery-picker number-picker stack-5${last && !drawing ? ' has-result' : ''}` }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['A number from the universe. Uniform across the range.']),
      ]),
      buildPresetControl(presets, presetKey(activePreset), (preset) => {
        activePreset = preset;
        if (preset) { lo = preset.minimum; hi = preset.maximum; }
        render();
      }, drawing || actions.busy),
      h('div', { class: 'number-controls row center', style: { gap: '20px' } }, [
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Min']),
          h('input', { type: 'number', class: 'input', value: String(lo), disabled: drawing || actions.busy, style: { width: '110px' }, oninput: (e) => { lo = parseInt(e.target.value, 10) || 0; activePreset = null; } }),
        ]),
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['Max']),
          h('input', { type: 'number', class: 'input', value: String(hi), disabled: drawing || actions.busy, style: { width: '110px' }, oninput: (e) => { hi = parseInt(e.target.value, 10) || 0; activePreset = null; } }),
        ]),
        h('label', { class: 'stack-1' }, [
          h('span', { class: 'label' }, ['How many']),
          h('input', { type: 'number', class: 'input', value: String(count), min: 1, max: 50, disabled: drawing || actions.busy, style: { width: '90px' }, oninput: (e) => { count = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)); } }),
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
          disabled: drawing || actions.busy,
        }, [drawing ? 'Drawing…' : (last ? 'Apply changes & draw' : 'Draw')]),
      ]),
      last && !drawing ? buildResultPanel(last) : null,
    ]));
  }

  async function doDraw(repeatRequest = null) {
    if (drawing || actions.busy) return;
    const request = repeatRequest
      ? { lo: repeatRequest.lo, hi: repeatRequest.hi, count: repeatRequest.count, preset: repeatRequest.preset || null }
      : { lo, hi, count, preset: activePreset ? structuredClone(activePreset) : null };
    if (request.hi < request.lo) { last = { error: 'max must be ≥ min' }; render(); return; }
    drawing = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'integer', range: [request.lo, request.hi], count: request.count, source: 'preferred' })
      );
      if (!actions.active) return;
      const values = Array.isArray(result.value) ? result.value : [result.value];
      last = {
        values, ...request, request, provenance: result.provenance, drawn_at: new Date().toISOString(),
        ...(request.preset ? { pack_reference: presetReference(ctx, request.preset) } : {}),
      };
      onPushRecent({
        type: 'number',
        summary: `[${request.lo},${request.hi}] → ${values.slice(0, 6).join(', ')}${values.length > 6 ? '…' : ''}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      if (!actions.active) return;
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    if (!actions.active) return;
    drawing = false;
    render();
  }

  function buildResultPanel(r) {
    const receipt = r.error ? null : receiptFor(r);
    return buildLotteryResult({
      label: 'Number draw',
      result: r,
      content: r.error ? [] : [h('div', { class: 'number-result mono center-x' }, [r.values.join(' · ')])],
      meta: r.error ? '' : `${r.count} number${r.count === 1 ? '' : 's'} in [${r.lo}, ${r.hi}] · drawn at ${humanDate(r.drawn_at)}`,
      busyAction: actions.busyAction,
      ceremony,
      receipt,
      onSave: () => actions.save(r, {
        human_summary: `${r.count} number${r.count === 1 ? '' : 's'} in [${r.lo}, ${r.hi}]: ${r.values.join(', ')}`,
        lo: r.lo, hi: r.hi, count: r.count, values: r.values,
        drawn_at: r.drawn_at, provenance: r.provenance,
      }),
      onExport: () => actions.export(receiptFor(r)),
      onRepeat: () => doDraw(r.request),
      onClear: () => {
        if (drawing || actions.busy) return;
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
  return { type: 'number', summary: `[${r.lo}, ${r.hi}] → ${r.values.join(', ')}`, drawn_at: r.drawn_at, provenance: r.provenance };
}
