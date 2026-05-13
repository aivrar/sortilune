/**
 * Unified Archive browser. Walks every chamber subfolder under archive/,
 * reads the JSON / Markdown front matter, builds a single chronological
 * timeline, and lets the user filter.
 */

import { h, clear } from '../lib/dom.js';
import { listDir, readJSON, readText, archiveRoot, isAvailable } from '../lib/fs.js';
import { humanDate, shortHash } from '../lib/format.js';

const CHAMBER_DIRS = ['oracle', 'decider', 'diary', 'constraint', 'canvas', 'symphony', 'beacon', 'lottery'];

let _rootEl = null;
let _items = [];
let _filterChamber = 'all';
let _loading = false;
let _selectedItem = null;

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
  _loading = true;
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
            _items.push({
              chamber: dir,
              filename: e.name,
              path: fullPath,
              summary: data.human_summary || `${data.type || dir} entry`,
              type: data.type || dir,
              at: data.drawn_at || data.sealed_at || data.started_at || extractDate(e.name),
              data,
            });
          } catch {}
        } else if (e.name.endsWith('.md') && dir === 'diary') {
          try {
            const text = await readText(fullPath);
            if (text == null) continue;
            const { meta, body } = parseFrontmatter(text);
            _items.push({
              chamber: dir,
              filename: e.name,
              path: fullPath,
              summary: meta.question ? `Diary: "${truncate(meta.question, 60)}"` : `Diary entry for ${meta.date || e.name.replace('.md', '')}`,
              type: 'diary-entry',
              at: meta.drawn_at || meta.date || extractDate(e.name),
              data: { ...meta, body, type: 'diary-entry' },
            });
          } catch {}
        }
      }
    } catch {
      /* directory may not exist yet */
    }
  }
  _items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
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
      h('button', { class: 'btn btn-ghost', onclick: () => load() }, ['Reload']),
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
    h('div', { class: 'archive-body' }, [
      buildTimeline(),
      _selectedItem ? buildDetail() : h('aside', { class: 'archive-detail-empty muted small center' }, ['Pick an item to see details.']),
    ]),
  ]);
  _rootEl.appendChild(frame);
}

function buildTimeline() {
  const filtered = _filterChamber === 'all'
    ? _items
    : _items.filter((it) => it.chamber === _filterChamber);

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
    onclick: () => { _selectedItem = it; render(); },
  }, [
    h('span', { class: 'archive-chamber mono small' }, [it.chamber]),
    h('span', { class: 'archive-summary' }, [it.summary]),
    h('span', { class: 'archive-time small muted mono' }, [it.at ? humanDate(it.at) : '—']),
  ])));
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

function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const mm = line.match(/^(\w+):\s*(.*)$/);
    if (!mm) continue;
    let v = mm[2].trim();
    // strip surrounding quotes
    if (v.startsWith('"') && v.endsWith('"')) {
      try { v = JSON.parse(v); } catch {}
    }
    meta[mm[1]] = v;
  }
  return { meta, body: m[2].trim() };
}

function truncate(s, n) { return String(s).length <= n ? s : String(s).slice(0, n - 1) + '…'; }
function extractDate(filename) {
  const m = String(filename).match(/^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d+Z)/);
  if (m) return m[1].replace(/-(\d{2})-(\d{2})-(\d+)Z/, ':$1:$2.$3Z');
  const d = String(filename).match(/^(\d{4}-\d{2}-\d{2})/);
  return d ? d[1] + 'T00:00:00Z' : '';
}
