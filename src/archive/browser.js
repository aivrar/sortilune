/**
 * Unified Archive browser. Walks every chamber subfolder under archive/,
 * reads the JSON / Markdown front matter, builds a single chronological
 * timeline, and lets the user filter.
 */

import { h, clear } from '../lib/dom.js';
import { humanDate } from '../lib/format.js';
import { toast } from '../lib/notify.js';
import { ARCHIVE_CHAMBERS, archiveRepository } from './repository.js';
import { EmptyState, Skeleton } from '../ui/primitives.js';

export const id = 'archive';

const CHAMBER_DIRS = [...ARCHIVE_CHAMBERS];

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
  _items = await archiveRepository.list();
  _loadErrors = _items.filter((item) => item.status === 'error').length;
  _selectedItem = selectedPath ? _items.find((item) => item.path === selectedPath) || null : null;
  _loading = false;
  render();
}

function render() {
  if (!_rootEl) return;
  const filtered = filteredItems();
  clear(_rootEl);
  const archiveUsesSinglePane = _loading || filtered.length === 0;
  const selectedItemIsVisible = _selectedItem && filtered.some((item) => item.path === _selectedItem.path);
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
        'aria-label': 'Filter by entropy source',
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
      filtersAreActive() ? h('button', {
        class: 'btn btn-ghost',
        type: 'button',
        onclick: clearFilters,
      }, ['Clear filters']) : null,
    ]),
    _loadErrors ? h('p', { class: 'archive-warning small bad' }, [
      `${_loadErrors} archive file${_loadErrors === 1 ? '' : 's'} could not be read. The files were left untouched.`,
    ]) : null,
    h('div', { class: `archive-body${archiveUsesSinglePane ? ' archive-body-single' : ''}` }, [
      buildTimeline(filtered),
      archiveUsesSinglePane
        ? null
        : selectedItemIsVisible ? buildDetail() : h('aside', { class: 'archive-detail-empty muted small center' }, ['Pick an item to see details.']),
    ]),
  ]);
  _rootEl.appendChild(frame);
}

async function openArchiveFolder() {
  try {
    const path = await archiveRepository.reveal();
    toast(`Opened ${path}`, 'success');
  } catch (e) {
    toast(`Could not open archive: ${e.message || e}`, 'danger');
  }
}

function filteredItems() {
  const query = _search.trim().toLowerCase();
  return _items.filter((it) => {
    if (_filterChamber !== 'all' && it.chamber !== _filterChamber) return false;
    if (_filterSource !== 'all' && sourceForItem(it) !== _filterSource) return false;
    const date = String(it.at || '').slice(0, 10);
    if (_dateFrom && date < _dateFrom) return false;
    if (_dateTo && date > _dateTo) return false;
    if (query && !`${it.summary} ${it.type} ${it.filename}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

function buildTimeline(filtered) {
  if (_loading) {
    return h('div', { class: 'archive-list archive-state' }, [Skeleton(6)]);
  }
  if (!filtered.length) {
    return h('div', { class: 'archive-list archive-state' }, [
      _items.length === 0 && _filterChamber === 'all'
        ? EmptyState('Nothing archived yet', 'Save a chamber result and it will appear here with its provenance intact.')
        : EmptyState('No matching records', 'Change or clear a filter to see more of the archive.'),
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
  if (_filterSource !== 'all') sources.add(_filterSource);
  return [['all', 'All sources'], ...Array.from(sources).sort().map((source) => [source, source])];
}

function filtersAreActive() {
  return _filterChamber !== 'all' || _filterSource !== 'all' || Boolean(_dateFrom || _dateTo || _search);
}

function clearFilters() {
  _filterChamber = 'all';
  _filterSource = 'all';
  _dateFrom = '';
  _dateTo = '';
  _search = '';
  _selectedItem = null;
  render();
}

function sourceForItem(item) {
  if (item.status === 'error') return '';
  return item.provenance?.[0]?.source?.id || '';
}

function buildDetail() {
  const it = _selectedItem;
  if (it.status === 'error') {
    return h('aside', { class: 'archive-detail panel' }, [
      h('div', { class: 'spread' }, [
        h('h3', { style: { margin: 0 } }, ['Recoverable archive error']),
        h('span', { class: 'badge bad' }, ['file unchanged']),
      ]),
      h('div', { class: 'small muted mono' }, [it.path]),
      h('p', { class: 'bad', role: 'alert' }, [it.error]),
      h('p', { class: 'small muted' }, ['Sortilune did not modify or delete this file. Repair it externally, then reload the Archive.']),
    ]);
  }
  const isDiary = it.type === 'diary-entry';
  const diaryPayload = isDiary && it.payload && typeof it.payload === 'object' && !Array.isArray(it.payload)
    ? it.payload
    : {};
  const diaryPrompt = diaryPayload.prompt && typeof diaryPayload.prompt === 'object' && !Array.isArray(diaryPayload.prompt)
    ? diaryPayload.prompt
    : diaryPayload;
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
            `prompt: "${truncate(diaryPrompt.question || '', 80)}" · word: ${diaryPrompt.word || ''} · number: ${diaryPrompt.number || ''}`,
          ]),
          h('pre', { class: 'archive-diary-text mono' }, [typeof diaryPayload.body === 'string' && diaryPayload.body ? diaryPayload.body : '(empty)']),
        ])
      : h('details', { open: true }, [
          h('summary', null, ['record']),
          h('pre', { class: 'mono', style: { maxHeight: '400px', overflow: 'auto' } }, [JSON.stringify(it.record, null, 2)]),
        ]),
  ]);
}

function truncate(value, length) {
  const text = String(value);
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}
