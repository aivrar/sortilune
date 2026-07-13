/** Archive v2: indexed, annotatable, relationship-aware local history. */

import { h, clear } from '../lib/dom.js';
import { humanDate } from '../lib/format.js';
import { go } from '../lib/nav.js';
import { toast } from '../lib/notify.js';
import { createReceipt, downloadReceipt } from '../receipts/receipt.ts';
import { getState } from '../lib/state.js';
import { Dialog, EmptyState, Skeleton } from '../ui/primitives.js';
import { ARCHIVE_CHAMBERS } from './repository.js';
import { archiveThumbnail } from './thumbnail.js';
import { archiveWorkspace } from './workspace.js';

export const id = 'archive';

const VIEWS = ['timeline', 'calendar', 'gallery', 'collections'];
const PAGE_SIZE = 100;

let _rootEl = null;
let _context = null;
let _unsubscribe = null;
let _routeRecordId = '';
let _routeRecordPath = '';
let _view = 'timeline';
let _search = '';
let _filterChamber = 'all';
let _filterSource = 'all';
let _filterType = 'all';
let _filterPack = 'all';
let _filterProject = 'all';
let _filterCollection = 'all';
let _favoriteOnly = false;
let _errorsOnly = false;
let _includeHidden = false;
let _dateFrom = '';
let _dateTo = '';
let _selectedPath = null;
let _selectedPaths = new Set();
let _page = 0;
let _calendarMonth = localIsoDate().slice(0, 7);
let _calendarSelectedDay = '';
const _assetState = new Map();

export async function mount(rootEl, context, route) {
  _rootEl = rootEl;
  _context = context;
  _routeRecordId = route?.params?.record_id || '';
  _routeRecordPath = route?.params?.record_path || '';
  if (route?.params?.project_id) _filterProject = route.params.project_id;
  archiveWorkspace.setSearchDiaryBody(getState().searchDiaryBody);
  _unsubscribe = archiveWorkspace.subscribe(() => render());
  render();
  await archiveWorkspace.load();
  selectRouteRecord();
  render();
}

export function unmount() {
  _unsubscribe?.();
  _unsubscribe = null;
  archiveWorkspace.stop();
  _rootEl = null;
  _context = null;
  _selectedPath = null;
  _selectedPaths = new Set();
  _assetState.clear();
}

function selectRouteRecord() {
  if (!_routeRecordId && !_routeRecordPath) return;
  const match = archiveWorkspace.items.find((item) => item.status === 'ok'
    && (_routeRecordPath ? item.path === _routeRecordPath : item.id === _routeRecordId));
  if (match) _selectedPath = match.path;
}

function render() {
  if (!_rootEl) return;
  const health = archiveWorkspace.health;
  const items = filteredItems();
  const selected = _selectedPath ? archiveWorkspace.items.find((item) => item.path === _selectedPath) : null;
  const selectedUnavailable = Boolean(_selectedPath && !selected);
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  _page = Math.min(_page, totalPages - 1);
  const pageItems = items.slice(_page * PAGE_SIZE, (_page + 1) * PAGE_SIZE);
  clear(_rootEl);
  _rootEl.append(h('div', { class: 'chamber-frame full-bleed reveal archive-v2' }, [
    buildHeader(health),
    buildViewToolbar(),
    buildFilters(),
    buildActiveFilters(),
    buildHealthNotice(health),
    buildProjectTimeline(items),
    buildOnThisDay(),
    _selectedPaths.size ? buildSelectionBar() : null,
    h('div', { class: `archive-workspace${selected || selectedUnavailable ? ' has-detail' : ''}` }, [
      h('main', { class: 'archive-results', 'aria-label': `${capitalize(_view)} Archive view` }, [
        health.status === 'loading' && archiveWorkspace.items.length === 0
          ? h('div', { class: 'archive-state' }, [Skeleton(6)])
          : buildView(pageItems, items),
        ['timeline', 'gallery'].includes(_view) && items.length > PAGE_SIZE
          ? buildPagination(totalPages, items.length)
          : null,
      ]),
      selected ? buildDetail(selected) : selectedUnavailable ? buildUnavailableDetail(_selectedPath) : null,
    ]),
  ]));
}

function buildHeader(health) {
  return h('header', { class: 'archive-header' }, [
    h('div', null, [
      h('div', { class: 'chamber-id' }, ['Archive · local indexed history']),
      h('h1', { class: 'chamber-title-big', 'data-page-title': 'true' }, ['Archive']),
      h('p', { class: 'chamber-tagline' }, [
        health.status === 'loading'
          ? 'Reading local history…'
          : `${health.source_count} record${health.source_count === 1 ? '' : 's'} · ${health.error_count} read error${health.error_count === 1 ? '' : 's'}`,
      ]),
    ]),
    h('div', { class: 'archive-header-actions' }, [
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: openArchiveFolder }, ['Open folder']),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: rebuildArchive }, ['Rebuild']),
    ]),
  ]);
}

function buildViewToolbar() {
  return h('div', { class: 'archive-viewbar', role: 'group', 'aria-label': 'Archive view' }, VIEWS.map((view) => h('button', {
    class: 'archive-view-option',
    type: 'button',
    'aria-pressed': _view === view ? 'true' : 'false',
    onclick: () => {
      _view = view;
      _page = 0;
      render();
    },
  }, [view === 'timeline' ? 'Timeline' : capitalize(view)])));
}

function buildFilters() {
  return h('section', { class: 'archive-filter-panel', 'aria-label': 'Archive filters' }, [
    h('label', { class: 'archive-search' }, [
      h('span', { class: 'archive-filter-label' }, ['Search Archive']),
      h('input', {
        class: 'input', type: 'search', placeholder: 'Search titles, prompts, tags, projects…', value: _search,
        'data-archive-search': 'true',
        oninput: preserveSearchInput((value) => { _search = value; _page = 0; }),
      }),
    ]),
    filterSelect('Chamber', _filterChamber, [['all', 'All chambers'], ...ARCHIVE_CHAMBERS.map((value) => [value, capitalize(value)])], (value) => { _filterChamber = value; }),
    filterSelect('Type', _filterType, optionsFor('type', 'All types'), (value) => { _filterType = value; }),
    filterSelect('Source', _filterSource, optionsFor('source', 'All sources'), (value) => { _filterSource = value; }),
    h('button', {
      class: `archive-filter-toggle${_favoriteOnly ? ' active' : ''}`, type: 'button',
      'aria-pressed': _favoriteOnly ? 'true' : 'false',
      onclick: () => { _favoriteOnly = !_favoriteOnly; _page = 0; render(); },
    }, ['★ Favorites']),
    h('button', {
      class: `archive-filter-toggle${_errorsOnly ? ' active' : ''}`, type: 'button',
      'aria-pressed': _errorsOnly ? 'true' : 'false',
      onclick: () => { _errorsOnly = !_errorsOnly; _page = 0; render(); },
    }, ['Read errors']),
    h('button', {
      class: `archive-filter-toggle${_includeHidden ? ' active' : ''}`, type: 'button',
      'aria-pressed': _includeHidden ? 'true' : 'false',
      onclick: () => { _includeHidden = !_includeHidden; _page = 0; render(); },
    }, [_includeHidden ? 'Hidden shown' : 'Show hidden']),
    h('details', { class: 'archive-more-filters' }, [
      h('summary', null, ['More filters']),
      h('div', { class: 'archive-more-filter-grid' }, [
        filterSelect('Pack', _filterPack, optionsFor('pack', 'All packs'), (value) => { _filterPack = value; }),
        filterSelect('Project', _filterProject, optionsFor('project', 'All projects'), (value) => { _filterProject = value; }),
        filterSelect('Collection', _filterCollection, collectionOptions(), (value) => { _filterCollection = value; }),
        dateFilter('From', _dateFrom, (value) => { _dateFrom = value; }),
        dateFilter('To', _dateTo, (value) => { _dateTo = value; }),
      ]),
    ]),
  ]);
}

function filterSelect(label, value, options, update) {
  return h('label', { class: 'archive-filter-control' }, [
    h('span', { class: 'archive-filter-label' }, [label]),
    h('select', {
      class: 'select', value, 'aria-label': `Filter by ${label.toLowerCase()}`,
      onchange: (event) => { update(event.target.value); _page = 0; render(); },
    }, options.map(([optionValue, text]) => h('option', {
      value: optionValue,
      selected: optionValue === value ? true : null,
    }, [text]))),
  ]);
}

function dateFilter(label, value, update) {
  return h('label', { class: 'archive-date-control small muted' }, [label, h('input', {
    class: 'input', type: 'date', value,
    onchange: (event) => { update(event.target.value); _page = 0; render(); },
  })]);
}

function buildActiveFilters() {
  const filters = activeFilters();
  if (!filters.length) return null;
  return h('div', { class: 'archive-active-filters', 'aria-label': 'Active filters' }, [
    h('span', { class: 'small muted' }, ['Active']),
    ...filters.map(({ label, clear: reset }) => h('button', {
      class: 'archive-filter-chip', type: 'button', 'aria-label': `Remove filter ${label}`,
      onclick: () => { reset(); _page = 0; render(); },
    }, [label, ' ×'])),
    h('button', { class: 'btn btn-ghost archive-clear-filters', type: 'button', onclick: clearFilters }, ['Clear all']),
  ]);
}

function activeFilters() {
  const filters = [];
  if (_search) filters.push({ label: `Search: ${truncate(_search, 28)}`, clear: () => { _search = ''; } });
  if (_filterChamber !== 'all') filters.push({ label: `Chamber: ${_filterChamber}`, clear: () => { _filterChamber = 'all'; } });
  if (_filterType !== 'all') filters.push({ label: `Type: ${_filterType}`, clear: () => { _filterType = 'all'; } });
  if (_filterSource !== 'all') filters.push({ label: `Source: ${_filterSource}`, clear: () => { _filterSource = 'all'; } });
  if (_filterPack !== 'all') filters.push({ label: `Pack: ${_filterPack}`, clear: () => { _filterPack = 'all'; } });
  if (_filterProject !== 'all') filters.push({ label: `Project: ${projectName(_filterProject)}`, clear: () => { _filterProject = 'all'; } });
  if (_filterCollection !== 'all') filters.push({ label: `Collection: ${collectionName(_filterCollection)}`, clear: () => { _filterCollection = 'all'; } });
  if (_favoriteOnly) filters.push({ label: 'Favorites', clear: () => { _favoriteOnly = false; } });
  if (_errorsOnly) filters.push({ label: 'Read errors', clear: () => { _errorsOnly = false; } });
  if (_includeHidden) filters.push({ label: 'Hidden shown', clear: () => { _includeHidden = false; } });
  if (_dateFrom) filters.push({ label: `From ${_dateFrom}`, clear: () => { _dateFrom = ''; } });
  if (_dateTo) filters.push({ label: `To ${_dateTo}`, clear: () => { _dateTo = ''; } });
  return filters;
}

function buildHealthNotice(health) {
  const notices = [];
  if (health.watcher === 'unavailable') notices.push('Automatic refresh is unavailable; use Rebuild after external file changes.');
  if (health.annotation_error) notices.push(`${health.annotation_error} Annotation editing is disabled so the file is not overwritten.`);
  if (health.last_error && !health.last_error.includes('Automatic Archive refresh')) notices.push(health.last_error);
  if (!notices.length) return null;
  return h('div', { class: 'archive-health-notice', role: 'status' }, notices.map((notice) => h('p', null, [notice])));
}

function buildProjectTimeline(items) {
  if (_filterProject === 'all') return null;
  const project = _context?.projects?.repository?.get?.(_filterProject) || null;
  const normalized = items.filter((item) => item.status === 'ok');
  const name = project?.name || projectName(_filterProject);
  const ordered = project
    ? project.steps.map((step) => ({
        step,
        item: step.record_reference
          ? normalized.find((candidate) => candidate.id === step.record_reference.id) || null
          : null,
      }))
    : normalized.map((item) => ({
        step: {
          title: relationText(item, 'step_title') || capitalize(item.chamber),
          status: 'completed',
          record_reference: { summary: item.summary },
        },
        item,
      }));
  return h('section', { class: 'archive-project-timeline panel', 'aria-labelledby': 'archive-project-title' }, [
    h('div', { class: 'archive-project-heading' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, [project ? `${project.template.name} · linked history` : 'Retained project history']),
        h('h2', { id: 'archive-project-title' }, [name]),
        h('p', { class: 'muted' }, [project
          ? `${normalized.length} related Archive record${normalized.length === 1 ? '' : 's'} · ${project.status}`
          : `${normalized.length} Archive record${normalized.length === 1 ? ' remains' : 's remain'} after the mutable project was removed.`]),
      ]),
      project ? h('button', {
        class: 'btn', type: 'button', onclick: () => void _context?.navigate?.('projects', { project_id: project.id }),
      }, ['Open project']) : h('span', { class: 'badge' }, ['Project removed']),
    ]),
    h('ol', { class: 'archive-project-steps' }, ordered.map(({ step, item }, index) => h('li', {
      class: `archive-project-step is-${step.status}`,
    }, [
      h('span', { class: 'archive-project-step-number', 'aria-hidden': 'true' }, [step.status === 'completed' ? '✓' : step.status === 'skipped' ? '–' : String(index + 1)]),
      h('span', { class: 'archive-project-step-copy' }, [
        h('strong', null, [step.title]),
        h('span', { class: 'small muted' }, [item?.summary || step.record_reference?.summary || (step.status === 'skipped' ? 'Skipped' : 'No Archive result yet')]),
      ]),
      item ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => selectItem(item.path) }, ['Open record']) : null,
    ]))),
  ]);
}

function buildOnThisDay() {
  if (!getState().onThisDay) return null;
  const today = localIsoDate().slice(5, 10);
  const currentYear = new Date().getFullYear().toString();
  const memories = archiveWorkspace.search('', 'all', false)
    .filter((item) => item.status === 'ok' && item.at.slice(5, 10) === today && item.at.slice(0, 4) !== currentYear)
    .slice(0, 4);
  if (!memories.length) return null;
  return h('section', { class: 'archive-on-this-day panel', 'aria-labelledby': 'archive-memory-title' }, [
    h('div', null, [
      h('div', { class: 'chamber-id' }, ['Optional memory']),
      h('h2', { id: 'archive-memory-title' }, ['On this day']),
    ]),
    h('div', { class: 'archive-memory-list' }, memories.map((item) => h('button', {
      class: 'archive-memory', type: 'button', onclick: () => selectItem(item.path),
    }, [h('strong', null, [displayTitle(item)]), h('span', { class: 'small muted mono' }, [item.at.slice(0, 4)]),]))),
  ]);
}

function buildSelectionBar() {
  return h('div', { class: 'archive-selection-bar', role: 'status' }, [
    h('strong', null, [`${_selectedPaths.size} selected`]),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: prepareExportSelection }, ['Prepare export']),
    h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { _selectedPaths.clear(); render(); } }, ['Clear selection']),
  ]);
}

function buildView(pageItems, allItems) {
  if (!allItems.length) {
    return EmptyState(
      archiveWorkspace.items.length ? 'No matching records' : 'Nothing archived yet',
      archiveWorkspace.items.length ? 'Change or clear a filter to see more local history.' : 'Save a chamber result and it will appear here with its provenance intact.',
      activeFilters().length ? h('button', { class: 'btn', type: 'button', onclick: clearFilters }, ['Clear filters']) : undefined,
    );
  }
  if (_view === 'calendar') return buildCalendar(allItems);
  if (_view === 'gallery') return buildGallery(pageItems);
  if (_view === 'collections') return buildCollections(allItems);
  return buildTimeline(pageItems);
}

function buildTimeline(items) {
  return h('ol', { class: 'archive-list' }, items.map((item) => h('li', {
    class: `archive-row${_selectedPath === item.path ? ' active' : ''}${item.status === 'error' ? ' error' : ''}`,
  }, [
    selectionCheckbox(item),
    h('button', { class: 'archive-row-main', type: 'button', onclick: () => selectItem(item.path) }, [
      h('span', { class: 'archive-chamber mono small' }, [item.chamber]),
      h('span', { class: 'archive-summary' }, [displayTitle(item)]),
      h('span', { class: 'archive-row-badges' }, itemBadges(item)),
      h('time', { class: 'archive-time small muted mono', datetime: item.at }, [displayItemDate(item)]),
    ]),
  ])));
}

function buildGallery(items) {
  return h('ul', { class: 'archive-gallery' }, items.map((item) => {
    if (item.status === 'error') return h('li', { class: 'archive-gallery-card error' }, [
      selectionCheckbox(item),
      h('button', { class: 'archive-gallery-main', type: 'button', onclick: () => selectItem(item.path) }, [
        h('div', { class: 'archive-thumbnail archive-thumbnail-error', role: 'img', 'aria-label': 'Unreadable record preview' }, ['!']),
        h('span', { class: 'archive-gallery-copy' }, [
          h('strong', null, [item.summary]),
          h('span', { class: 'small bad' }, ['Read error']),
        ]),
      ]),
    ]);
    const thumbnail = archiveThumbnail(item);
    ensureAssetStatuses(item);
    return h('li', { class: `archive-gallery-card${_selectedPath === item.path ? ' active' : ''}` }, [
      selectionCheckbox(item),
      h('button', { class: 'archive-gallery-main', type: 'button', onclick: () => selectItem(item.path) }, [
        h('div', {
          class: 'archive-thumbnail', role: 'img', 'aria-label': thumbnail.label,
          style: {
            '--thumb-hue': thumbnail.hue,
            '--thumb-hue-2': thumbnail.secondaryHue,
            '--thumb-angle': `${thumbnail.angle}deg`,
            '--thumb-orbit': `${thumbnail.orbit}%`,
          },
        }, [h('span', { 'aria-hidden': 'true' }, [thumbnail.mark])]),
        h('span', { class: 'archive-gallery-copy' }, [
          h('strong', null, [displayTitle(item)]),
          h('span', { class: 'small muted' }, [`${item.chamber} · ${humanDate(item.at)}`]),
          missingAssetCount(item) ? h('span', { class: 'small bad' }, [`${missingAssetCount(item)} missing asset${missingAssetCount(item) === 1 ? '' : 's'}`]) : null,
        ]),
      ]),
    ]);
  }));
}

function buildCalendar(items) {
  const cells = calendarCells(_calendarMonth);
  const recordsByDay = new Map();
  for (const item of items) {
    const date = item.at.slice(0, 10);
    const records = recordsByDay.get(date) || [];
    records.push(item);
    recordsByDay.set(date, records);
  }
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${_calendarMonth}-01T00:00:00Z`));
  const selectedDay = _calendarSelectedDay && _calendarSelectedDay.startsWith(_calendarMonth)
    ? _calendarSelectedDay
    : cells.find((date) => date.startsWith(_calendarMonth) && recordsByDay.has(date)) || `${_calendarMonth}-01`;
  _calendarSelectedDay = selectedDay;
  const dayItems = recordsByDay.get(selectedDay) || [];
  return h('div', { class: 'archive-calendar-layout' }, [
    h('section', { class: 'archive-calendar panel', 'aria-label': `Archive calendar for ${monthLabel}` }, [
      h('div', { class: 'archive-calendar-header' }, [
        h('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': 'Previous month', onclick: () => changeCalendarMonth(-1) }, ['‹']),
        h('h2', { class: 'archive-calendar-month', 'aria-live': 'polite' }, [monthLabel]),
        h('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': 'Next month', onclick: () => changeCalendarMonth(1) }, ['›']),
      ]),
      h('div', { class: 'archive-calendar-weekdays', 'aria-hidden': 'true' }, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => h('span', null, [day]))),
      h('div', { class: 'archive-calendar-grid', role: 'grid', 'aria-label': monthLabel }, cells.map((date, index) => {
        const dayRecords = recordsByDay.get(date) || [];
        const inMonth = date.startsWith(_calendarMonth);
        const label = `${date}; ${dayRecords.length} record${dayRecords.length === 1 ? '' : 's'}`;
        return h('div', { role: 'gridcell', class: 'archive-calendar-cell' }, [h('button', {
          class: `archive-calendar-day${inMonth ? '' : ' other-month'}${dayRecords.length ? ' has-records' : ''}${date === selectedDay ? ' selected' : ''}`,
          type: 'button', tabindex: date === selectedDay ? 0 : -1,
          'data-calendar-index': index,
          'data-calendar-date': date,
          'aria-label': label,
          'aria-selected': date === selectedDay ? 'true' : 'false',
          onclick: () => { _calendarSelectedDay = date; if (!inMonth) _calendarMonth = date.slice(0, 7); render(); },
          onkeydown: calendarKeydown,
        }, [
          h('span', { class: 'archive-calendar-number' }, [String(Number(date.slice(8, 10)))]),
          dayRecords.length ? h('span', { class: 'archive-calendar-count' }, [String(dayRecords.length)]) : null,
        ])]);
      })),
    ]),
    h('section', { class: 'archive-calendar-agenda', 'aria-labelledby': 'archive-agenda-title' }, [
      h('h3', { id: 'archive-agenda-title' }, [longDate(selectedDay)]),
      dayItems.length ? buildTimeline(dayItems) : EmptyState('No records this day', 'Choose a marked date to inspect its history.'),
    ]),
  ]);
}

function buildCollections(items) {
  const collections = archiveWorkspace.collectionList();
  const groupById = new Map(collections.map((collection) => [collection.id, { collection, items: [] }]));
  const unfiled = [];
  for (const item of items) {
    if (item.status !== 'ok') continue;
    let assigned = false;
    for (const collectionId of archiveWorkspace.annotationFor(item.id).collections) {
      const group = groupById.get(collectionId);
      if (!group) continue;
      group.items.push(item);
      assigned = true;
    }
    if (!assigned) unfiled.push(item);
  }
  const groups = [...groupById.values()].filter((group) => group.items.length > 0);
  if (!groups.length && !unfiled.length) return EmptyState('No collections yet', 'Annotate a record to create a collection and gather related history.');
  return h('div', { class: 'archive-collections' }, [
    ...groups.map(({ collection, items: groupItems }) => collectionCard(collection.id, collection.name, groupItems)),
    unfiled.length ? collectionCard('unfiled', 'Unfiled', unfiled) : null,
  ]);
}

function collectionCard(id, name, items) {
  return h('section', { class: 'archive-collection-card panel' }, [
    h('div', { class: 'spread' }, [
      h('div', null, [h('div', { class: 'chamber-id' }, ['Collection']), h('h2', null, [name])]),
      h('span', { class: 'badge' }, [String(items.length)]),
    ]),
    h('p', { class: 'muted small' }, [items.slice(0, 3).map(displayTitle).join(' · ')]),
    id !== 'unfiled' ? h('button', {
      class: 'btn btn-ghost', type: 'button', onclick: () => { _filterCollection = id; _view = 'timeline'; _page = 0; render(); },
    }, ['View collection']) : null,
  ]);
}

function buildDetail(item) {
  if (item.status === 'error') return h('aside', { class: 'archive-detail panel', 'aria-label': 'Record details' }, [
    detailCloseButton(),
    h('div', { class: 'spread' }, [h('h2', { tabindex: -1 }, ['Recoverable read error']), h('span', { class: 'badge bad' }, ['file unchanged'])]),
    h('div', { class: 'small muted mono selectable' }, [item.path]),
    h('p', { class: 'bad', role: 'alert' }, [item.error]),
    h('p', { class: 'small muted' }, ['Sortilune did not modify or delete this file. Repair it externally; automatic refresh will retry it, or use Rebuild.']),
  ]);
  ensureAssetStatuses(item);
  const annotation = archiveWorkspace.annotationFor(item.id);
  const relations = archiveWorkspace.relationsFor(item);
  const diaryPayload = item.type === 'diary-entry' ? objectValue(item.payload) : null;
  const diaryPrompt = diaryPayload ? objectValue(diaryPayload.prompt) : null;
  return h('aside', { class: 'archive-detail panel', 'aria-label': 'Record details' }, [
    detailCloseButton(),
    h('div', { class: 'archive-detail-heading' }, [
      h('div', null, [
        h('div', { class: 'archive-detail-kicker' }, [h('span', { class: 'badge' }, [item.chamber]), h('span', { class: 'small muted mono' }, [item.type])]),
        h('h2', { tabindex: -1 }, [displayTitle(item)]),
        annotation.title ? h('p', { class: 'small muted' }, [`Source title: ${item.summary}`]) : null,
      ]),
      h('div', { class: 'archive-detail-actions' }, [
        h('button', {
          class: `btn btn-ghost btn-icon${annotation.favorite ? ' active' : ''}`, type: 'button',
          'aria-label': annotation.favorite ? 'Remove from favorites' : 'Add to favorites',
          'aria-pressed': annotation.favorite ? 'true' : 'false',
          disabled: archiveWorkspace.health.annotation_error ? true : null,
          onclick: () => updateAnnotation(item.id, { favorite: !annotation.favorite }),
        }, [annotation.favorite ? '★' : '☆']),
        h('button', { class: 'btn btn-ghost', type: 'button', disabled: archiveWorkspace.health.annotation_error ? true : null, onclick: () => openAnnotationDialog(item) }, ['Annotate']),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => void exportArchiveReceipt(item) }, ['Export receipt']),
      ]),
    ]),
    h('div', { class: 'small muted mono selectable' }, [item.path]),
    annotation.tags.length ? h('div', { class: 'archive-tag-list' }, annotation.tags.map((tag) => h('span', { class: 'archive-tag' }, [tag]))) : null,
    h('dl', { class: 'archive-detail-facts' }, [
      fact('Created', item.at ? humanDate(item.at) : 'Unknown'),
      fact('Source', item.provenance[0]?.source.label || 'No source recorded'),
      fact('Format', item.legacy ? 'Legacy, normalized in memory' : `Archive record v${item.record.schema_version}`),
      fact('Record ID', item.id),
    ]),
    diaryPayload ? h('section', { class: 'archive-diary-body' }, [
      h('h3', null, ['Diary entry']),
      h('div', { class: 'archive-diary-meta small muted' }, [
        `Prompt: “${truncate(diaryPrompt?.question || '', 100)}” · word: ${diaryPrompt?.word || ''} · number: ${diaryPrompt?.number || ''}`,
      ]),
      h('pre', { class: 'archive-diary-text' }, [typeof diaryPayload.body === 'string' && diaryPayload.body ? diaryPayload.body : '(empty)']),
    ]) : null,
    buildPackReference(item.record.pack),
    buildRelations(relations),
    buildAssets(item),
    h('details', { class: 'archive-raw' }, [
      h('summary', null, ['Raw payload']),
      h('pre', { class: 'mono selectable' }, [JSON.stringify(item.record, null, 2)]),
    ]),
    h('button', {
      class: 'btn btn-ghost archive-hide-action', type: 'button', disabled: archiveWorkspace.health.annotation_error ? true : null,
      onclick: () => updateAnnotation(item.id, { hidden: !annotation.hidden }),
    }, [annotation.hidden ? 'Restore from hidden' : 'Hide from default views']),
  ]);
}

async function exportArchiveReceipt(item) {
  try {
    const receipt = await createReceipt({
      sourceKind: 'archive-record',
      sourceId: item.id,
      title: displayTitle(item),
      content: item.record,
    });
    downloadReceipt(receipt);
    toast('Portable receipt ready.', 'success');
  } catch (error) {
    toast(`Could not export receipt: ${error?.message || error}`, 'danger');
  }
}

function buildPackReference(pack) {
  if (!pack || typeof pack !== 'object') return null;
  if (typeof pack.version !== 'string') return h('section', { class: 'archive-pack-reference' }, [
    h('h3', null, ['Content pack']),
    h('p', { class: 'small muted' }, [`Legacy reference · ${pack.id} · version ${pack.version}`]),
  ]);
  return h('section', { class: 'archive-pack-reference' }, [
    h('div', { class: 'spread' }, [
      h('h3', null, ['Content pack']),
      h('span', { class: 'badge' }, ['snapshot preserved']),
    ]),
    h('dl', { class: 'archive-detail-facts small' }, [
      fact('Pack', pack.id),
      fact('Version', pack.version),
      fact('Selected item', pack.item_id),
      fact('Digest', pack.digest),
    ]),
    h('details', { class: 'archive-pack-snapshot' }, [
      h('summary', null, ['Selected content snapshot']),
      h('pre', { class: 'mono selectable' }, [JSON.stringify(pack.content_snapshot, null, 2)]),
    ]),
  ]);
}

function buildUnavailableDetail(path) {
  return h('aside', { class: 'archive-detail panel', 'aria-label': 'Record unavailable' }, [
    detailCloseButton(),
    h('div', { class: 'spread' }, [
      h('h2', { tabindex: -1 }, ['Record no longer available']),
      h('span', { class: 'badge bad' }, ['source changed']),
    ]),
    h('div', { class: 'small muted mono selectable' }, [path]),
    h('p', { role: 'status' }, ['The selected source file was moved or removed outside Sortilune. Your selection was preserved so the change is explicit.']),
    h('p', { class: 'small muted' }, ['Restore the file to this path or close this panel and choose another record.']),
  ]);
}

function buildRelations(relations) {
  if (!relations.length) return null;
  return h('section', { class: 'archive-relations', 'aria-labelledby': 'archive-relations-title' }, [
    h('h3', { id: 'archive-relations-title' }, ['Linked history']),
    h('ul', null, relations.map((view) => {
      if (view.relation.kind === 'project') {
        const name = relationMetadata(view.relation).project_name || projectName(view.relation.target_id);
        const step = relationMetadata(view.relation).step_title;
        const project = _context?.projects?.repository?.get?.(view.relation.target_id);
        return h('li', { class: `archive-relation archive-project-relation${project ? '' : ' dangling'}` }, [
          h('span', { class: 'archive-relation-kind small mono' }, ['outgoing · project']),
          h('span', { class: 'archive-project-relation-copy' }, [
            h('strong', null, [name]),
            step ? h('span', { class: 'small muted' }, [step]) : null,
          ]),
          project ? h('button', {
            class: 'archive-relation-link', type: 'button',
            onclick: () => void _context?.navigate?.('projects', { project_id: project.id }),
          }, ['Open project']) : h('span', { class: 'small muted' }, ['Project removed; record retained']),
        ]);
      }
      const related = view.direction === 'incoming' ? [view.source] : view.targets;
      return h('li', { class: `archive-relation${view.dangling ? ' dangling' : ''}` }, [
        h('span', { class: 'archive-relation-kind small mono' }, [`${view.direction} · ${view.relation.kind}`]),
        related.length
          ? related.map((target) => h('button', {
              class: 'archive-relation-link', type: 'button', onclick: () => navigateToRecord(target),
            }, [displayTitle(target)]))
          : h('span', { class: 'bad small' }, [`Missing target ${view.relation.target_id}`]),
      ]);
    })),
  ]);
}

function buildAssets(item) {
  if (!item.assets.length) return null;
  return h('section', { class: 'archive-assets', 'aria-labelledby': 'archive-assets-title' }, [
    h('h3', { id: 'archive-assets-title' }, ['Assets']),
    h('ul', null, item.assets.map((asset) => {
      const status = _assetState.get(asset.path) || 'checking';
      return h('li', { class: `archive-asset ${status}` }, [
        h('span', null, [asset.role]),
        h('span', { class: `small ${status === 'missing' ? 'bad' : 'muted'}` }, [
          status === 'present' ? `${asset.media_type} · ${asset.bytes} bytes`
            : status === 'missing' ? `Missing · ${asset.path}`
              : status === 'unknown' ? `Could not verify · ${asset.path}` : 'Checking…',
        ]),
      ]);
    })),
  ]);
}

function openAnnotationDialog(item) {
  const annotation = archiveWorkspace.annotationFor(item.id);
  const collections = archiveWorkspace.collectionList();
  const titleInput = h('input', { class: 'input', value: annotation.title || '', maxlength: 240 });
  const tagsInput = h('input', { class: 'input', value: annotation.tags.join(', '), maxlength: 2100, placeholder: 'moon, reflection, favorite' });
  const newCollection = h('input', { class: 'input', maxlength: 120, placeholder: 'New collection name' });
  const collectionChecks = collections.map((collection) => h('label', { class: 'archive-collection-check' }, [
    h('input', { type: 'checkbox', value: collection.id, checked: annotation.collections.includes(collection.id) ? true : null }),
    h('span', null, [collection.name]),
  ]));
  let dialog;
  const save = h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
    save.disabled = true;
    try {
      const collectionIds = collectionChecks
        .filter((label) => label.querySelector('input').checked)
        .map((label) => label.querySelector('input').value);
      await archiveWorkspace.updateAnnotation(item.id, {
        title: titleInput.value,
        tags: tagsInput.value.split(',').map((tag) => tag.trim()).filter(Boolean),
        collections: collectionIds,
      }, newCollection.value);
      toast('Archive annotation saved', 'success');
      dialog.close();
    } catch (error) {
      toast(`Could not save annotation: ${error?.message || error}`, 'danger');
      save.disabled = false;
    }
  } }, ['Save annotation']);
  dialog = Dialog({
    title: `Annotate ${item.summary}`,
    className: 'archive-annotation-dialog',
    initialFocus: titleInput,
    content: [
      h('label', { class: 'archive-dialog-field' }, [h('span', { class: 'label' }, ['Personal title']), titleInput]),
      h('label', { class: 'archive-dialog-field' }, [h('span', { class: 'label' }, ['Tags, comma separated']), tagsInput]),
      h('fieldset', { class: 'archive-collection-field' }, [
        h('legend', { class: 'label' }, ['Collections']),
        collectionChecks.length ? h('div', { class: 'archive-collection-checks' }, collectionChecks) : h('p', { class: 'small muted' }, ['No collections yet.']),
        newCollection,
      ]),
      h('div', { class: 'archive-dialog-actions' }, [save]),
    ],
  });
  dialog.open();
}

function filteredItems() {
  const items = archiveWorkspace.search(_search, _filterChamber, _includeHidden);
  return items.filter((item) => {
    if (_errorsOnly && item.status !== 'error') return false;
    if (item.status === 'error') {
      const date = item.at.slice(0, 10);
      if (_filterType !== 'all' || _filterSource !== 'all' || _filterPack !== 'all'
        || _filterProject !== 'all' || _filterCollection !== 'all' || _favoriteOnly) return false;
      if (_dateFrom && (!date || date < _dateFrom)) return false;
      if (_dateTo && (!date || date > _dateTo)) return false;
      return true;
    }
    const annotation = archiveWorkspace.annotationFor(item.id);
    const source = item.provenance[0]?.source.id || '';
    const pack = item.record.pack?.id || '';
    const project = item.relations.find((relation) => relation.kind === 'project')?.target_id || '';
    const date = item.at.slice(0, 10);
    if (_filterType !== 'all' && item.type !== _filterType) return false;
    if (_filterSource !== 'all' && source !== _filterSource) return false;
    if (_filterPack !== 'all' && pack !== _filterPack) return false;
    if (_filterProject !== 'all' && project !== _filterProject) return false;
    if (_filterCollection !== 'all' && !annotation.collections.includes(_filterCollection)) return false;
    if (_favoriteOnly && !annotation.favorite) return false;
    if (_dateFrom && date < _dateFrom) return false;
    if (_dateTo && date > _dateTo) return false;
    return true;
  });
}

function optionsFor(kind, allLabel) {
  if (kind === 'project') {
    const values = new Set();
    for (const item of archiveWorkspace.items) {
      if (item.status === 'error') continue;
      const project = item.relations.find((relation) => relation.kind === 'project')?.target_id;
      if (project) values.add(project);
    }
    return [['all', allLabel], ...[...values].sort((left, right) => projectName(left).localeCompare(projectName(right)))
      .map((value) => [value, projectName(value)])];
  }
  const values = new Set();
  for (const item of archiveWorkspace.items) {
    if (item.status === 'error') continue;
    if (kind === 'type') values.add(item.type);
    if (kind === 'source' && item.provenance[0]?.source.id) values.add(item.provenance[0].source.id);
    if (kind === 'pack' && item.record.pack?.id) values.add(item.record.pack.id);
  }
  return [['all', allLabel], ...[...values].sort().map((value) => [value, value])];
}

function projectName(projectId) {
  const stored = _context?.projects?.repository?.get?.(projectId)?.name;
  if (stored) return stored;
  for (const item of archiveWorkspace.items) {
    if (item.status === 'error') continue;
    const relation = item.relations.find((candidate) => candidate.kind === 'project' && candidate.target_id === projectId);
    const name = relation && relationMetadata(relation).project_name;
    if (name) return name;
  }
  return `Retained project · ${String(projectId).slice(0, 8)}`;
}

function relationMetadata(relation) {
  return relation?.metadata && typeof relation.metadata === 'object' && !Array.isArray(relation.metadata)
    ? relation.metadata
    : {};
}

function relationText(item, key) {
  const relation = item.relations.find((candidate) => candidate.kind === 'project' && candidate.target_id === _filterProject);
  const value = relation && relationMetadata(relation)[key];
  return typeof value === 'string' ? value : '';
}

function collectionOptions() {
  return [['all', 'All collections'], ...archiveWorkspace.collectionList().map((collection) => [collection.id, collection.name])];
}

function collectionName(id) {
  return archiveWorkspace.collectionList().find((collection) => collection.id === id)?.name || id;
}

function selectionCheckbox(item) {
  return h('label', { class: 'archive-select-record', onclick: (event) => event.stopPropagation() }, [
    h('span', { class: 'sr-only' }, [`Select ${displayTitle(item)}`]),
    h('input', {
      type: 'checkbox', checked: _selectedPaths.has(item.path) ? true : null,
      onchange: (event) => {
        if (event.target.checked) _selectedPaths.add(item.path);
        else _selectedPaths.delete(item.path);
        render();
      },
    }),
  ]);
}

function itemBadges(item) {
  if (item.status === 'error') return [h('span', { class: 'badge bad' }, ['error'])];
  const annotation = archiveWorkspace.annotationFor(item.id);
  return [
    annotation.favorite ? h('span', { class: 'badge badge-accent', 'aria-label': 'Favorite' }, ['★']) : null,
    annotation.hidden ? h('span', { class: 'badge' }, ['hidden']) : null,
    item.legacy ? h('span', { class: 'badge' }, ['legacy']) : null,
  ];
}

function displayTitle(item) {
  return item.status === 'ok' ? archiveWorkspace.annotationFor(item.id).title || item.summary : item.summary;
}

function displayItemDate(item) {
  if (!item.at) return '—';
  return item.status === 'error' ? item.at.slice(0, 10) : humanDate(item.at);
}

function selectItem(path) {
  _selectedPath = path;
  render();
  queueMicrotask(() => _rootEl?.querySelector('.archive-detail h2')?.focus?.({ preventScroll: true }));
}

function detailCloseButton() {
  return h('button', {
    class: 'archive-detail-close btn btn-ghost btn-icon', type: 'button', 'aria-label': 'Close record details',
    onclick: () => { _selectedPath = null; render(); },
  }, ['×']);
}

function navigateToRecord(record) {
  const params = { record_id: record.id };
  if (record.path.length <= 256) params.record_path = record.path;
  else {
    selectItem(record.path);
    return;
  }
  void go({ destination: 'archive', params });
}

async function updateAnnotation(recordId, patch) {
  try {
    await archiveWorkspace.updateAnnotation(recordId, patch);
  } catch (error) {
    toast(`Could not update annotation: ${error?.message || error}`, 'danger');
  }
}

function ensureAssetStatuses(item) {
  for (const asset of item.assets) {
    if (_assetState.has(asset.path)) continue;
    _assetState.set(asset.path, 'checking');
    void archiveWorkspace.assetExists(asset.path).then((exists) => {
      _assetState.set(asset.path, exists === null ? 'unknown' : exists ? 'present' : 'missing');
      if (_rootEl) render();
    }).catch(() => {
      _assetState.set(asset.path, 'unknown');
      if (_rootEl) render();
    });
  }
}

function missingAssetCount(item) {
  return item.assets.filter((asset) => _assetState.get(asset.path) === 'missing').length;
}

function prepareExportSelection() {
  const selected = archiveWorkspace.items.filter((item) => _selectedPaths.has(item.path));
  const manifest = {
    schema: 'sortilune.export-selection-handoff',
    schema_version: 1,
    created_at: new Date().toISOString(),
    records: selected.map((item) => ({ path: item.path, id: item.status === 'ok' ? item.id : null })),
  };
  try {
    sessionStorage.setItem('sortilune.export-selection.v1', JSON.stringify(manifest));
    toast(`${selected.length} record${selected.length === 1 ? '' : 's'} prepared for journal export`, 'success');
    void _context?.navigate?.('journal');
  } catch (error) {
    toast(`Could not prepare export selection: ${error?.message || error}`, 'danger');
  }
}

function buildPagination(totalPages, totalItems) {
  return h('nav', { class: 'archive-pagination', 'aria-label': 'Archive result pages' }, [
    h('button', { class: 'btn btn-ghost', type: 'button', disabled: _page === 0 ? true : null, onclick: () => { _page -= 1; render(); } }, ['Previous']),
    h('span', { class: 'small muted mono' }, [`Page ${_page + 1} of ${totalPages} · ${totalItems} records`]),
    h('button', { class: 'btn btn-ghost', type: 'button', disabled: _page >= totalPages - 1 ? true : null, onclick: () => { _page += 1; render(); } }, ['Next']),
  ]);
}

function calendarCells(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const start = new Date(first);
  start.setUTCDate(first.getUTCDate() - first.getUTCDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

function calendarKeydown(event) {
  const button = event.currentTarget;
  const index = Number(button.dataset.calendarIndex);
  let targetIndex;
  if (event.key === 'ArrowLeft') targetIndex = index - 1;
  else if (event.key === 'ArrowRight') targetIndex = index + 1;
  else if (event.key === 'ArrowUp') targetIndex = index - 7;
  else if (event.key === 'ArrowDown') targetIndex = index + 7;
  else if (event.key === 'Home') targetIndex = index - (index % 7);
  else if (event.key === 'End') targetIndex = index + (6 - (index % 7));
  else if (event.key === 'PageUp' || event.key === 'PageDown') {
    event.preventDefault();
    const step = event.key === 'PageUp' ? -1 : 1;
    changeCalendarMonth(event.shiftKey ? step * 12 : step, Number(button.dataset.calendarDate.slice(8, 10)));
    return;
  } else return;
  event.preventDefault();
  const target = _rootEl?.querySelector(`[data-calendar-index="${targetIndex}"]`);
  if (target) {
    _rootEl.querySelectorAll('[data-calendar-index]').forEach((day) => { day.tabIndex = day === target ? 0 : -1; });
    target.focus();
  } else if (targetIndex < 0 || targetIndex >= 42) {
    const dayOffset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1
      : event.key === 'ArrowUp' ? -7 : 7;
    moveCalendarFocus(button.dataset.calendarDate, dayOffset);
  }
}

function changeCalendarMonth(offset, day = 1) {
  const [year, month] = _calendarMonth.split('-').map(Number);
  const targetMonth = new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
  _calendarMonth = targetMonth;
  _calendarSelectedDay = `${targetMonth}-${String(Math.min(day, daysInMonth(targetMonth))).padStart(2, '0')}`;
  render();
  queueMicrotask(() => _rootEl?.querySelector(`[data-calendar-date="${_calendarSelectedDay}"]`)?.focus());
}

function moveCalendarFocus(date, dayOffset) {
  const target = new Date(`${date}T00:00:00Z`);
  target.setUTCDate(target.getUTCDate() + dayOffset);
  _calendarSelectedDay = target.toISOString().slice(0, 10);
  _calendarMonth = _calendarSelectedDay.slice(0, 7);
  render();
  queueMicrotask(() => _rootEl?.querySelector(`[data-calendar-date="${_calendarSelectedDay}"]`)?.focus());
}

function daysInMonth(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

function longDate(date) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

function localIsoDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function fact(term, value) {
  return [h('dt', null, [term]), h('dd', { class: term === 'Record ID' ? 'mono selectable' : '' }, [value])];
}

function preserveSearchInput(update) {
  return (event) => {
    const caret = event.target.selectionStart;
    update(event.target.value);
    render();
    const replacement = _rootEl?.querySelector('[data-archive-search="true"]');
    replacement?.focus();
    replacement?.setSelectionRange?.(caret, caret);
  };
}

function clearFilters() {
  _search = '';
  _filterChamber = 'all';
  _filterSource = 'all';
  _filterType = 'all';
  _filterPack = 'all';
  _filterProject = 'all';
  _filterCollection = 'all';
  _favoriteOnly = false;
  _errorsOnly = false;
  _includeHidden = false;
  _dateFrom = '';
  _dateTo = '';
  _page = 0;
  render();
}

async function openArchiveFolder() {
  try {
    const path = await archiveWorkspace.openFolder();
    toast(`Opened ${path}`, 'success');
  } catch (error) {
    toast(`Could not open Archive: ${error?.message || error}`, 'danger');
  }
}

async function rebuildArchive() {
  try {
    await archiveWorkspace.rebuild(true);
    toast('Archive index rebuilt from source files', 'success');
  } catch (error) {
    toast(`Archive rebuild failed: ${error?.message || error}`, 'danger');
  }
}

function objectValue(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function truncate(value, length) {
  const text = String(value);
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}

function capitalize(value) {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : '';
}
