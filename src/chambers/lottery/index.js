/**
 * The Lottery chamber. Hosts six pickers (coin, dice, wheel, name-picker,
 * number, shuffle). User picks the picker; user picks the ceremony level.
 * Recent rolls in the session are shown to the right.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { buildCeremonyControl, buildRecent } from './_shared.js';

const meta = CHAMBER_BY_ID['lottery'];
export const id = 'lottery';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

const PICKERS = ['coin', 'dice', 'wheel', 'name-picker', 'number', 'shuffle'];
const LOADERS = {
  coin:        () => import('./coin.js'),
  dice:        () => import('./dice.js'),
  wheel:       () => import('./wheel.js'),
  'name-picker': () => import('./name-picker.js'),
  number:      () => import('./number.js'),
  shuffle:     () => import('./shuffle.js'),
};

let _ctx = null;
let _activePicker = 'coin';
let _activeMod = null;
let _activeRoot = null;
let _ceremony = 'ritual';
let _recent = [];
let _pickerRequest = 0;

export async function mount(rootEl, ctx) {
  _ctx = ctx;
  document.addEventListener('lottery-item-saved', markRecentSaved);
  renderChrome(rootEl);
  await loadPicker(_activePicker);
}

export async function unmount() {
  _pickerRequest++;
  document.removeEventListener('lottery-item-saved', markRecentSaved);
  if (_activeMod?.unmount) {
    try { _activeMod.unmount(); } catch (e) { console.error(e); }
  }
  _activeMod = null;
  _activeRoot = null;
  _ctx = null;
}

function markRecentSaved(event) {
  const drawnAt = event.detail?.drawnAt;
  const item = _recent.find((entry) => entry.at === drawnAt);
  if (item) {
    item.saved = true;
    item.path = event.detail?.path || null;
    refreshRecent();
  }
}

function renderChrome(rootEl) {
  clear(rootEl);

  const subnav = h('nav', { class: 'lottery-subnav' },
    PICKERS.map((id) => h('button', {
      class: 'lottery-subtab',
      'data-id': id,
      'aria-current': id === _activePicker ? 'true' : 'false',
      onclick: () => loadPicker(id),
    }, [labelFor(id)]))
  );

  const ceremonyCtl = buildCeremonyControl(_ceremony, (c) => {
    _ceremony = c;
    refreshTopRow();
    // reload picker so it picks up new ceremony level via opts
    loadPicker(_activePicker);
  });

  const topRow = h('div', { class: 'lottery-top-row' }, [subnav, ceremonyCtl]);

  const pickerRoot = h('div', { class: 'picker-root', id: 'lottery-picker-root' });
  const recentRoot = h('div', { class: 'recent-root', id: 'lottery-recent-root' });

  const body = h('div', { class: 'lottery-body' }, [
    h('section', { class: 'lottery-main' }, [topRow, pickerRoot]),
    h('section', { class: 'lottery-side' }, [recentRoot]),
  ]);

  const frame = h('div', { class: 'chamber-frame full-bleed reveal' }, [
    h('div', { class: 'lottery-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 08/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
    ]),
    body,
  ]);

  rootEl.appendChild(frame);
  _activeRoot = pickerRoot;
  refreshTopRow();
  refreshRecent();
}

function refreshTopRow() {
  document.querySelectorAll('.lottery-subtab').forEach((el) => {
    el.setAttribute('aria-current', el.getAttribute('data-id') === _activePicker ? 'true' : 'false');
  });
  document.querySelectorAll('.ceremony-opt').forEach((el) => {
    el.setAttribute('aria-pressed', el.textContent.trim().toLowerCase() === _ceremony ? 'true' : 'false');
  });
}

function refreshRecent() {
  const root = document.getElementById('lottery-recent-root');
  if (!root) return;
  clear(root);
  root.appendChild(buildRecent(_recent, () => {}));
}

function pushRecent(item) {
  _recent.push(item);
  refreshRecent();
}

async function loadPicker(id) {
  if (!LOADERS[id]) return;
  const requestId = ++_pickerRequest;
  if (_activeMod?.unmount) {
    try { _activeMod.unmount(); } catch (e) { console.error(e); }
    _activeMod = null;
  }
  _activePicker = id;
  refreshTopRow();
  if (!_activeRoot) return;
  clear(_activeRoot);
  _activeRoot.appendChild(h('div', { class: 'loading-line' }));
  try {
    const mod = await LOADERS[id]();
    if (requestId !== _pickerRequest || !_activeRoot || !_ctx) return;
    _activeMod = mod;
    clear(_activeRoot);
    await mod.mount(_activeRoot, _ctx, { ceremony: _ceremony, onPushRecent: pushRecent });
    if (requestId !== _pickerRequest) {
      try { await mod.unmount?.(); } catch { /* stale picker cleanup is best-effort */ }
    }
  } catch (e) {
    if (requestId !== _pickerRequest || !_activeRoot) return;
    clear(_activeRoot);
    _activeRoot.appendChild(h('div', { class: 'panel', style: { color: 'var(--danger)' } }, [
      `Failed to load picker '${id}': ${e.message || e}`,
    ]));
  }
}

function labelFor(id) {
  return ({
    coin: 'Coin', dice: 'Dice', wheel: 'Wheel',
    'name-picker': 'Names', number: 'Number', shuffle: 'Shuffle',
  })[id] || id;
}
