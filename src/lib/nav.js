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
};

let _rootEl = null;
let _ctx = null;
let _current = null;     // active chamber module instance

export function attach(rootEl, ctx) {
  _rootEl = rootEl;
  _ctx = ctx;
}

export async function go(id) {
  if (!CHAMBER_BY_ID[id]) throw new Error(`Unknown chamber: ${id}`);
  if (_current && _current.id === id) return;

  if (_current) {
    try { await _current.unmount?.(); } catch (e) { console.error('unmount failed', e); }
  }

  _rootEl.innerHTML = '';
  const mod = await loaders[id]();
  _current = mod;
  await mod.mount(_rootEl, _ctx);
  setState({ currentChamber: id });
  document.dispatchEvent(new CustomEvent('chamber-changed', { detail: { id } }));
}

export function currentId() {
  return _current?.id ?? getState().currentChamber;
}
