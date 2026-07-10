/**
 * Shuffle: take a list, return it in random order.
 */

import { h, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { ceremoniously, settleAfter, buildProvenance, saveLotteryItem, receiptButton } from './_shared.js';

export const id = 'shuffle';
export const label = 'Shuffle';

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;

  let items = ['ace', 'two', 'three', 'four', 'five'];
  let last = null;
  let shuffling = false;

  function render() {
    clear(rootEl);
    rootEl.appendChild(h('div', { class: 'lottery-picker shuffle-picker stack-5' }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['Paste a list (one per line). Get a new permutation.']),
      ]),
      h('label', { class: 'stack-1' }, [
        h('span', { class: 'label' }, ['Items (one per line)']),
        h('textarea', {
          class: 'textarea',
          rows: 8,
          oninput: (e) => { items = parseList(e.target.value); },
          value: items.join('\n'),
        }),
      ]),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doShuffle(),
          disabled: shuffling,
        }, [shuffling ? 'shuffling…' : (last ? 'Shuffle again' : 'Shuffle')]),
      ]),
      last && !shuffling ? h('div', { class: 'lottery-result' }, [buildResultPanel(last)]) : null,
    ]));
  }

  async function doShuffle() {
    if (shuffling) return;
    if (items.length < 2) { last = { error: 'Need at least 2 items' }; render(); return; }
    shuffling = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'permutation', choices: items, source: 'preferred' })
      );
      last = {
        before: items.slice(),
        after: result.value,
        count: items.length,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
      };
      onPushRecent({
        type: 'shuffle',
        summary: `shuffled ${items.length} items`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    shuffling = false;
    render();
  }

  function buildResultPanel(r) {
    if (r.error) {
      return h('div', { class: 'panel reveal' }, [
        h('h3', { class: 'amber' }, ['could not shuffle']),
        h('p', { class: 'muted' }, [r.error]),
      ]);
    }
    return h('div', { class: 'panel reveal stack-4' }, [
      h('h3', { class: 'amber center-x', style: { textAlign: 'center' } }, [`Shuffled · ${r.count} items`]),
      h('ol', { class: 'shuffle-result' }, r.after.map((it) => h('li', null, [String(it)]))),
      h('p', { class: 'muted center-x' }, [`drawn at ${humanDate(r.drawn_at)}`]),
      buildProvenance(r.provenance),
      h('div', { class: 'row center' }, [
        h('button', { class: 'btn', onclick: () => save(r) }, ['Save to archive']),
        receiptButton(ceremony, { type: 'shuffle', summary: `Shuffled ${r.count} items: ${r.after.slice(0, 8).join(', ')}`, drawn_at: r.drawn_at, provenance: r.provenance }),
      ]),
    ]);
  }

  async function save(r) {
    await saveLotteryItem(ctx, 'shuffle', {
      human_summary: `Shuffled ${r.count} items: ${r.after.slice(0, 5).join(', ')}${r.after.length > 5 ? '…' : ''}`,
      before: r.before, after: r.after, count: r.count,
      drawn_at: r.drawn_at, provenance: r.provenance,
    });
  }

  render();
}

export function unmount() { /* */ }

function parseList(text) {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 1000);
}
