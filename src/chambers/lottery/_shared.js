/**
 * Shared utilities for all Lottery pickers (and reused by Decider).
 * Standardizes ceremony timing, provenance rendering, archive writes, and
 * toast notifications.
 */

import { h } from '../../lib/dom.js';
import { humanDate } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { toast } from '../../lib/notify.js';
import { ActionBar, ErrorState, ProvenanceDisclosure, ResultStage } from '../../ui/primitives.js';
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
  return ProvenanceDisclosure(provenance);
}

/** Build the standard result/error shell used by every Lottery tool. */
export function buildLotteryResult(options) {
  const {
    label,
    result,
    content = [],
    meta = '',
    busyAction = null,
    ceremony = 'ritual',
    receipt = null,
    onSave,
    onExport,
    onRepeat,
    onClear,
  } = options;
  const busy = Boolean(busyAction);
  if (result?.error) {
    return ResultStage({
      className: 'lottery-result lottery-result-stage reveal',
      label: `${label} error`,
      status: 'error',
      children: [ErrorState(
        `${label} could not complete`,
        result.error,
        ActionBar({
          label: `${label} error actions`,
          primary: [h('button', {
            class: 'btn btn-primary',
            disabled: busy,
            onclick: onRepeat,
          }, ['Retry'])],
          secondary: [h('button', {
            class: 'btn',
            disabled: busy,
            onclick: onClear,
          }, ['Clear'])],
        }),
      )],
    });
  }
  return ResultStage({
    className: 'lottery-result lottery-result-stage reveal',
    label: `${label} result`,
    status: 'result',
    children: [
      ...content,
      meta ? h('p', { class: 'muted center-x' }, [meta]) : null,
      ProvenanceDisclosure(result?.provenance),
      ActionBar({
        label: `${label} result actions`,
        primary: [h('button', {
          class: 'btn btn-primary',
          disabled: busy || Boolean(result?.saved_path),
          onclick: onSave,
        }, [result?.saved_path ? 'Saved' : (busyAction === 'save' ? 'Saving…' : 'Save')])],
        secondary: [
          ceremony === 'receipt' && receipt ? h('button', {
            class: 'btn',
            disabled: busy,
            title: 'Export a portable PNG receipt.',
            onclick: onExport,
          }, [busyAction === 'export' ? 'Exporting…' : 'Export']) : null,
          h('button', { class: 'btn', disabled: busy, onclick: onRepeat }, ['Repeat']),
          h('button', { class: 'btn btn-ghost', disabled: busy, onclick: onClear }, ['Clear']),
        ],
      }),
    ],
  });
}

/** Make a short hash id from any payload. */
export async function shortId(payload) {
  const hex = await sha256Hex(typeof payload === 'string' ? payload : JSON.stringify(payload));
  return hex.slice(0, 8);
}

/** Save a lottery item to the archive. Returns the relative path. */
export async function saveLotteryItem(ctx, type, payload, packReference) {
  if (!ctx?.archive) {
    toast('Archive not available in this context.', 'danger');
    return null;
  }
  const drawnAt = payload.drawn_at || new Date().toISOString();
  try {
    const { provenance, human_summary: summary, ...result } = payload;
    const saved = await ctx.archive.save({
      chamber: 'lottery',
      type: `lottery-${type}`,
      createdAt: drawnAt,
      summary,
      payload: result,
      provenance,
      pack: packReference,
    });
    toast(`Saved → ${saved.path}`, 'success');
    document.dispatchEvent(new CustomEvent('lottery-item-saved', {
      detail: { drawnAt, type, path: saved.path },
    }));
    return saved.path;
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
    return null;
  }
}

export function exportLotteryItemReceipt(item) {
  return exportLotteryReceipt(item);
}

/** Shared lifecycle and transactional Save/Export lock for every picker. */
export function createLotteryActions({ ctx, type, ceremony, render, current, isRunning }) {
  let busyAction = null;
  let active = true;
  const finish = () => {
    if (!active) return;
    busyAction = null;
    render();
  };
  return {
    get active() { return active; },
    get busy() { return Boolean(busyAction); },
    get busyAction() { return busyAction; },
    stop() { active = false; },
    async save(result, payload) {
      if (!active || isRunning() || busyAction || result.saved_path) return;
      busyAction = 'save';
      render();
      try {
        const path = await saveLotteryItem(ctx, type, payload, result.pack_reference);
        if (active && current() === result && path) result.saved_path = path;
      } finally {
        finish();
      }
    },
    async export(receipt) {
      if (!active || isRunning() || busyAction || ceremony !== 'receipt') return;
      busyAction = 'export';
      render();
      try {
        await exportLotteryItemReceipt(receipt);
        if (active) toast('Receipt export ready.', 'success');
      } catch (error) {
        if (active) toast(`Receipt export failed: ${error.message || error}`, 'danger');
      } finally {
        finish();
      }
    },
  };
}

/** Optional local content-pack preset selector shared by Lottery tools. */
export function buildPresetControl(presets, activeId, onSelect, disabled = false) {
  if (!Array.isArray(presets) || presets.length === 0) return null;
  return h('label', { class: 'lottery-preset stack-1', style: { maxWidth: '360px', margin: '0 auto' } }, [
    h('span', { class: 'label' }, ['Preset']),
    h('select', {
      class: 'select',
      disabled,
      value: activeId || '',
      onchange: (event) => {
        const preset = presets.find((candidate) => `${candidate.source.id}:${candidate.id}` === event.target.value) || null;
        onSelect(preset);
      },
    }, [
      h('option', { value: '', selected: !activeId ? true : null }, ['Custom values']),
      ...presets.map((preset) => h('option', {
        value: `${preset.source.id}:${preset.id}`,
        selected: `${preset.source.id}:${preset.id}` === activeId ? true : null,
      }, [`${preset.name} · ${preset.source.label}`])),
    ]),
  ]);
}

export function presetKey(preset) {
  return preset ? `${preset.source.id}:${preset.id}` : '';
}

export function presetReference(ctx, preset) {
  if (!preset) return undefined;
  const { source, ...snapshot } = preset;
  return ctx.content.reference(source, preset.id, snapshot);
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
    h('ul', {
      class: 'recent-list',
      tabindex: 0,
      'aria-label': 'Recent Lottery results',
    }, items.slice(-8).reverse().map((it) =>
      h('li', {
        class: 'recent-row',
        role: onPick ? 'button' : null,
        tabindex: onPick ? 0 : null,
        onclick: onPick ? () => onPick(it) : null,
        onkeydown: onPick ? (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onPick(it);
          }
        } : null,
      }, [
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
