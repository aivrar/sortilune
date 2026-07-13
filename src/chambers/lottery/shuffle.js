/**
 * Shuffle: take a list, return it in random order.
 */

import { h, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import {
  buildLotteryResult, buildPresetControl, ceremoniously, createLotteryActions, presetKey, presetReference, settleAfter, toast,
} from './_shared.js';

export const id = 'shuffle';
export const label = 'Shuffle';

let stopActive = null;

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;
  const presets = opts.presets || [];

  let items = ['ace', 'two', 'three', 'four', 'five'];
  let last = null;
  let shuffling = false;
  let activePreset = null;
  const actions = createLotteryActions({
    ctx, type: 'shuffle', ceremony, render, current: () => last, isRunning: () => shuffling,
  });
  stopActive = () => actions.stop();

  function render() {
    if (!actions.active) return;
    clear(rootEl);
    rootEl.appendChild(h('div', { class: `lottery-picker shuffle-picker stack-5${last && !shuffling ? ' has-result' : ''}` }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['Paste a list (one per line). Get a new permutation.']),
      ]),
      buildPresetControl(presets, presetKey(activePreset), (preset) => {
        activePreset = preset;
        if (preset) items = preset.items.slice();
        render();
      }, shuffling || actions.busy),
      h('label', { class: 'stack-1' }, [
        h('span', { class: 'label' }, ['Items (one per line)']),
        h('textarea', {
          class: 'textarea',
          rows: 8,
          disabled: shuffling || actions.busy,
          oninput: (e) => { items = parseList(e.target.value); activePreset = null; },
          value: items.join('\n'),
        }),
      ]),
      h('div', { class: 'center' }, [h('button', {
        class: 'btn btn-ghost', type: 'button', disabled: shuffling || actions.busy || items.length < 2,
        onclick: async () => {
          try {
            const saved = await ctx.packs.exportStarter({
              kind: 'lottery-presets', name: 'Shuffle list',
              content: { presets: [{ id: 'shuffle-list', name: 'Shuffle list', tool: 'shuffle', items: items.slice() }] },
            });
            if (saved) toast('Starter pack exported.', 'success');
          } catch (error) { toast(`Starter export failed: ${error.message || error}`, 'danger'); }
        },
      }, ['Export starter pack'])]),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doShuffle(),
          disabled: shuffling || actions.busy,
        }, [shuffling ? 'Shuffling…' : (last ? 'Apply changes & shuffle' : 'Shuffle')]),
      ]),
      last && !shuffling ? buildResultPanel(last) : null,
    ]));
  }

  async function doShuffle(repeatRequest = null) {
    if (shuffling || actions.busy) return;
    const request = repeatRequest
      ? { items: repeatRequest.items.slice(), preset: repeatRequest.preset || null }
      : { items: items.slice(), preset: activePreset ? structuredClone(activePreset) : null };
    if (request.items.length < 2) { last = { error: 'Need at least 2 items' }; render(); return; }
    shuffling = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'permutation', choices: request.items, source: 'preferred' })
      );
      if (!actions.active) return;
      last = {
        before: request.items,
        after: result.value,
        count: request.items.length,
        request,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
        ...(request.preset ? { pack_reference: presetReference(ctx, request.preset) } : {}),
      };
      onPushRecent({
        type: 'shuffle',
        summary: `shuffled ${request.items.length} items`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      if (!actions.active) return;
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    if (!actions.active) return;
    shuffling = false;
    render();
  }

  function buildResultPanel(r) {
    const receipt = r.error ? null : receiptFor(r);
    return buildLotteryResult({
      label: 'Shuffle',
      result: r,
      content: r.error ? [] : [
        h('h3', { class: 'amber center-x', style: { textAlign: 'center' } }, [`Shuffled · ${r.count} items`]),
        h('ol', { class: 'shuffle-result' }, r.after.map((item) => h('li', null, [String(item)]))),
      ],
      meta: r.error ? '' : `Drawn at ${humanDate(r.drawn_at)}`,
      busyAction: actions.busyAction,
      ceremony,
      receipt,
      onSave: () => actions.save(r, {
        human_summary: `Shuffled ${r.count} items: ${r.after.slice(0, 5).join(', ')}${r.after.length > 5 ? '…' : ''}`,
        before: r.before, after: r.after, count: r.count,
        drawn_at: r.drawn_at, provenance: r.provenance,
      }),
      onExport: () => actions.export(receiptFor(r)),
      onRepeat: () => doShuffle(r.request),
      onClear: () => {
        if (shuffling || actions.busy) return;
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
  return { type: 'shuffle', summary: `Shuffled ${r.count} items: ${r.after.slice(0, 8).join(', ')}`, drawn_at: r.drawn_at, provenance: r.provenance };
}

function parseList(text) {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 1000);
}
