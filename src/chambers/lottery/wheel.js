/**
 * Wheel of options. SVG segments + rotation.
 */

import { h, svg, clear } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { settleAfter, buildProvenance, saveLotteryItem, receiptButton } from './_shared.js';

export const id = 'wheel';
export const label = 'Wheel';

export async function mount(rootEl, ctx, opts) {
  const ceremony = opts.ceremony;
  const onPushRecent = opts.onPushRecent;

  let items = ['North', 'South', 'East', 'West', 'Above', 'Below'];
  let last = null;
  let spinning = false;
  let rotation = 0;

  function render() {
    clear(rootEl);
    const wheelEl = wheelSVG(items, rotation, last?.winner);
    rootEl.appendChild(h('div', { class: 'lottery-picker wheel-picker stack-5' }, [
      h('div', { class: 'picker-intro center-x' }, [
        h('p', { class: 'muted' }, ['Enter options. The wheel lands on one.']),
      ]),
      h('label', { class: 'stack-1' }, [
        h('span', { class: 'label' }, ['Options (one per line)']),
        h('textarea', { class: 'textarea', rows: 5,
          oninput: (e) => { items = parseList(e.target.value); rotation = 0; last = null; render(); },
          value: items.join('\n') }),
      ]),
      h('div', { class: 'wheel-stage center' }, [wheelEl]),
      h('div', { class: 'center' }, [
        h('button', { class: 'btn btn-primary btn-big', onclick: () => doSpin(), disabled: spinning },
          [spinning ? 'spinning…' : (last ? 'Spin again' : 'Spin')]),
      ]),
      last && !spinning ? h('div', { class: 'lottery-result' }, [buildResultPanel(last)]) : null,
    ]));
  }

  async function doSpin() {
    if (spinning) return;
    if (items.length < 2) { last = { error: 'Need at least 2 options' }; render(); return; }
    spinning = true;
    try {
      // Resolve the winner first (so animation lands honestly on the entropy result).
      const result = await ctx.entropy.request({ kind: 'integer', range: [0, items.length - 1], source: 'preferred' });
      const winnerIdx = result.value;
      const segAngle = 360 / items.length;
      const previousRotation = rotation;
      const desiredAngle = (360 - (winnerIdx * segAngle + segAngle / 2)) % 360;
      const currentAngle = ((previousRotation % 360) + 360) % 360;
      const landingDelta = (desiredAngle - currentAngle + 360) % 360;
      const targetDeg = previousRotation + (360 * 4) + landingDelta;
      rotation = targetDeg;
      render();
      const duration = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 0
        : (ceremony === 'quick' ? 100 : 1800);
      animateWheel(rootEl, previousRotation, targetDeg, duration);
      await new Promise((r) => setTimeout(r, duration));
      last = {
        items: items.slice(),
        winner: items[winnerIdx],
        winnerIdx,
        provenance: result.provenance,
        drawn_at: new Date().toISOString(),
      };
      onPushRecent({
        type: 'wheel',
        summary: `wheel → ${last.winner}`,
        at: last.drawn_at,
        payload: last,
      });
    } catch (e) {
      last = { error: String(e?.message || e) };
    }
    await settleAfter(ceremony);
    spinning = false;
    render();
  }

  function buildResultPanel(r) {
    if (r.error) {
      return h('div', { class: 'panel reveal' }, [
        h('h3', { class: 'amber' }, ['could not spin']),
        h('p', { class: 'muted' }, [r.error]),
      ]);
    }
    return h('div', { class: 'panel reveal stack-4' }, [
      h('div', { class: 'wheel-winner center-x', style: { textAlign: 'center' } }, [
        h('div', { class: 'label' }, ['Landed on']),
        h('h2', { class: 'amber wheel-winner-big' }, [String(r.winner)]),
      ]),
      h('p', { class: 'muted center-x' }, [`from ${r.items.length} options · ${humanDate(r.drawn_at)}`]),
      buildProvenance(r.provenance),
      h('div', { class: 'row center' }, [
        h('button', { class: 'btn', onclick: () => save(r) }, ['Save to archive']),
        receiptButton(ceremony, { type: 'wheel', summary: `Wheel landed on: ${r.winner}`, drawn_at: r.drawn_at, provenance: r.provenance }),
      ]),
    ]);
  }

  async function save(r) {
    await saveLotteryItem(ctx, 'wheel', {
      human_summary: `Wheel landed on: ${r.winner} (of ${r.items.length})`,
      items: r.items, winner: r.winner, winnerIdx: r.winnerIdx,
      drawn_at: r.drawn_at, provenance: r.provenance,
    });
  }

  render();
}

function animateWheel(rootEl, from, to, duration) {
  const group = rootEl.querySelector('.wheel-svg g');
  if (!group) return;
  group.style.transition = 'none';
  group.style.transform = `rotate(${from}deg)`;
  if (duration === 0) {
    group.style.transform = `rotate(${to}deg)`;
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    group.style.transition = `transform ${duration}ms cubic-bezier(0.2, 0.95, 0.32, 1)`;
    group.style.transform = `rotate(${to}deg)`;
  }));
}

export function unmount() { /* */ }

function parseList(text) {
  return text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 100);
}

function wheelSVG(items, rotation, winner) {
  const n = Math.max(items.length, 1);
  const r = 130;
  const cx = 150;
  const cy = 150;
  const segAngle = 360 / n;
  const segs = [];
  for (let i = 0; i < n; i++) {
    const a0 = -90 + i * segAngle;
    const a1 = -90 + (i + 1) * segAngle;
    const x0 = cx + r * Math.cos(rad(a0));
    const y0 = cy + r * Math.sin(rad(a0));
    const x1 = cx + r * Math.cos(rad(a1));
    const y1 = cy + r * Math.sin(rad(a1));
    const large = segAngle > 180 ? 1 : 0;
    const dPath = `M${cx},${cy} L${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 ${large} 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z`;
    const isWin = winner != null && items[i] === winner;
    const fill = i % 2 === 0 ? 'var(--surface)' : 'var(--surface-raised)';
    segs.push(`<path d="${dPath}" fill="${fill}" stroke="var(--border-strong)" stroke-width="1"/>`);
    // label position
    const midA = -90 + i * segAngle + segAngle / 2;
    const lx = cx + (r * 0.65) * Math.cos(rad(midA));
    const ly = cy + (r * 0.65) * Math.sin(rad(midA));
    segs.push(`<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle"
      font-size="11" font-family="var(--font-sans)" fill="${isWin ? 'var(--accent)' : 'var(--text-primary)'}"
      transform="rotate(${midA + 90} ${lx.toFixed(1)} ${ly.toFixed(1)})">${escape(items[i])}</text>`);
  }
  return svg(`<svg viewBox="0 0 300 320" class="wheel-svg">
    <g style="transform-origin:${cx}px ${cy}px;transform:rotate(${rotation}deg);">
      <circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="none" stroke="var(--border)" stroke-width="1"/>
      ${segs.join('')}
      <circle cx="${cx}" cy="${cy}" r="14" fill="var(--bg)" stroke="var(--accent)" stroke-width="1.5"/>
    </g>
    <polygon points="${cx},6 ${cx - 10},22 ${cx + 10},22" fill="var(--accent)"/>
  </svg>`);
}

function rad(deg) { return deg * Math.PI / 180; }
function escape(s) { return String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])); }
