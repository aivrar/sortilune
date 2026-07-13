/**
 * Coin flip. Two outcomes: heads / tails.
 * Heads visual: stylized sun (8-rayed starburst).
 * Tails visual: crescent moon.
 */

import { h, svg, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import {
  buildLotteryResult, buildPresetControl, ceremoniously, createLotteryActions, presetKey, presetReference, settleAfter,
} from './_shared.js';

export const id = 'coin';
export const label = 'Coin';

let stopActive = null;

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;
  const presets = opts.presets || [];

  let last = null;
  let flipping = false;
  let activePreset = null;
  const actions = createLotteryActions({
    ctx, type: 'coin', ceremony, render, current: () => last, isRunning: () => flipping,
  });
  stopActive = () => actions.stop();

  function render() {
    if (!actions.active) return;
    clear(rootEl);
    const stage = h('div', { class: 'coin-stage' }, [coinFace(last ? last.side : 'unknown')]);
    if (flipping) stage.classList.add('flipping');

    const action = h('button', {
      class: 'btn btn-primary btn-big',
      onclick: () => doFlip(),
      disabled: flipping || actions.busy,
    }, [flipping ? 'Flipping…' : 'Flip']);

    rootEl.appendChild(h('div', { class: `lottery-picker coin-picker stack-5${last && !flipping ? ' has-result' : ''}` }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['One bit drawn from the universe. Heads or tails.']),
      ]),
      buildPresetControl(presets, presetKey(activePreset), (preset) => {
        activePreset = preset;
        render();
      }, flipping || actions.busy),
      stage,
      !last ? h('div', { class: 'center' }, [action]) : null,
      last && !flipping ? buildResultPanel(last) : null,
    ]));
  }

  async function doFlip(repeatPreset = undefined) {
    if (flipping || actions.busy) return;
    flipping = true;
    render();
    try {
      const result = await ceremoniously(ceremony, () =>
        ctx.entropy.request({ kind: 'integer', range: [0, 1], source: 'preferred' })
      );
      if (!actions.active) return;
      const side = result.value === 0 ? 'heads' : 'tails';
      const preset = repeatPreset === undefined ? activePreset : repeatPreset;
      const sideLabel = preset ? (side === 'heads' ? preset.heads : preset.tails) : side;
      last = {
        side,
        side_label: sideLabel,
        preset: preset ? structuredClone(preset) : null,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
        ...(preset ? { pack_reference: presetReference(ctx, preset) } : {}),
      };
      onPushRecent({
        type: 'coin',
        summary: `${sideLabel} · ${result.provenance.source_id}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      if (!actions.active) return;
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    if (!actions.active) return;
    flipping = false;
    render();
  }

  function buildResultPanel(r) {
    const receipt = r.error ? null : receiptFor(r);
    return buildLotteryResult({
      label: 'Coin flip',
      result: r,
      content: r.error ? [] : [h('h2', { class: 'coin-result-big' }, [r.side_label || r.side])],
      meta: r.error ? '' : `Drawn at ${humanDate(r.drawn_at)}`,
      busyAction: actions.busyAction,
      ceremony,
      receipt,
      onSave: () => actions.save(r, {
        human_summary: `Coin flip: ${r.side_label || r.side}`,
        side: r.side, label: r.side_label || r.side, drawn_at: r.drawn_at, provenance: r.provenance,
      }),
      onExport: () => actions.export(receiptFor(r)),
      onRepeat: () => doFlip(r.preset),
      onClear: () => {
        if (flipping || actions.busy) return;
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
  return { type: 'coin', summary: `Coin flip: ${r.side_label || r.side}`, drawn_at: r.drawn_at, provenance: r.provenance };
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
