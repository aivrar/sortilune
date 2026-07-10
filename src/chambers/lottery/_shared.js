/**
 * Shared utilities for all Lottery pickers (and reused by Decider).
 * Standardizes ceremony timing, provenance rendering, archive writes, and
 * toast notifications.
 */

import { h } from '../../lib/dom.js';
import { fileSafeISO, humanDate, shortHash } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { toast } from '../../lib/notify.js';
import { exportLotteryReceipt } from './receipt.js';

export { toast };

export const CEREMONY = {
  quick:   { drawDelay: 100,  revealDelay: 0    },
  ritual:  { drawDelay: 1400, revealDelay: 600  },
  receipt: { drawDelay: 1400, revealDelay: 600  },
};

/** Slow down a draw to the requested ceremony timing.
 *  Runs drawFn and a delay in parallel; the longer wins. */
export async function ceremoniously(level, drawFn) {
  const t = reducedMotion() ? { drawDelay: 0 } : (CEREMONY[level] || CEREMONY.ritual);
  const result = await Promise.all([
    drawFn(),
    new Promise((r) => setTimeout(r, t.drawDelay)),
  ]);
  return result[0];
}

/** Wait the post-reveal beat. */
export function settleAfter(level) {
  const t = reducedMotion() ? { revealDelay: 0 } : (CEREMONY[level] || CEREMONY.ritual);
  return new Promise((r) => setTimeout(r, t.revealDelay));
}

function reducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Build a provenance block for any draw. */
export function buildProvenance(provenance) {
  if (!provenance) return h('div', { class: 'provenance' }, ['(no provenance)']);
  const rows = [
    pvRow('source', provenance.source_name),
    pvRow('flavor', provenance.flavor || '—'),
    pvRow('description', provenance.description, { wrap: true }),
    pvRow('fetched', provenance.fetched_at),
    pvRow('raw', shortHash(provenance.raw, 12), { mono: true }),
  ];
  if (provenance.signature) {
    rows.push(pvRow('signature', shortHash(provenance.signature, 12), { mono: true, sig: true }));
  }
  if (provenance.extra?.pulse_index) {
    rows.push(pvRow('pulse_index', `#${provenance.extra.pulse_index}`, { mono: true }));
  }
  if (provenance.extra?.pulse_uri) {
    rows.push(pvRow('verify', provenance.extra.pulse_uri, { mono: true, small: true }));
  }
  return h('div', { class: 'provenance' }, rows);
}

function pvRow(key, val, opts = {}) {
  return h('div', { class: 'pv-row' + (opts.wrap ? ' pv-wrap' : '') }, [
    h('span', { class: 'pv-key' }, [key]),
    h('span', { class: `pv-val ${opts.sig ? 'pv-sig' : ''} ${opts.small ? 'pv-small' : ''}` }, [String(val ?? '—')]),
  ]);
}

/** Make a short hash id from any payload. */
export async function shortId(payload) {
  const hex = await sha256Hex(typeof payload === 'string' ? payload : JSON.stringify(payload));
  return hex.slice(0, 8);
}

/** Save a lottery item to the archive. Returns the relative path. */
export async function saveLotteryItem(ctx, type, payload) {
  if (!ctx?.archive) {
    toast('Archive not available in this context.', 'danger');
    return null;
  }
  const drawnAt = payload.drawn_at || new Date().toISOString();
  const id = await shortId(payload);
  const stamp = fileSafeISO(new Date(drawnAt));
  const rel = `archive/lottery/${stamp}__${type}_${id}.json`;
  const body = {
    human_summary: payload.human_summary,
    type: `lottery-${type}`,
    id,
    drawn_at: drawnAt,
    ...payload,
  };
  try {
    await ctx.archive.writeJSON(rel, body);
    toast(`Saved → ${rel}`, 'success');
    document.dispatchEvent(new CustomEvent('lottery-item-saved', {
      detail: { drawnAt, type, path: rel },
    }));
    return rel;
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
    return null;
  }
}

/** Receipt-level export action shared by all pickers. */
export function receiptButton(level, item) {
  if (level !== 'receipt') return null;
  return h('button', {
    class: 'btn btn-primary',
    onclick: async () => {
      try {
        await exportLotteryReceipt(item);
      } catch (e) {
        toast(`Receipt export failed: ${e.message || e}`, 'danger');
      }
    },
  }, ['Export receipt PNG']);
}

/** Build the "Recent" side panel showing prior rolls in this session. */
export function buildRecent(items, onPick) {
  if (!items?.length) {
    return h('aside', { class: 'lottery-recent empty' }, [
      h('div', { class: 'label' }, ['Recent in this session']),
      h('p', { class: 'muted small' }, ['Nothing yet. Your rolls vanish on close unless you save them.']),
    ]);
  }
  return h('aside', { class: 'lottery-recent' }, [
    h('div', { class: 'label' }, ['Recent in this session']),
    h('ul', { class: 'recent-list' }, items.slice(-8).reverse().map((it) =>
      h('li', { class: 'recent-row', onclick: () => onPick?.(it) }, [
        h('span', { class: 'recent-type' }, [it.type]),
        h('span', { class: 'recent-summary mono' }, [it.summary]),
        h('span', { class: 'recent-time muted small' }, [shortRelative(it.at)]),
        it.saved ? h('span', { class: 'badge badge-accent' }, ['saved']) : null,
      ])
    )),
  ]);
}

export function shortRelative(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return humanDate(iso);
}

/** Ceremony chooser segmented control. */
export function buildCeremonyControl(current, onChange) {
  const opts = [
    { id: 'quick',   label: 'Quick' },
    { id: 'ritual',  label: 'Ritual' },
    { id: 'receipt', label: 'Receipt' },
  ];
  return h('div', { class: 'ceremony-control', role: 'group', 'aria-label': 'Ceremony level' },
    opts.map((o) => h('button', {
      class: 'ceremony-opt',
      'aria-pressed': o.id === current ? 'true' : 'false',
      onclick: () => onChange(o.id),
    }, [o.label]))
  );
}
