/**
 * Name picker: paste a list, get one or more winners.
 */

import { h, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import {
  buildLotteryResult, buildPresetControl, ceremoniously, createLotteryActions, presetKey, presetReference, settleAfter, toast,
} from './_shared.js';

export const id = 'name-picker';
export const label = 'Names';

let stopActive = null;

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;
  const presets = opts.presets || [];

  let names = ['Ada', 'Carl', 'Erin', 'Hua', 'Iliya', 'Marta', 'Noor', 'Riku'];
  let winnerCount = 1;
  let last = null;
  let picking = false;
  let activePreset = null;
  const actions = createLotteryActions({
    ctx, type: 'name-picker', ceremony, render, current: () => last, isRunning: () => picking,
  });
  stopActive = () => actions.stop();

  function render() {
    if (!actions.active) return;
    clear(rootEl);
    rootEl.appendChild(h('div', { class: `lottery-picker name-picker stack-5${last && !picking ? ' has-result' : ''}` }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['Paste a list of names. Get N winners drawn by physical randomness.']),
      ]),
      buildPresetControl(presets, presetKey(activePreset), (preset) => {
        activePreset = preset;
        if (preset) names = preset.items.slice();
        render();
      }, picking || actions.busy),
      h('div', { class: 'row', style: { gap: '24px', alignItems: 'flex-start' } }, [
        h('label', { class: 'stack-1', style: { flex: '1' } }, [
          h('span', { class: 'label' }, ['Names (one per line)']),
          h('textarea', {
            class: 'textarea', rows: 8,
            disabled: picking || actions.busy,
            oninput: (e) => { names = parseList(e.target.value); activePreset = null; },
            value: names.join('\n'),
          }),
        ]),
        h('label', { class: 'stack-1', style: { width: '110px' } }, [
          h('span', { class: 'label' }, ['Winners']),
          h('input', { type: 'number', class: 'input', min: 1, max: 50, value: String(winnerCount),
            disabled: picking || actions.busy,
            oninput: (e) => { winnerCount = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)); } }),
        ]),
      ]),
      h('div', { class: 'center' }, [h('button', {
        class: 'btn btn-ghost', type: 'button', disabled: picking || actions.busy || names.length < 1,
        onclick: async () => {
          try {
            const saved = await ctx.packs.exportStarter({
              kind: 'lottery-presets', name: 'Name list',
              content: { presets: [{ id: 'name-list', name: 'Name list', tool: 'name-picker', items: names.slice() }] },
            });
            if (saved) toast('Starter pack exported.', 'success');
          } catch (error) { toast(`Starter export failed: ${error.message || error}`, 'danger'); }
        },
      }, ['Export starter pack'])]),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doPick(),
          disabled: picking || actions.busy,
        }, [picking ? 'Picking…' : (last ? 'Apply changes & pick' : 'Pick')]),
      ]),
      last && !picking ? buildResultPanel(last) : null,
    ]));
  }

  async function doPick(repeatRequest = null) {
    if (picking || actions.busy) return;
    const request = repeatRequest
      ? { names: repeatRequest.names.slice(), winnerCount: repeatRequest.winnerCount, preset: repeatRequest.preset || null }
      : { names: names.slice(), winnerCount, preset: activePreset ? structuredClone(activePreset) : null };
    if (request.names.length < 1) { last = { error: 'Need at least 1 name' }; render(); return; }
    const k = Math.min(request.winnerCount, request.names.length);
    picking = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'permutation', choices: request.names, source: 'preferred' })
      );
      if (!actions.active) return;
      const winners = result.value.slice(0, k);
      last = {
        names: request.names,
        winners,
        winnerCount: k,
        request,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
        ...(request.preset ? { pack_reference: presetReference(ctx, request.preset) } : {}),
      };
      onPushRecent({
        type: 'name-picker',
        summary: `picked ${k} of ${request.names.length} → ${winners.slice(0, 3).join(', ')}${k > 3 ? '…' : ''}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      if (!actions.active) return;
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    if (!actions.active) return;
    picking = false;
    render();
  }

  function buildResultPanel(r) {
    const receipt = r.error ? null : receiptFor(r);
    return buildLotteryResult({
      label: 'Name pick',
      result: r,
      content: r.error ? [] : [
        h('h3', { class: 'amber center-x', style: { textAlign: 'center' } }, [
          r.winnerCount === 1 ? 'Winner' : `Winners (${r.winnerCount})`,
        ]),
        h('ol', { class: 'name-winners' }, r.winners.map((name) => h('li', null, [String(name)]))),
      ],
      meta: r.error ? '' : `From ${r.names.length} names · drawn at ${humanDate(r.drawn_at)}`,
      busyAction: actions.busyAction,
      ceremony,
      receipt,
      onSave: () => actions.save(r, {
        human_summary: `Picked ${r.winnerCount} of ${r.names.length}: ${r.winners.join(', ')}`,
        names: r.names, winners: r.winners, winnerCount: r.winnerCount,
        drawn_at: r.drawn_at, provenance: r.provenance,
      }),
      onExport: () => actions.export(receiptFor(r)),
      onRepeat: () => doPick(r.request),
      onClear: () => {
        if (picking || actions.busy) return;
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
  return { type: 'name-picker', summary: `Winners: ${r.winners.join(', ')}`, drawn_at: r.drawn_at, provenance: r.provenance };
}

function parseList(text) {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 1000);
}
