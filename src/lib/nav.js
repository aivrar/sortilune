/**
 * Chamber loader & switcher. Lazy-imports each chamber's index.js the first
 * time it is shown; unmount() is awaited before the next mount.
 */

import { CHAMBER_BY_ID } from '../chambers/manifest.js';
import { getState, setState } from './state.js';

const loaders = {
  oracle:     () => import('../chambers/oracle/index.js'),
  decider:    () => import('../chambers/decider/index.js'),
  diary:      () => import('../chambers/diary/index.js'),
  constraint: () => import('../chambers/constraint/index.js'),
  canvas:     () => import('../chambers/canvas/index.js'),
  symphony:   () => import('../chambers/symphony/index.js'),
  beacon:     () => import('../chambers/beacon/index.js'),
  lottery:    () => import('../chambers/lottery/index.js'),
  archive:    () => import('../archive/browser.js'),
};

let _rootEl = null;
let _ctx = null;
let _current = null;     // active chamber module instance
let _requestedNavigation = 0;
let _navigationQueue = Promise.resolve();

export function attach(rootEl, ctx) {
  _rootEl = rootEl;
  _ctx = ctx;
}

export function go(id) {
  if (id !== 'archive' && !CHAMBER_BY_ID[id]) return Promise.reject(new Error(`Unknown chamber: ${id}`));
  const requestId = ++_requestedNavigation;
  _navigationQueue = _navigationQueue.catch(() => {}).then(() => performGo(id, requestId));
  return _navigationQueue;
}

async function performGo(id, requestId) {
  if (requestId !== _requestedNavigation) return;
  if (_current && _current.id === id) return;

  const previous = _current;
  _current = null;
  if (previous) {
    try { await previous.unmount?.(); } catch (e) { console.error('unmount failed', e); }
  }
  if (requestId !== _requestedNavigation) return;

  _rootEl.innerHTML = '';
  let mod;
  try {
    mod = await loaders[id]();
    if (requestId !== _requestedNavigation) return;
    await mod.mount(_rootEl, _ctx);
  } catch (e) {
    if (requestId === _requestedNavigation) renderNavigationError(id, e);
    throw e;
  }
  if (requestId !== _requestedNavigation) {
    try { await mod.unmount?.(); } catch { /* stale module cleanup is best-effort */ }
    return;
  }
  _current = mod;
  if (id !== 'archive') setState({ currentChamber: id });
  document.dispatchEvent(new CustomEvent('chamber-changed', { detail: { id } }));
}

function renderNavigationError(id, error) {
  _rootEl.innerHTML = '';
  const panel = document.createElement('div');
  panel.className = 'panel';
  const title = document.createElement('h2');
  title.textContent = `Could not open ${id}`;
  const detail = document.createElement('p');
  detail.className = 'muted';
  detail.textContent = String(error?.message || error);
  panel.append(title, detail);
  _rootEl.appendChild(panel);
}

export function currentId() {
  return _current?.id ?? getState().currentChamber;
}
