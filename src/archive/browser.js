/**
 * Unified Archive browser. Walks every chamber subfolder under archive/,
 * reads the JSON / Markdown front matter, builds a single chronological
 * timeline, and lets the user filter.
 */

import { h, clear } from '../lib/dom.js';
import { listDir, readJSON, readText, archiveRoot, isAvailable, revealArchive } from '../lib/fs.js';
import { humanDate } from '../lib/format.js';
import { toast } from '../lib/notify.js';
import { normalizeLegacyDiary, normalizeLegacyJson } from './legacy.js';

export const id = 'archive';

const CHAMBER_DIRS = ['oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon', 'lottery'];

let _rootEl = null;
let _items = [];
let _filterChamber = 'all';
let _filterSource = 'all';
let _dateFrom = '';
let _dateTo = '';
let _search = '';
let _loading = false;
let _selectedItem = null;
let _loadErrors = 0;

export async function mount(rootEl) {
  _rootEl = rootEl;
  await load();
  render();
}

export function unmount() {
  _rootEl = null;
  _items = [];
}

async function load() {
  const selectedPath = _selectedItem?.path || null;
  _loading = true;
  _loadErrors = 0;
  render();
  _items = [];
  if (!(await isAvailable())) {
    _loading = false;
    render();
    return;
  }
  const root = await archiveRoot();
  for (const dir of CHAMBER_DIRS) {
    try {
      const entries = await listDir(`${root}/${dir}`);
      for (const e of entries) {
        const fullPath = `${root}/${dir}/${e.name}`;
        if (e.name.endsWith('.json')) {
          try {
            const data = await readJSON(fullPath);
            if (!data) continue;
            _items.push(normalizeLegacyJson(dir, e.name, fullPath, data));
          } catch { _loadErrors++; }
        } else if (e.name.endsWith('.md') && dir === 'diary') {
          try {
            const text = await readText(fullPath);
            if (text == null) continue;
            _items.push(normalizeLegacyDiary(e.name, fullPath, text));
          } catch { _loadErrors++; }
        }
      }
    } catch {
      /* directory may not exist yet */
    }
  }
  _items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  _selectedItem = selectedPath ? _items.find((item) => item.path === selectedPath) || null : null;
  _loading = false;
  render();
}

function render() {
  if (!_rootEl) return;
  clear(_rootEl);
  const frame = h('div', { class: 'chamber-frame full-bleed reveal' }, [
    h('div', { class: 'archive-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Archive · timeline view']),
        h('h1', { class: 'chamber-title-big' }, ['Archive']),
        h('p', { class: 'chamber-tagline' }, [
          _loading ? 'reading…' : `${_items.length} item${_items.length === 1 ? '' : 's'} across all chambers`,
        ]),
      ]),
      h('div', { class: 'row' }, [
        h('button', { class: 'btn btn-ghost', onclick: openArchiveFolder }, ['Open folder']),
        h('button', { class: 'btn btn-ghost', onclick: () => load() }, ['Reload']),
      ]),
    ]),
    h('div', { class: 'archive-filter row' }, [
      h('span', { class: 'label', style: { marginBottom: 0 } }, ['Filter']),
      h('div', { class: 'segmented' },
        ['all', ...CHAMBER_DIRS].map((c) => h('button', {
          class: 'segmented-opt',
          'aria-pressed': _filterChamber === c ? 'true' : 'false',
          onclick: () => { _filterChamber = c; render(); },
        }, [c]))
      ),
    ]),
    h('div', { class: 'archive-filter row', style: { flexWrap: 'wrap' } }, [
      h('input', {
        class: 'input', type: 'search', placeholder: 'Search archive', value: _search,
        'data-archive-search': 'true',
        style: { maxWidth: '260px' },
        oninput: (e) => {
          _search = e.target.value;
          const caret = e.target.selectionStart;
          render();
          const replacement = _rootEl?.querySelector('[data-archive-search="true"]');
          replacement?.focus();
          replacement?.setSelectionRange?.(caret, caret);
        },
      }),
      h('select', {
        class: 'select', value: _filterSource, style: { maxWidth: '240px' },
        onchange: (e) => { _filterSource = e.target.value; render(); },
      }, sourceOptions().map(([value, label]) => h('option', {
        value, selected: value === _filterSource ? true : null,
      }, [label]))),
      h('label', { class: 'row small muted' }, ['From', h('input', {
        class: 'input', type: 'date', value: _dateFrom,
        onchange: (e) => { _dateFrom = e.target.value; render(); },
      })]),
      h('label', { class: 'row small muted' }, ['To', h('input', {
        class: 'input', type: 'date', value: _dateTo,
        onchange: (e) => { _dateTo = e.target.value; render(); },
      })]),
    ]),
    _loadErrors ? h('p', { class: 'archive-warning small bad' }, [
      `${_loadErrors} archive file${_loadErrors === 1 ? '' : 's'} could not be read. The files were left untouched.`,
    ]) : null,
    h('div', { class: 'archive-body' }, [
      buildTimeline(),
      _selectedItem ? buildDetail() : h('aside', { class: 'archive-detail-empty muted small center' }, ['Pick an item to see details.']),
    ]),
  ]);
  _rootEl.appendChild(frame);
}

async function openArchiveFolder() {
  try {
    const path = await revealArchive();
    toast(`Opened ${path}`, 'success');
  } catch (e) {
    toast(`Could not open archive: ${e.message || e}`, 'danger');
  }
}

function buildTimeline() {
  const query = _search.trim().toLowerCase();
  const filtered = _items.filter((it) => {
    if (_filterChamber !== 'all' && it.chamber !== _filterChamber) return false;
    if (_filterSource !== 'all' && sourceForItem(it) !== _filterSource) return false;
    const date = String(it.at || '').slice(0, 10);
    if (_dateFrom && date < _dateFrom) return false;
    if (_dateTo && date > _dateTo) return false;
    if (query && !`${it.summary} ${it.type} ${it.filename}`.toLowerCase().includes(query)) return false;
    return true;
  });

  if (_loading) {
    return h('div', { class: 'archive-list' }, [h('div', { class: 'loading-line' })]);
  }
  if (!filtered.length) {
    return h('div', { class: 'archive-list empty muted center', style: { padding: '40px' } }, [
      _items.length === 0 && _filterChamber === 'all'
        ? 'No archived items yet. Save a draw or a decision to begin.'
        : 'No items match this filter.',
    ]);
  }
  return h('ul', { class: 'archive-list' }, filtered.map((it) => h('li', {
    class: 'archive-row' + (_selectedItem?.path === it.path ? ' active' : ''),
    role: 'button',
    tabindex: 0,
    onclick: () => { _selectedItem = it; render(); },
    onkeydown: (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        _selectedItem = it;
        render();
      }
    },
  }, [
    h('span', { class: 'archive-chamber mono small' }, [it.chamber]),
    h('span', { class: 'archive-summary' }, [it.summary]),
    h('span', { class: 'archive-time small muted mono' }, [it.at ? humanDate(it.at) : '—']),
  ])));
}

function sourceOptions() {
  const sources = new Set(_items.map(sourceForItem).filter(Boolean));
  return [['all', 'All sources'], ...Array.from(sources).sort().map((source) => [source, source])];
}

function sourceForItem(item) {
  return item.data?.provenance?.source_id
    || item.data?.cards?.[0]?.provenance?.source_id
    || item.data?.prompt?.provenance?.source_id
    || '';
}

function buildDetail() {
  const it = _selectedItem;
  const isDiary = it.type === 'diary-entry';
  return h('aside', { class: 'archive-detail panel' }, [
    h('div', { class: 'spread' }, [
      h('h3', { style: { margin: 0 } }, [it.summary]),
      h('span', { class: 'badge' }, [it.chamber]),
    ]),
    h('div', { class: 'small muted mono' }, [it.path]),
    h('hr', { class: 'hr' }),
    isDiary
      ? h('div', { class: 'archive-diary-body' }, [
          h('div', { class: 'archive-diary-meta small muted' }, [
            `prompt: "${truncate(it.data.question || '', 80)}" · word: ${it.data.word || ''} · number: ${it.data.number || ''}`,
          ]),
          h('pre', { class: 'archive-diary-text mono' }, [it.data.body || '(empty)']),
        ])
      : h('details', { open: true }, [
          h('summary', null, ['payload']),
          h('pre', { class: 'mono', style: { maxHeight: '400px', overflow: 'auto' } }, [JSON.stringify(it.data, null, 2)]),
        ]),
  ]);
}

function truncate(value, length) {
  const text = String(value);
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}
