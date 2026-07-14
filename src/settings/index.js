/** Settings dialog organized around stable product capability sections. */

import { h, clear } from '../lib/dom.js';
import { getState, setState } from '../lib/state.js';
import entropy from '../lib/entropy/index.js';
import { humanDate } from '../lib/format.js';
import { revealArchive } from '../lib/fs.js';
import { toast } from '../lib/notify.js';
import { Dialog } from '../ui/primitives.js';
import { archiveWorkspace } from '../archive/workspace.js';
import { archiveRepository } from '../archive/repository.js';
import { packRepository } from '../packs/repository.js';

const SOURCE_IDS = ['nist-beacon', 'usgs-seismic', 'open-meteo', 'random-org', 'anu-quantum', 'system'];
const SECTION_IDS = ['appearance', 'sources', 'archive', 'packs', 'desktop', 'accessibility', 'about'];

let _dialog = null;
let _content = null;
let _testing = false;
let _statusByID = {};
let _packBusy = null;
let _packNotice = null;
let _historicalPacks = [];
let _unsubscribePacks = null;

export function open() {
  if (_dialog?.element.isConnected) return;
  _content = h('div', { class: 'settings-content' });
  _dialog = Dialog({
    title: 'Settings',
    className: 'settings-dialog',
    content: [_content],
    closeLabel: 'Close settings',
    onClose: () => {
      _unsubscribePacks?.();
      _unsubscribePacks = null;
      _dialog = null;
      _content = null;
    },
  });
  _unsubscribePacks = packRepository.subscribe(() => render());
  void refreshHistoricalPacks();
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
    section('packs', 'Packs', packSettings()),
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
    h('p', { class: 'muted' }, [
      'Choose the source order used by Oracle, Constraint, Canvas, Lottery, and casual Decider. ',
      'Today always tries NIST first and offers its own clearly labeled local fallback; Symphony uses its planetary feeds.',
    ]),
    h('p', { class: 'small ok settings-save-status', role: 'status' }, ['Changes save automatically on this device.']),
    h('label', { class: 'settings-control' }, [
      h('span', { class: 'settings-control-copy' }, [h('strong', null, ['Preferred source'])]),
      h('select', {
        class: 'select',
        value: state.preferredEntropySource,
        onchange: (event) => {
          setState({ preferredEntropySource: event.target.value });
          entropy.setPreferred?.(event.target.value);
          markSettingsSaved();
        },
      }, [
        ['preferred', 'Automatic priority'], ['nist-beacon', 'NIST Beacon'], ['usgs-seismic', 'USGS earthquakes'],
        ['open-meteo', 'Open-Meteo weather'], ['random-org', 'random.org'], ['anu-quantum', 'ANU Quantum'], ['system', 'On-device randomness'],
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
          markSettingsSaved();
        },
      }),
      h('span', null, ['Enable']),
    ]),
  ]);
}

function markSettingsSaved() {
  const status = _content?.querySelector?.('#settings-sources .settings-save-status');
  if (status) status.textContent = 'Saved automatically.';
}

function packSettings() {
  const snapshot = packRepository.snapshot;
  const archiveCounts = new Map(_historicalPacks.map((item) => [`${item.id}\0${item.version}`, item.count]));
  const installedKeys = new Set(snapshot.versions.map((item) => `${item.pack.pack_id}\0${item.pack.version}`));
  const historicalOnly = _historicalPacks.filter((item) => !installedKeys.has(`${item.id}\0${item.version}`));
  const busy = Boolean(_packBusy) || snapshot.loading;
  return [
    h('p', { class: 'muted' }, [
      'Add local JSON content for Oracle, Constraint, Diary, Lottery, or Canvas. Packs stay on this computer and never contact a marketplace.',
    ]),
    h('div', { class: 'pack-manager-actions row', style: { flexWrap: 'wrap' } }, [
      h('button', {
        class: 'btn btn-primary', type: 'button', disabled: busy || !snapshot.available || Boolean(snapshot.registry_error),
        onclick: () => runPackAction('import', async () => {
          const imported = await packRepository.importFromDialog();
          return imported ? `Installed ${imported.pack.name} ${imported.pack.version}.` : 'Import cancelled; nothing changed.';
        }),
      }, [_packBusy === 'import' ? 'Importingâ€¦' : 'Import pack']),
      h('button', {
        class: 'btn', type: 'button', disabled: busy || !snapshot.available,
        onclick: () => runPackAction('refresh', async () => {
          await packRepository.recheck();
          return 'Pack files rechecked.';
        }),
      }, [_packBusy === 'refresh' ? 'Checkingâ€¦' : 'Recheck']),
    ]),
    _packNotice ? h('p', {
      class: _packNotice.error ? 'bad small' : 'ok small',
      role: _packNotice.error ? 'alert' : 'status',
    }, [_packNotice.message]) : null,
    !snapshot.available ? h('div', { class: 'panel pack-empty' }, [
      h('strong', null, ['Desktop build required']),
      h('p', { class: 'muted small' }, ['Native pack import and storage are unavailable in this browser preview.']),
    ]) : null,
    snapshot.registry_error ? h('div', { class: 'panel pack-error', role: 'alert' }, [
      h('strong', null, ['Pack registry could not be read']),
      h('p', { class: 'bad small' }, [snapshot.registry_error]),
      h('p', { class: 'muted small' }, ['The file was preserved and no installed pack was changed.']),
    ]) : null,
    snapshot.available && !snapshot.loading && !snapshot.registry_error && snapshot.versions.length === 0 && historicalOnly.length === 0
      ? h('div', { class: 'panel pack-empty' }, [
          h('strong', null, ['No packs installed']),
          h('p', { class: 'muted small' }, ['Import one of the example packs or a local starter pack to add content.']),
        ])
      : null,
    snapshot.versions.length > 0 ? h('ul', { class: 'pack-list', 'aria-label': 'Installed pack versions' },
      snapshot.versions.map((item) => packRow(item, archiveCounts.get(`${item.pack.pack_id}\0${item.pack.version}`) || 0, busy))) : null,
    historicalOnly.length > 0 ? h('div', { class: 'pack-history' }, [
      h('h4', null, ['Used by archived results']),
      h('p', { class: 'muted small' }, ['These versions are no longer installed. Archived results retain their selected content snapshot.']),
      h('ul', { class: 'pack-list' }, historicalOnly.map((item) => h('li', { class: 'pack-row panel' }, [
        h('div', { class: 'pack-row-main' }, [
          h('strong', null, [item.id]),
          h('span', { class: 'mono small muted' }, [`${item.version} · ${item.count} archived ${item.count === 1 ? 'result' : 'results'}`]),
        ]),
        h('span', { class: 'badge' }, ['historical']),
      ]))),
    ]) : null,
  ];
}

function packRow(item, archiveCount, busy) {
  const statusCopy = {
    installed: 'installed',
    'update-available': 'newer local version installed',
    disabled: 'disabled',
    'missing-dependency': 'missing dependency',
    invalid: 'invalid',
  }[item.status] || item.status;
  return h('li', { class: `pack-row panel pack-status-${item.status}` }, [
    h('div', { class: 'pack-row-main' }, [
      h('div', { class: 'spread' }, [
        h('strong', null, [item.pack.name]),
        h('span', { class: `badge${item.status === 'invalid' || item.status === 'missing-dependency' ? ' bad' : ''}` }, [statusCopy]),
      ]),
      h('div', { class: 'mono small muted' }, [`${item.pack.pack_id} · ${item.pack.version} · ${item.pack.kind}`]),
      h('div', { class: 'small muted' }, [
        `${item.pack.author.name} · ${item.pack.license.type === 'spdx' ? item.pack.license.expression : item.pack.license.name}`,
      ]),
      archiveCount > 0 ? h('div', { class: 'small' }, [`Used by ${archiveCount} archived ${archiveCount === 1 ? 'result' : 'results'}.`]) : null,
      item.missing_dependencies.length > 0
        ? h('div', { class: 'bad small' }, [`Needs ${item.missing_dependencies.join(', ')}.`]) : null,
      item.errors.map((error) => h('div', { class: 'bad small', role: 'alert' }, [error])),
    ]),
    h('div', { class: 'pack-row-actions' }, [
      item.status !== 'invalid' ? h('button', {
        class: 'btn btn-ghost', type: 'button', disabled: busy,
        onclick: () => runPackAction('toggle', async () => {
          await packRepository.setEnabled(item.pack.pack_id, item.pack.version, !item.enabled);
          return `${item.pack.name} ${item.enabled ? 'disabled' : 'enabled'}.`;
        }),
      }, [item.enabled ? 'Disable' : 'Enable']) : null,
      h('button', {
        class: 'btn btn-ghost', type: 'button', disabled: busy,
        onclick: () => {
          if (!window.confirm(`Uninstall ${item.pack.name} ${item.pack.version}? Archived results will keep their snapshots.`)) return;
          void runPackAction('uninstall', async () => {
            let uninstallError = null;
            try {
              await packRepository.uninstall(item.pack.pack_id, item.pack.version);
            } catch (error) {
              uninstallError = error;
            }
            await refreshHistoricalPacks();
            if (uninstallError) throw uninstallError;
            return `${item.pack.name} ${item.pack.version} uninstalled.`;
          });
        },
      }, ['Uninstall']),
    ]),
  ]);
}

async function runPackAction(action, task) {
  if (_packBusy) return;
  _packBusy = action;
  _packNotice = null;
  render();
  try {
    _packNotice = { error: false, message: await task() };
  } catch (error) {
    _packNotice = { error: true, message: packErrorMessage(error) };
  } finally {
    _packBusy = null;
    render();
  }
}

async function refreshHistoricalPacks() {
  try {
    const items = await archiveRepository.list();
    const counts = new Map();
    for (const item of items) {
      const pack = item.status === 'ok' ? item.record.pack : null;
      if (!pack || typeof pack.version !== 'string') continue;
      const key = `${pack.id}\0${pack.version}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    _historicalPacks = [...counts].map(([key, count]) => {
      const [id, version] = key.split('\0');
      return { id, version, count };
    }).sort((left, right) => left.id.localeCompare(right.id) || right.version.localeCompare(left.version));
    if (_content) render();
  } catch {
    _historicalPacks = [];
  }
}

function packErrorMessage(error) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && error.message) return String(error.message);
  return String(error);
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
