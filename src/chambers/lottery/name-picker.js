/**
 * Name picker: paste a list, get one or more winners.
 */

import { h, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { ceremoniously, settleAfter, buildProvenance, saveLotteryItem, receiptButton } from './_shared.js';

export const id = 'name-picker';
export const label = 'Names';

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;

  let names = ['Ada', 'Carl', 'Erin', 'Hua', 'Iliya', 'Marta', 'Noor', 'Riku'];
  let winnerCount = 1;
  let last = null;
  let picking = false;

  function render() {
    clear(rootEl);
    rootEl.appendChild(h('div', { class: 'lottery-picker name-picker stack-5' }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['Paste a list of names. Get N winners drawn by physical randomness.']),
      ]),
      h('div', { class: 'row', style: { gap: '24px', alignItems: 'flex-start' } }, [
        h('label', { class: 'stack-1', style: { flex: '1' } }, [
          h('span', { class: 'label' }, ['Names (one per line)']),
          h('textarea', {
            class: 'textarea', rows: 8,
            oninput: (e) => { names = parseList(e.target.value); },
            value: names.join('\n'),
          }),
        ]),
        h('label', { class: 'stack-1', style: { width: '110px' } }, [
          h('span', { class: 'label' }, ['Winners']),
          h('input', { type: 'number', class: 'input', min: 1, max: 50, value: String(winnerCount),
            oninput: (e) => { winnerCount = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)); } }),
        ]),
      ]),
      h('div', { class: 'center' }, [
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => doPick(),
          disabled: picking,
        }, [picking ? 'picking…' : (last ? 'Pick again' : 'Pick')]),
      ]),
      last && !picking ? h('div', { class: 'lottery-result' }, [buildResultPanel(last)]) : null,
    ]));
  }

  async function doPick() {
    if (picking) return;
    if (names.length < 1) { last = { error: 'Need at least 1 name' }; render(); return; }
    const k = Math.min(winnerCount, names.length);
    picking = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'permutation', choices: names, source: 'preferred' })
      );
      const winners = result.value.slice(0, k);
      last = {
        names: names.slice(),
        winners,
        winnerCount: k,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
      };
      onPushRecent({
        type: 'name-picker',
        summary: `picked ${k} of ${names.length} → ${winners.slice(0, 3).join(', ')}${k > 3 ? '…' : ''}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    picking = false;
    render();
  }

  function buildResultPanel(r) {
    if (r.error) {
      return h('div', { class: 'panel reveal' }, [
        h('h3', { class: 'amber' }, ['could not pick']),
        h('p', { class: 'muted' }, [r.error]),
      ]);
    }
    return h('div', { class: 'panel reveal stack-4' }, [
      h('h3', { class: 'amber center-x', style: { textAlign: 'center' } }, [
        r.winnerCount === 1 ? 'Winner' : `Winners (${r.winnerCount})`,
      ]),
      h('ol', { class: 'name-winners' }, r.winners.map((n) => h('li', null, [String(n)]))),
      h('p', { class: 'muted center-x' }, [`from ${r.names.length} names · drawn at ${humanDate(r.drawn_at)}`]),
      buildProvenance(r.provenance),
      h('div', { class: 'row center' }, [
        h('button', { class: 'btn', onclick: () => save(r) }, ['Save to archive']),
        receiptButton(ceremony, { type: 'name-picker', summary: `Winners: ${r.winners.join(', ')}`, drawn_at: r.drawn_at, provenance: r.provenance }),
      ]),
    ]);
  }

  async function save(r) {
    await saveLotteryItem(ctx, 'name-picker', {
      human_summary: `Picked ${r.winnerCount} of ${r.names.length}: ${r.winners.join(', ')}`,
      names: r.names, winners: r.winners, winnerCount: r.winnerCount,
      drawn_at: r.drawn_at, provenance: r.provenance,
    });
  }

  render();
}

export function unmount() { /* */ }

function parseList(text) {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 1000);
}
