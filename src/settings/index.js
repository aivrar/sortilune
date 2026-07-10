/**
 * Settings modal: theme, sources, archive path, about/credits.
 */

import { h, clear } from '../lib/dom.js';
import { getState, setState } from '../lib/state.js';
import entropy from '../lib/entropy/index.js';
import { humanDate } from '../lib/format.js';
import { revealArchive } from '../lib/fs.js';
import { toast } from '../lib/notify.js';

const SOURCE_IDS = ['nist-beacon', 'usgs-seismic', 'open-meteo', 'random-org', 'anu-quantum', 'system'];

let _root = null;
let _testing = false;
let _statusByID = {};
let _previousFocus = null;

export function open() {
  if (_root) return;
  _previousFocus = document.activeElement;
  _root = document.createElement('div');
  _root.className = 'settings-overlay';
  _root.addEventListener('click', (e) => { if (e.target === _root) close(); });
  document.addEventListener('keydown', onDialogKeydown);
  document.body.appendChild(_root);
  render();
  _root.querySelector('.settings-panel')?.focus();
}

export function close() {
  if (_root) {
    _root.remove();
    _root = null;
    document.removeEventListener('keydown', onDialogKeydown);
    _previousFocus?.focus?.();
    _previousFocus = null;
  }
}

function onDialogKeydown(event) {
  if (!_root) return;
  if (event.key === 'Escape') { event.preventDefault(); close(); return; }
  if (event.key !== 'Tab') return;
  const focusable = Array.from(_root.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])'))
    .filter((el) => !el.disabled);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!focusable.includes(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function render() {
  if (!_root) return;
  clear(_root);
  const state = getState();
  const status = entropy.getSourceStatus();
  for (const s of status) _statusByID[s.id] = s;
  const panel = h('div', {
    class: 'settings-panel',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'settings-title',
    tabindex: -1,
  }, [
    h('div', { class: 'spread' }, [
      h('h2', { class: 'chamber-title', id: 'settings-title' }, ['Settings']),
      h('button', { class: 'btn btn-ghost btn-icon', onclick: close, title: 'Close', 'aria-label': 'Close settings' }, ['×']),
    ]),

    section('Entropy sources', [
      h('p', { class: 'muted small' }, [
        'NIST is the gold standard for provenance and should always be enabled. ',
        'Disable any source you don’t want consulted as part of the fallback chain.',
      ]),
      h('label', { class: 'stack-1', style: { marginBottom: '14px' } }, [
        h('span', { class: 'label' }, ['Preferred source']),
        h('select', {
          class: 'select',
          value: state.preferredEntropySource,
          onchange: (e) => {
            setState({ preferredEntropySource: e.target.value });
            entropy.setPreferred?.(e.target.value);
          },
        }, [
          ['preferred', 'Automatic priority'],
          ['nist-beacon', 'NIST Beacon'],
          ['usgs-seismic', 'USGS earthquakes'],
          ['open-meteo', 'Open-Meteo weather'],
          ['random-org', 'random.org'],
          ['anu-quantum', 'ANU Quantum'],
          ['system', 'System randomness'],
        ].map(([value, label]) => h('option', {
          value,
          selected: value === state.preferredEntropySource ? true : null,
        }, [label]))),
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
      h('button', { class: 'btn', onclick: openArchiveFolder }, ['Open archive folder']),
    ]),

    section('About', [
      h('p', null, [
        h('strong', null, ['Sortilune']),
        ' — moon-cast lots, divination by physical randomness.',
      ]),
      h('p', { class: 'small muted' }, [
        'No telemetry, accounts, or Sortilune-operated cloud. Network access is limited to the credited public entropy and planetary-data services.',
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

async function openArchiveFolder() {
  try {
    const path = await revealArchive();
    toast(`Opened ${path}`, 'success');
  } catch (e) {
    toast(`Could not open archive: ${e.message || e}`, 'danger');
  }
}
