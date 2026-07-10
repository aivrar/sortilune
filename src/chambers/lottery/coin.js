/**
 * Coin flip. Two outcomes: heads / tails.
 * Heads visual: stylized sun (8-rayed starburst).
 * Tails visual: crescent moon.
 */

import { h, svg, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { ceremoniously, settleAfter, buildProvenance, saveLotteryItem, receiptButton } from './_shared.js';

export const id = 'coin';
export const label = 'Coin';

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;

  let last = null;
  let flipping = false;

  function render() {
    clear(rootEl);
    const stage = h('div', { class: 'coin-stage' }, [coinFace(last ? last.side : 'unknown')]);
    if (flipping) stage.classList.add('flipping');

    const action = h('button', {
      class: 'btn btn-primary btn-big',
      onclick: () => doFlip(),
      disabled: flipping,
    }, [flipping ? 'flipping…' : (last ? 'Flip again' : 'Flip')]);

    const result = h('div', { class: 'lottery-result' });
    if (last && !flipping) {
      result.appendChild(buildResultPanel(last));
    }

    rootEl.appendChild(h('div', { class: 'lottery-picker coin-picker stack-5' }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['One bit drawn from the universe. Heads or tails.']),
      ]),
      stage,
      h('div', { class: 'center' }, [action]),
      result,
    ]));
  }

  async function doFlip() {
    if (flipping) return;
    flipping = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'integer', range: [0, 1], source: 'preferred' })
      );
      const side = result.value === 0 ? 'heads' : 'tails';
      last = {
        side,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
      };
      onPushRecent({
        type: 'coin',
        summary: `${side} · ${result.provenance.source_id}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    flipping = false;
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
      h('h2', { class: 'coin-result-big' }, [r.side]),
      h('p', { class: 'muted center-x' }, [`drawn at ${humanDate(r.drawn_at)}`]),
      buildProvenance(r.provenance),
      h('div', { class: 'row center', style: { gap: '12px' } }, [
        h('button', { class: 'btn', onclick: () => save(r) }, ['Save to archive']),
        receiptButton(ceremony, { type: 'coin', summary: `Coin flip: ${r.side}`, drawn_at: r.drawn_at, provenance: r.provenance }),
      ]),
    ]);
  }

  async function save(r) {
    const summary = `Coin flip: ${r.side}`;
    await saveLotteryItem(ctx, 'coin', {
      human_summary: summary,
      side: r.side,
      drawn_at: r.drawn_at,
      provenance: r.provenance,
    });
  }

  render();
}

export function unmount() {
  /* nothing to release */
}

function coinFace(face) {
  const s = `fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`;
  if (face === 'heads') {
    const rays = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const x1 = 80 + 28 * Math.cos(a);
      const y1 = 80 + 28 * Math.sin(a);
      const x2 = 80 + 52 * Math.cos(a);
      const y2 = 80 + 52 * Math.sin(a);
      rays.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
    }
    return svg(`<svg viewBox="0 0 160 160" ${s} class="coin coin-heads">
      <circle cx="80" cy="80" r="68"/>
      <circle cx="80" cy="80" r="14"/>
      ${rays.join('')}
    </svg>`);
  }
  if (face === 'tails') {
    return svg(`<svg viewBox="0 0 160 160" ${s} class="coin coin-tails">
      <circle cx="80" cy="80" r="68"/>
      <path d="M104 38 A48 48 0 1 0 104 122 A38 38 0 1 1 104 38 Z"/>
    </svg>`);
  }
  return svg(`<svg viewBox="0 0 160 160" ${s} class="coin coin-unknown">
    <circle cx="80" cy="80" r="68"/>
    <line x1="60" y1="80" x2="100" y2="80" stroke-dasharray="3 4"/>
  </svg>`);
}
