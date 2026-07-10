/**
 * The Diary chamber.
 * Daily-sticky prompt drawn from a NIST beacon pulse: question, word, number,
 * color, cardinal direction. Free-form Markdown entry below. Autosaves to
 * archive/diary/<date>.md with YAML frontmatter.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { localDateKey, hexToBytes } from '../../lib/format.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { convert } from '../../lib/entropy/convert.js';

const meta = CHAMBER_BY_ID['diary'];
export const id = 'diary';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

const DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const PROMPT_KEY = 'sortilune.diary.prompts.v1';
const ENTRY_KEY  = 'sortilune.diary.entries.v1';

let _ctx = null;
let _today = localDateKey();
let _selectedDate = _today;
let _todayPrompt = null;      // { question, word, number, color, direction, provenance, drawn_at }
let _entryText = '';
let _drawing = false;
let _saveTimer = null;
let _prompts = [];
let _words = [];
let _entriesIndex = {};       // date → { hasPrompt, hasText }

export async function mount(rootEl, ctx) {
  _ctx = ctx;
  const previousToday = _today;
  _today = localDateKey();
  if (_selectedDate === previousToday) _selectedDate = _today;
  await loadLibraries();
  hydrateFromLocal();
  render(rootEl);
}

export async function unmount() {
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = null;
    persistEntry(_selectedDate, _entryText);
    if (_todayPrompt) await saveToArchive({ silent: true });
  }
  _ctx = null;
}

async function loadLibraries() {
  try {
    const pmod = await import('./prompts.json');
    _prompts = pmod.default || pmod;
  } catch { _prompts = []; }
  try {
    const wmod = await import('./words.json');
    _words = wmod.default || wmod;
  } catch { _words = []; }
}

function hydrateFromLocal() {
  try {
    const prompts = JSON.parse(localStorage.getItem(PROMPT_KEY) || '{}');
    const entries = JSON.parse(localStorage.getItem(ENTRY_KEY) || '{}');
    _todayPrompt = prompts[_selectedDate] || null;
    _entryText = entries[_selectedDate] || '';
    _entriesIndex = {};
    for (const k of new Set([...Object.keys(prompts), ...Object.keys(entries)])) {
      _entriesIndex[k] = { hasPrompt: !!prompts[k], hasText: !!entries[k] };
    }
  } catch {
    _todayPrompt = null;
    _entryText = '';
  }
}

function persistPrompt(date, prompt) {
  try {
    const all = JSON.parse(localStorage.getItem(PROMPT_KEY) || '{}');
    all[date] = prompt;
    localStorage.setItem(PROMPT_KEY, JSON.stringify(all));
  } catch (e) { console.error(e); }
}

function persistEntry(date, text) {
  try {
    const all = JSON.parse(localStorage.getItem(ENTRY_KEY) || '{}');
    if (text) all[date] = text; else delete all[date];
    localStorage.setItem(ENTRY_KEY, JSON.stringify(all));
  } catch (e) { console.error(e); }
}

function render(rootEl) {
  clear(rootEl);
  const frame = h('div', { class: 'chamber-frame full-bleed reveal' }, [
    h('div', { class: 'diary-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 03/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
      h('div', { class: 'diary-date row' }, [
        h('span', { class: 'small muted' }, ['Date']),
        h('input', { type: 'date', class: 'input', value: _selectedDate, max: _today,
          onchange: (e) => switchDate(rootEl, e.target.value) }),
      ]),
    ]),

    h('details', { class: 'chamber-intro', open: !_todayPrompt }, [
      h('summary', null, ['What is the Diary?']),
      h('div', { class: 'chamber-intro-body' }, [
        h('p', null, [
          h('strong', null, ['A daily journal where the day’s prompt is drawn from a moment in physical time.']),
          ' Each day’s entry is anchored to a NIST randomness beacon pulse, and the universe gives you five things to write against.',
        ]),
        h('h4', null, ['Today’s prompt has five components']),
        h('ul', null, [
          h('li', null, [h('strong', null, ['the question']), ' — one of ~200 reflective prompts. ', h('em', { class: 'muted' }, ['"What did today insist on, that you almost overlooked?"'])]),
          h('li', null, [h('strong', null, ['the word']), ' — one of ~650 evocative single words. ', h('em', { class: 'muted' }, ['lacuna, fern, slate, halyard, peat, lattice…'])]),
          h('li', null, [h('strong', null, ['the number']), ' — an integer 1–100. Offered without interpretation; do with it what you will.']),
          h('li', null, [h('strong', null, ['the color']), ' — a hue derived from the pulse’s bytes, shown as a swatch.']),
          h('li', null, [h('strong', null, ['the direction']), ' — one of N, NE, E, SE, S, SW, W, NW.']),
        ]),
        h('h4', null, ['How to use']),
        h('ol', null, [
          h('li', null, ['Click ', h('strong', null, ['Draw today’s prompt']), '. The five components appear together.']),
          h('li', null, ['Write below in Markdown — autosaves locally as you type.']),
          h('li', null, ['Click ', h('strong', null, ['Save to archive']), ' to write a ', h('code', null, ['.md']), ' file (with the prompt in YAML frontmatter, readable in any text editor).']),
        ]),
        h('p', { class: 'muted small' }, [
          'Honesty rule: today’s prompt is ', h('strong', null, ['sticky for the calendar day']), '. Once drawn, no re-rolling for one you like better. Past dates can be opened from the timeline on the right; you can add late entries but they’re stamped with the date you actually wrote them.',
        ]),
      ]),
    ]),

    h('div', { class: 'diary-body' }, [
      h('section', { class: 'diary-main' }, [
        _todayPrompt ? buildPromptCard() : buildDrawPrompt(rootEl),
        _todayPrompt ? buildEntryArea() : null,
      ]),
      h('aside', { class: 'diary-timeline' }, [buildTimeline(rootEl)]),
    ]),
  ]);
  rootEl.appendChild(frame);
}

function buildDrawPrompt(rootEl) {
  const isToday = _selectedDate === _today;
  return h('section', { class: 'panel diary-no-prompt center-x' }, [
    h('p', { class: 'muted', style: { textAlign: 'center' } }, [
      isToday
        ? 'No prompt drawn yet for today. The prompt is sticky for the calendar day — once drawn, it stays.'
        : 'No prompt was drawn for this date. You can draw one now; it will be stamped as added today.',
    ]),
    h('div', { class: 'center' }, [
      h('button', { class: 'btn btn-primary btn-big', onclick: () => doDraw(rootEl), disabled: _drawing },
        [_drawing ? 'drawing…' : 'Draw today’s prompt']),
    ]),
  ]);
}

function buildPromptCard() {
  const p = _todayPrompt;
  return h('section', { class: 'panel diary-prompt-card' }, [
    h('div', { class: 'diary-prompt-grid' }, [
      h('div', { class: 'prompt-question' }, [
        h('div', { class: 'label' }, ['The question']),
        h('p', { class: 'prompt-q' }, [p.question]),
      ]),
      h('div', { class: 'prompt-aux' }, [
        promptAuxItem('word', p.word),
        promptAuxItem('number', p.number),
        promptAuxItem('direction', p.direction),
        h('div', { class: 'aux-item' }, [
          h('div', { class: 'label' }, ['color']),
          h('div', { class: 'color-swatch', style: { background: p.color } }),
          h('div', { class: 'mono small muted', style: { marginTop: '4px' } }, [p.color]),
        ]),
      ]),
    ]),
    h('details', { class: 'diary-provenance' }, [
      h('summary', null, ['provenance']),
      buildProvenance(p.provenance),
    ]),
  ]);
}

function promptAuxItem(label, value) {
  return h('div', { class: 'aux-item' }, [
    h('div', { class: 'label' }, [label]),
    h('div', { class: 'aux-value' }, [String(value)]),
  ]);
}

function buildEntryArea() {
  return h('section', { class: 'diary-entry-area' }, [
    h('div', { class: 'spread' }, [
      h('div', { class: 'label' }, ['Entry']),
      h('div', { class: 'small muted' }, ['autosaves locally and to archive']),
    ]),
    h('textarea', {
      class: 'textarea diary-textarea',
      rows: 18,
      placeholder: 'Write against the prompt. Markdown supported.',
      oninput: (e) => onInputEntry(e.target.value),
      value: _entryText,
    }),
    h('div', { class: 'row', style: { gap: '12px', marginTop: '12px' } }, [
      h('button', { class: 'btn btn-primary', onclick: () => saveToArchive() }, ['Save to archive']),
    ]),
  ]);
}

function buildTimeline(rootEl) {
  const dates = Object.keys(_entriesIndex).sort().reverse();
  return h('div', null, [
    h('div', { class: 'label' }, ['Timeline']),
    dates.length === 0
      ? h('p', { class: 'small muted' }, ['No entries yet.'])
      : h('ul', { class: 'diary-timeline-list' },
          dates.map((d) => h('li', {
            class: 'timeline-row' + (d === _selectedDate ? ' active' : ''),
            onclick: () => switchDate(rootEl, d),
          }, [
            h('span', { class: 'mono small' }, [d]),
            h('span', { class: 'small muted' }, [
              _entriesIndex[d].hasText ? '●' : '○',
            ]),
          ]))
        ),
  ]);
}

async function switchDate(rootEl, date) {
  // Persist any pending in-flight text
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = null;
    persistEntry(_selectedDate, _entryText);
    if (_todayPrompt) await saveToArchive({ silent: true });
  }
  _selectedDate = date;
  hydrateFromLocal();
  render(rootEl);
}

function onInputEntry(val) {
  _entryText = val;
  _entriesIndex[_selectedDate] = { ..._entriesIndex[_selectedDate], hasText: !!val };
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(async () => {
    persistEntry(_selectedDate, _entryText);
    _saveTimer = null;
    if (_todayPrompt) await saveToArchive({ silent: true });
  }, 1500);
}

async function doDraw(rootEl) {
  if (_drawing || !_ctx?.entropy) return;
  _drawing = true;
  render(rootEl);
  try {
    // Allocate independent byte windows and use the engine's unbiased converter.
    const result = await _ctx.entropy.request({ kind: 'bytes', count: 64, source: 'nist-beacon' });
    const rawBytes = hexToBytes(result.provenance.raw);

    const qIdx = _prompts.length ? convert(rawBytes.subarray(0, 8), { kind: 'integer', range: [0, _prompts.length - 1] }).value : 0;
    const wIdx = _words.length ? convert(rawBytes.subarray(8, 16), { kind: 'integer', range: [0, _words.length - 1] }).value : 0;
    const number = convert(rawBytes.subarray(16, 24), { kind: 'integer', range: [1, 100] }).value;
    const dirIdx = convert(rawBytes.subarray(24, 32), { kind: 'integer', range: [0, DIRECTIONS.length - 1] }).value;
    const r = rawBytes[32] ?? 128;
    const g = rawBytes[33] ?? 128;
    const b = rawBytes[34] ?? 128;
    const color = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    const question = _prompts.length ? _prompts[qIdx] : 'What did today insist on, that you almost overlooked?';
    const word = _words.length ? _words[wIdx] : 'lacuna';

    _todayPrompt = {
      date: _selectedDate,
      question, word, number, color,
      direction: DIRECTIONS[dirIdx],
      provenance: result.provenance,
      drawn_at: new Date().toISOString(),
      added_late: _selectedDate !== _today,
    };
    persistPrompt(_selectedDate, _todayPrompt);
    _entriesIndex[_selectedDate] = { ...(_entriesIndex[_selectedDate] || {}), hasPrompt: true };
  } catch (e) {
    if (_ctx) toast(`Draw failed: ${e.message || e}`, 'danger');
  }
  _drawing = false;
  if (!_ctx) return;
  render(rootEl);
}

async function saveToArchive({ silent = false } = {}) {
  if (!_ctx?.archive || !_todayPrompt) return;
  const rel = `archive/diary/${_selectedDate}.md`;
  const frontmatter = [
    '---',
    `date: ${_selectedDate}`,
    `drawn_at: ${_todayPrompt.drawn_at}`,
    `question: ${jsonString(_todayPrompt.question)}`,
    `word: ${jsonString(_todayPrompt.word)}`,
    `number: ${_todayPrompt.number}`,
    `color: ${jsonString(_todayPrompt.color)}`,
    `direction: ${_todayPrompt.direction}`,
    _todayPrompt.added_late ? 'added_on: ' + localDateKey() : null,
    'provenance:',
    `  source_id: ${_todayPrompt.provenance.source_id}`,
    `  source_name: ${jsonString(_todayPrompt.provenance.source_name)}`,
    `  description: ${jsonString(_todayPrompt.provenance.description)}`,
    `  fetched_at: ${_todayPrompt.provenance.fetched_at}`,
    `  raw: ${_todayPrompt.provenance.raw}`,
    _todayPrompt.provenance.signature ? `  signature: ${_todayPrompt.provenance.signature}` : null,
    _todayPrompt.provenance.extra?.pulse_index ? `  pulse_index: ${_todayPrompt.provenance.extra.pulse_index}` : null,
    _todayPrompt.provenance.extra?.pulse_uri ? `  pulse_uri: ${_todayPrompt.provenance.extra.pulse_uri}` : null,
    '---',
    '',
  ].filter((l) => l !== null).join('\n');

  try {
    await _ctx.archive.writeText(rel, frontmatter + '\n' + (_entryText || ''));
    if (!silent) toast(`Saved → ${rel}`, 'success');
  } catch (e) {
    toast(`${silent ? 'Autosave' : 'Save'} failed: ${e.message || e}`, 'danger');
  }
}

function toHex(n) { return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'); }
function jsonString(s) {
  // YAML-friendly quoted string: use JSON.stringify which handles escaping
  return JSON.stringify(String(s));
}
