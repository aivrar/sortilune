/**
 * Settings modal: theme, sources, archive path, about/credits.
 */

import { h, clear } from '../lib/dom.js';
import { getState, setState } from '../lib/state.js';
import entropy from '../lib/entropy/index.js';
import { humanDate } from '../lib/format.js';

const SOURCE_IDS = ['nist-beacon', 'usgs-seismic', 'open-meteo', 'random-org', 'anu-quantum', 'system'];

let _root = null;
let _testing = false;
let _statusByID = {};

export function open() {
  if (_root) return;
  _root = document.createElement('div');
  _root.className = 'settings-overlay';
  _root.addEventListener('click', (e) => { if (e.target === _root) close(); });
  document.body.appendChild(_root);
  render();
}

export function close() {
  if (_root) { _root.remove(); _root = null; }
}

function render() {
  if (!_root) return;
  clear(_root);
  const state = getState();
  const status = entropy.getSourceStatus();
  for (const s of status) _statusByID[s.id] = s;
  const panel = h('div', { class: 'settings-panel' }, [
    h('div', { class: 'spread' }, [
      h('h2', { class: 'chamber-title' }, ['Settings']),
      h('button', { class: 'btn btn-ghost btn-icon', onclick: close, title: 'Close' }, ['×']),
    ]),

    section('Entropy sources', [
      h('p', { class: 'muted small' }, [
        'NIST is the gold standard for provenance and should always be enabled. ',
        'Disable any source you don’t want consulted as part of the fallback chain.',
      ]),
      h('ul', { class: 'sources-list' },
        SOURCE_IDS.map((id) => {
          const enabled = state.enabledSources?.[id] !== false;
          const s = _statusByID[id] || {};
          return h('li', { class: 'source-row' }, [
            h('div', { class: 'source-meta' }, [
              h('div', { class: 'source-name' }, [s.displayName || id]),
              h('div', { class: 'small muted mono' }, [id]),
            ]),
            h('div', { class: 'source-status' }, [
              s.lastSuccess
                ? h('span', { class: 'small ok' }, [`OK · ${humanDate(s.lastSuccess)}`])
                : s.lastError
                  ? h('span', { class: 'small bad' }, [`ERR · ${s.lastErrorMessage || 'unknown'}`])
                  : h('span', { class: 'small muted' }, ['untested']),
            ]),
            h('label', { class: 'toggle' }, [
              h('input', {
                type: 'checkbox', checked: enabled ? true : null,
                onchange: (e) => {
                  const next = { ...(getState().enabledSources || {}) };
                  next[id] = e.target.checked;
                  setState({ enabledSources: next });
                  entropy.setEnabled?.(next);
                },
              }),
              h('span', null, ['enable']),
            ]),
          ]);
        })
      ),
      h('div', { class: 'row', style: { marginTop: '12px', gap: '8px' } }, [
        h('button', { class: 'btn', disabled: _testing, onclick: testSources }, [_testing ? 'testing…' : 'Test all sources']),
      ]),
    ]),

    section('Theme', [
      h('div', { class: 'segmented' },
        [['cosmic-dark', 'Dark'], ['cosmic-light', 'Light'], ['high-contrast', 'High contrast']]
          .map(([id, label]) => h('button', {
            class: 'segmented-opt',
            'aria-pressed': state.theme === id ? 'true' : 'false',
            onclick: () => {
              setState({ theme: id });
              document.documentElement.setAttribute('data-theme', id);
              render();
            },
          }, [label]))),
    ]),

    section('Archive', [
      h('p', { class: 'muted small' }, [
        'Sortilune writes archived items to your OS application-data directory:',
      ]),
      h('p', { class: 'mono small' }, [
        navigator.userAgent.includes('Windows')
          ? '%APPDATA%/com.sortilune.desktop/archive/'
          : navigator.userAgent.includes('Mac')
            ? '~/Library/Application Support/com.sortilune.desktop/archive/'
            : '~/.local/share/com.sortilune.desktop/archive/',
      ]),
      h('p', { class: 'small muted' }, [
        'Files are plain JSON and Markdown — readable in any editor even without Sortilune installed.',
      ]),
    ]),

    section('About', [
      h('p', null, [
        h('strong', null, ['Sortilune']),
        ' — moon-cast lots, divination by physical randomness.',
      ]),
      h('p', { class: 'small muted' }, [
        'No telemetry. No cloud. No accounts. The app phones home zero times after install.',
      ]),
      h('h4', { style: { marginTop: '16px' } }, ['Credits']),
      h('p', { class: 'small' }, [
        'This app’s premise depends on these public services existing. Always credit them:',
      ]),
      h('ul', { class: 'credits' }, [
        h('li', null, [h('strong', null, ['NIST']), ' — Randomness Beacon ', h('span', { class: 'small muted' }, ['(cryptographically signed pulses)'])]),
        h('li', null, [h('strong', null, ['ANU']), ' — Quantum Random Numbers Server ', h('span', { class: 'small muted' }, ['(vacuum fluctuations)'])]),
        h('li', null, [h('strong', null, ['random.org']), ' — atmospheric radio noise ', h('span', { class: 'small muted' }, ['(Dublin)'])]),
        h('li', null, [h('strong', null, ['USGS']), ' — earthquake feed ', h('span', { class: 'small muted' }, ['(global seismic activity)'])]),
        h('li', null, [h('strong', null, ['NOAA / Open-Meteo']), ' — planetary weather data ', h('span', { class: 'small muted' }, ['(global current conditions)'])]),
      ]),
    ]),
  ]);
  _root.appendChild(panel);
}

function section(title, children) {
  return h('section', { class: 'settings-section' }, [
    h('h3', { class: 'settings-section-title' }, [title]),
    ...children,
  ]);
}

async function testSources() {
  _testing = true;
  render();
  try {
    const results = await entropy.testAllSources();
    for (const r of results) {
      _statusByID[r.id] = { ..._statusByID[r.id], ...(r.ok ? { lastSuccess: new Date().toISOString(), lastError: null } : { lastError: new Date().toISOString(), lastErrorMessage: r.error }) };
    }
  } catch (e) {
    console.error(e);
  }
  _testing = false;
  render();
}
