/** Settings dialog organized around stable product capability sections. */

import { h, clear } from '../lib/dom.js';
import { getState, setState } from '../lib/state.js';
import entropy from '../lib/entropy/index.js';
import { humanDate } from '../lib/format.js';
import { revealArchive } from '../lib/fs.js';
import { toast } from '../lib/notify.js';
import { Dialog } from '../ui/primitives.js';
import { archiveWorkspace } from '../archive/workspace.js';

const SOURCE_IDS = ['nist-beacon', 'usgs-seismic', 'open-meteo', 'random-org', 'anu-quantum', 'system'];
const SECTION_IDS = ['appearance', 'sources', 'archive', 'packs', 'desktop', 'accessibility', 'about'];

let _dialog = null;
let _content = null;
let _testing = false;
let _statusByID = {};

export function open() {
  if (_dialog?.element.isConnected) return;
  _content = h('div', { class: 'settings-content' });
  _dialog = Dialog({
    title: 'Settings',
    className: 'settings-dialog',
    content: [_content],
    closeLabel: 'Close settings',
    onClose: () => {
      _dialog = null;
      _content = null;
    },
  });
  render();
  _dialog.open();
}

export function close() {
  _dialog?.close();
}

function render() {
  if (!_content) return;
  clear(_content);
  const state = getState();
  for (const source of entropy.getSourceStatus()) _statusByID[source.id] = source;
  const sections = [
    section('appearance', 'Appearance', [
      controlGroup('Theme', h('div', { class: 'segmented', role: 'group', 'aria-label': 'Theme' },
        [['cosmic-dark', 'Dark'], ['cosmic-light', 'Light'], ['high-contrast', 'High contrast']]
          .map(([id, label]) => h('button', {
            class: 'segmented-opt',
            type: 'button',
            'aria-pressed': state.theme === id ? 'true' : 'false',
            onclick: () => {
              setState({ theme: id });
              render();
            },
          }, [label])))),
      controlGroup('Navigation rail', h('div', { class: 'segmented', role: 'group', 'aria-label': 'Navigation rail width' },
        [['auto', 'Automatic'], ['expanded', 'Wide'], ['compact', 'Compact']]
          .map(([id, label]) => h('button', {
            class: 'segmented-opt',
            type: 'button',
            'aria-pressed': state.railMode === id ? 'true' : 'false',
            onclick: () => {
              setState({ railMode: id });
              render();
            },
          }, [label])))),
    ]),
    section('sources', 'Sources', sourceSettings(state)),
    section('archive', 'Archive', [
      h('p', { class: 'muted' }, ['Sortilune stores archived items as readable JSON and Markdown in your operating system application-data directory.']),
      h('p', { class: 'mono small selectable' }, [archiveLocation()]),
      h('button', { class: 'btn', type: 'button', onclick: openArchiveFolder }, ['Open archive folder']),
      h('label', { class: 'settings-control settings-check' }, [
        h('span', { class: 'settings-control-copy' }, [
          h('strong', null, ['Search Diary body']),
          h('span', { class: 'muted small' }, ['Off by default. When enabled, Diary text is indexed only in memory and is never written into the disposable cache.']),
        ]),
        h('input', {
          type: 'checkbox',
          checked: state.searchDiaryBody ? true : null,
          onchange: (event) => {
            setState({ searchDiaryBody: event.target.checked });
            archiveWorkspace.setSearchDiaryBody(event.target.checked);
          },
        }),
      ]),
      h('label', { class: 'settings-control settings-check' }, [
        h('span', { class: 'settings-control-copy' }, [
          h('strong', null, ['On this day']),
          h('span', { class: 'muted small' }, ['Show optional memories from the same calendar day in previous years.']),
        ]),
        h('input', {
          type: 'checkbox',
          checked: state.onThisDay ? true : null,
          onchange: (event) => setState({ onThisDay: event.target.checked }),
        }),
      ]),
      archiveHealth(state),
    ]),
    section('packs', 'Packs', [
      h('p', { class: 'muted' }, ['Content packs will be managed locally in Phase 5. No pack is downloaded, installed, or enabled from this preview.']),
      h('button', { class: 'btn', type: 'button', disabled: true }, ['Manage packs — coming later']),
    ]),
    section('desktop', 'Desktop', [
      h('p', { class: 'muted' }, ['This portable build runs only while its window is open. Tray, autostart, global shortcuts, and notifications remain off unless later enabled explicitly.']),
      h('dl', { class: 'settings-status-list' }, [
        statusRow('Background activity', 'Off'),
        statusRow('Autostart', 'Off'),
        statusRow('Global shortcut', 'Off'),
        statusRow('Notifications', 'Off'),
      ]),
    ]),
    section('accessibility', 'Accessibility', [
      h('label', { class: 'settings-control' }, [
        h('span', { class: 'settings-control-copy' }, [
          h('strong', null, ['Motion']),
          h('span', { class: 'muted small' }, ['Follow the operating system, reduce motion, or allow the full visual treatment.']),
        ]),
        h('select', {
          class: 'select',
          value: state.reduceMotion,
          onchange: (event) => setState({ reduceMotion: event.target.value }),
        }, [
          h('option', { value: 'system', selected: state.reduceMotion === 'system' ? true : null }, ['Use system setting']),
          h('option', { value: 'reduce', selected: state.reduceMotion === 'reduce' ? true : null }, ['Reduce motion']),
          h('option', { value: 'allow', selected: state.reduceMotion === 'allow' ? true : null }, ['Allow motion']),
        ]),
      ]),
      h('label', { class: 'settings-control settings-check' }, [
        h('span', { class: 'settings-control-copy' }, [
          h('strong', null, ['Starfield']),
          h('span', { class: 'muted small' }, ['Show the decorative background when motion is allowed.']),
        ]),
        h('input', {
          type: 'checkbox',
          checked: state.starfield ? true : null,
          onchange: (event) => setState({ starfield: event.target.checked }),
        }),
      ]),
      h('p', { class: 'small muted' }, ['High contrast, forced colors, reduced transparency, and text scaling are also honored from Windows.']),
    ]),
    section('about', 'About', [
      h('p', null, [h('strong', null, ['Sortilune']), ' — moon-cast lots, divination by physical randomness.']),
      h('p', { class: 'muted' }, ['No telemetry, accounts, or Sortilune-operated cloud. Network access is limited to credited public entropy and planetary-data services.']),
      h('h4', null, ['Credits']),
      h('ul', { class: 'credits' }, [
        credit('NIST', 'Randomness Beacon'),
        credit('ANU', 'Quantum Random Numbers Server'),
        credit('random.org', 'atmospheric radio noise'),
        credit('USGS', 'global earthquake feed'),
        credit('NOAA / Open-Meteo', 'planetary weather data'),
      ]),
    ]),
  ];
  const navigation = h('nav', { class: 'settings-navigation', 'aria-label': 'Settings sections' }, SECTION_IDS.map((id) => {
    const target = sections.find((candidate) => candidate.id === `settings-${id}`);
    return h('button', {
      class: 'settings-navigation-item',
      type: 'button',
      onclick: () => navigateToSection(target),
    }, [target?.querySelector('h3')?.textContent ?? id]);
  }));
  const sectionPicker = h('label', { class: 'settings-section-picker' }, [
    h('span', { class: 'label' }, ['Go to section']),
    h('select', {
      class: 'select',
      'aria-label': 'Go to settings section',
      onchange: (event) => {
        const target = sections.find((candidate) => candidate.id === `settings-${event.target.value}`);
        navigateToSection(target);
        event.target.value = '';
      },
    }, [
      h('option', { value: '', selected: true }, ['Choose a section…']),
      ...SECTION_IDS.map((id) => h('option', { value: id }, [
        sections.find((candidate) => candidate.id === `settings-${id}`)?.querySelector('h3')?.textContent ?? id,
      ])),
    ]),
  ]);
  _content.append(h('div', { class: 'settings-layout' }, [
    navigation,
    sectionPicker,
    h('div', { class: 'settings-sections' }, sections),
  ]));
}

function navigateToSection(target) {
  if (!target) return;
  target.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
}

function sourceSettings(state) {
  return [
    h('p', { class: 'muted' }, ['Choose which credited public sources can participate in the fallback chain. System randomness remains the offline fallback.']),
    h('label', { class: 'settings-control' }, [
      h('span', { class: 'settings-control-copy' }, [h('strong', null, ['Preferred source'])]),
      h('select', {
        class: 'select',
        value: state.preferredEntropySource,
        onchange: (event) => {
          setState({ preferredEntropySource: event.target.value });
          entropy.setPreferred?.(event.target.value);
        },
      }, [
        ['preferred', 'Automatic priority'], ['nist-beacon', 'NIST Beacon'], ['usgs-seismic', 'USGS earthquakes'],
        ['open-meteo', 'Open-Meteo weather'], ['random-org', 'random.org'], ['anu-quantum', 'ANU Quantum'], ['system', 'System randomness'],
      ].map(([value, label]) => h('option', { value, selected: value === state.preferredEntropySource ? true : null }, [label]))),
    ]),
    h('ul', { class: 'sources-list' }, SOURCE_IDS.map((id) => sourceRow(id, state))),
    h('button', { class: 'btn', type: 'button', disabled: _testing, onclick: testSources }, [_testing ? 'Testing sources…' : 'Test all sources']),
  ];
}

function sourceRow(id, state) {
  const enabled = state.enabledSources?.[id] !== false;
  const source = _statusByID[id] || {};
  return h('li', { class: 'source-row' }, [
    h('div', { class: 'source-meta' }, [
      h('div', { class: 'source-name' }, [source.displayName || id]),
      h('div', { class: 'small muted mono' }, [id]),
    ]),
    h('div', { class: 'source-status' }, [
      source.lastSuccess
        ? h('span', { class: 'small ok' }, [`OK · ${humanDate(source.lastSuccess)}`])
        : source.lastError
          ? h('span', { class: 'small bad' }, [`Unavailable · ${friendlySourceError(source.lastErrorMessage)}`])
          : h('span', { class: 'small muted' }, ['Not tested']),
    ]),
    h('label', { class: 'toggle' }, [
      h('input', {
        type: 'checkbox',
        checked: enabled ? true : null,
        onchange: (event) => {
          const next = { ...(getState().enabledSources || {}) };
          next[id] = event.target.checked;
          setState({ enabledSources: next });
          entropy.setEnabled?.(next);
        },
      }),
      h('span', null, ['Enable']),
    ]),
  ]);
}

function friendlySourceError(message) {
  const value = String(message || '').toLowerCase();
  if (/timeout|timed out/u.test(value)) return 'request timed out';
  if (/disabled|not enabled/u.test(value)) return 'source is disabled';
  if (/http|fetch|network|request|status|failed|unavailable|unreachable/u.test(value)) return 'network or service error';
  return 'source could not be reached';
}

function section(id, title, children) {
  return h('section', { class: 'settings-section', id: `settings-${id}`, tabindex: -1 }, [
    h('h3', { class: 'settings-section-title' }, [title]),
    ...children,
  ]);
}

function controlGroup(label, control) {
  return h('div', { class: 'settings-control' }, [
    h('div', { class: 'settings-control-copy' }, [h('strong', null, [label])]),
    control,
  ]);
}

function statusRow(term, value) {
  return [h('dt', null, [term]), h('dd', null, [value])];
}

function credit(name, description) {
  return h('li', null, [h('strong', null, [name]), ` — ${description}`]);
}

function archiveLocation() {
  if (navigator.userAgent.includes('Windows')) return '%APPDATA%/com.sortilune.desktop/archive/';
  if (navigator.userAgent.includes('Mac')) return '~/Library/Application Support/com.sortilune.desktop/archive/';
  return '~/.local/share/com.sortilune.desktop/archive/';
}

function reducedMotion() {
  const preference = getState().reduceMotion;
  return preference === 'reduce' || (preference === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

async function testSources() {
  _testing = true;
  render();
  try {
    const results = await entropy.testAllSources();
    for (const result of results) {
      _statusByID[result.id] = {
        ..._statusByID[result.id],
        ...(result.ok
          ? { lastSuccess: new Date().toISOString(), lastError: null }
          : { lastError: new Date().toISOString(), lastErrorMessage: result.error }),
      };
    }
  } catch (error) {
    toast(`Source test failed: ${error?.message || error}`, 'danger');
  } finally {
    _testing = false;
    render();
  }
}

async function openArchiveFolder() {
  try {
    const path = await revealArchive();
    toast(`Opened ${path}`, 'success');
  } catch (error) {
    toast(`Could not open archive: ${error?.message || error}`, 'danger');
  }
}

function archiveHealth() {
  const health = archiveWorkspace.health;
  return h('div', { class: 'settings-archive-health panel' }, [
    h('div', { class: 'spread' }, [
      h('strong', null, ['Index health']),
      h('span', { class: `badge${health.status === 'error' ? ' bad' : ''}` }, [health.status]),
    ]),
    h('dl', { class: 'settings-status-list small' }, [
      statusRow('Records indexed', `${health.indexed_count} / ${health.source_count}`),
      statusRow('Read errors', String(health.error_count)),
      statusRow('Automatic refresh', health.watcher),
      statusRow('Last rebuild', health.last_rebuild_at ? humanDate(health.last_rebuild_at) : 'Not yet'),
    ]),
    health.annotation_error ? h('p', { class: 'bad small', role: 'alert' }, [health.annotation_error]) : null,
    h('button', {
      class: 'btn btn-ghost', type: 'button',
      onclick: async () => {
        try {
          await archiveWorkspace.rebuild(true);
          toast('Archive index rebuilt', 'success');
          render();
        } catch (error) {
          toast(`Archive rebuild failed: ${error?.message || error}`, 'danger');
        }
      },
    }, ['Rebuild index']),
  ]);
}
