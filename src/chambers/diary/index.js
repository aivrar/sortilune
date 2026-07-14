/**
 * The Diary chamber.
 * Daily-sticky prompt drawn from a NIST beacon pulse: question, word, number,
 * color, cardinal direction. Free-form Markdown entry below. Autosaves to
 * Versioned archive records; legacy Markdown entries remain readable.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { localDateKey, hexToBytes } from '../../lib/format.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { ActionBar, ResultStage } from '../../ui/primitives.js';
import { convert } from '../../lib/entropy/convert.js';
import {
  dailyDerivedProvenance,
  readDailyRouteContext,
  relationsFromDailyRoute,
} from '../../features/today/route-context.js';
import { parseLocalDate } from '../../features/today/time.js';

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
let _promptItems = [];
let _wordItems = [];
let _diaryLibraries = [];
let _libraryId = 'builtin.diary';
let _librarySource = null;
let _root = null;
let _unsubscribeContent = null;
let _entriesIndex = {};       // date → { hasPrompt, hasText }
let _route = null;

export async function mount(rootEl, ctx, route) {
  _ctx = ctx;
  _root = rootEl;
  _route = route;
  const previousToday = _today;
  _today = localDateKey();
  if (_selectedDate === previousToday) _selectedDate = _today;
  const daily = readDailyRouteContext(route);
  if (daily?.params.daily_stream === 'diary') _libraryId = 'builtin.diary';
  await loadLibraries();
  _unsubscribeContent?.();
  _unsubscribeContent = ctx.content.subscribe(async () => {
    await loadLibraries();
    if (_ctx === ctx && _root) render(_root);
  });
  hydrateFromLocal();
  hydrateDailyPrompt(route);
  render(rootEl);
}

export async function unmount() {
  if (_saveTimer) {
    clearTimeout(_saveTimer);
    _saveTimer = null;
    persistEntry(_selectedDate, _entryText);
    if (_todayPrompt) await saveToArchive({ silent: true });
  }
  _unsubscribeContent?.();
  _unsubscribeContent = null;
  _root = null;
  _route = null;
  _ctx = null;
}

async function loadLibraries() {
  try {
    _diaryLibraries = _ctx?.content?.diaryLibraries?.() || [];
    let definition = _diaryLibraries.find((library) => library.id === _libraryId);
    if (!definition) {
      definition = _diaryLibraries[0];
      _libraryId = definition?.id || 'builtin.diary';
    }
    const content = definition ? await definition.load() : { prompts: [], words: [] };
    _promptItems = content.prompts;
    _wordItems = content.words;
    _prompts = content.prompts.map((item) => item.text);
    _words = content.words.map((item) => item.text);
    _librarySource = definition?.source || null;
  } catch {
    _promptItems = [];
    _wordItems = [];
    _prompts = [];
    _words = [];
    _librarySource = null;
  }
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

function hydrateDailyPrompt(route) {
  const daily = readDailyRouteContext(route);
  if (!daily || daily.params.daily_stream !== 'diary') return false;
  const date = daily.params.daily_date || '';
  const promptIndex = Number(daily.params.daily_prompt_index);
  const wordIndex = Number(daily.params.daily_word_index);
  const number = Number(daily.params.daily_number);
  const color = daily.params.daily_color || '';
  const direction = daily.params.daily_direction || '';
  try {
    parseLocalDate(date);
  } catch {
    throw new TypeError('Today Diary handoff has an invalid calendar date');
  }
  if (
    !Number.isSafeInteger(promptIndex)
    || promptIndex < 0
    || promptIndex >= _prompts.length
    || !Number.isSafeInteger(wordIndex)
    || wordIndex < 0
    || wordIndex >= _words.length
    || !Number.isSafeInteger(number)
    || number < 1
    || number > 100
    || !/^#[0-9a-f]{6}$/.test(color)
    || !DIRECTIONS.includes(direction)
  ) {
    throw new TypeError('Today Diary handoff is invalid');
  }
  const raw = `${daily.dailyRecordId}:${promptIndex}:${wordIndex}:${number}:${color}:${direction}`;
  const provenance = dailyDerivedProvenance(route, raw, 'Diary coordinates');
  if (!provenance) throw new TypeError('Today Diary provenance is incomplete');
  _selectedDate = date;
  _todayPrompt = {
    date,
    question: _prompts[promptIndex],
    word: _words[wordIndex],
    number,
    color,
    direction,
    provenance,
    drawn_at: provenance.fetched_at,
    added_late: date !== _today,
    archive_relations: relationsFromDailyRoute(route),
  };
  try {
    const entries = JSON.parse(localStorage.getItem(ENTRY_KEY) || '{}');
    _entryText = entries[date] || '';
  } catch {
    _entryText = '';
  }
  _entriesIndex[date] = { ...(_entriesIndex[date] || {}), hasPrompt: true, hasText: Boolean(_entryText) };
  return true;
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
  const frame = h('div', { class: `chamber-frame full-bleed reveal${_todayPrompt ? ' diary-has-prompt' : ''}` }, [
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
          h('li', null, ['Click ', h('strong', null, ['Save to archive']), ' to write a versioned ', h('code', null, ['.json']), ' record (readable in any text editor; existing Markdown entries remain supported).']),
        ]),
        h('p', { class: 'muted small' }, [
          'Honesty rule: today’s prompt is ', h('strong', null, ['sticky for the calendar day']), '. Once drawn, no re-rolling for one you like better. Past dates can be opened from the timeline on the right; you can add late entries but they’re stamped with the date you actually wrote them.',
        ]),
      ]),
    ]),

    h('div', { class: 'diary-body' }, [
      h('section', { class: 'diary-main' }, [
        _todayPrompt ? buildEntryArea() : buildDrawPrompt(rootEl),
        _todayPrompt ? buildPromptCard() : null,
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
    _diaryLibraries.length > 1 ? h('label', { class: 'stack-1', style: { maxWidth: '360px', margin: '18px auto' } }, [
      h('span', { class: 'label' }, ['Prompt collection']),
      h('select', {
        class: 'select',
        value: _libraryId,
        disabled: _drawing,
        onchange: async (event) => {
          _libraryId = event.target.value;
          await loadLibraries();
          if (_root) render(_root);
        },
      }, _diaryLibraries.map((library) => h('option', {
        value: library.id,
        selected: library.id === _libraryId ? true : null,
      }, [library.label]))),
    ]) : null,
    h('div', { class: 'center' }, [
      h('button', { class: 'btn btn-primary btn-big', onclick: () => doDraw(rootEl), disabled: _drawing },
        [_drawing ? 'drawing…' : 'Draw today’s prompt']),
    ]),
  ]);
}

function buildPromptCard() {
  const p = _todayPrompt;
  return h('section', { class: 'diary-prompt-result' }, [
    buildProvenance(p.provenance),
    h('details', { class: 'diary-prompt-details' }, [
      h('summary', null, ['Prompt details']),
      h('section', { class: 'panel diary-prompt-card' }, [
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
      ]),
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
  return ResultStage({ className: 'diary-entry-area', label: 'Diary entry editor', status: 'result', children: [
    h('div', { class: 'diary-writing-context' }, [
      h('div', { class: 'label' }, ['Writing against']),
      h('p', { class: 'diary-writing-question' }, [_todayPrompt.question]),
      h('div', { class: 'diary-writing-meta small muted' }, [
        h('span', null, [_todayPrompt.word]),
        h('span', null, [String(_todayPrompt.number)]),
        h('span', null, [_todayPrompt.direction]),
        h('span', {
          class: 'diary-writing-color',
          role: 'img',
          style: { background: _todayPrompt.color },
          'aria-label': `Color ${_todayPrompt.color}`,
        }),
      ]),
    ]),
    h('div', { class: 'spread' }, [
      h('div', { class: 'label' }, ['Entry']),
      h('div', { class: 'small muted' }, ['autosaves locally and to archive']),
    ]),
    h('textarea', {
      class: 'textarea diary-textarea',
      rows: 12,
      placeholder: 'Write against the prompt. Markdown supported.',
      oninput: (e) => onInputEntry(e.target.value),
      value: _entryText,
    }),
    ActionBar({
      label: 'Diary entry actions',
      primary: [h('button', { class: 'btn btn-primary', onclick: () => saveToArchive() }, ['Save'])],
    }),
  ] });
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
  if (_todayPrompt) persistPrompt(_selectedDate, _todayPrompt);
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
    const promptItem = _promptItems[qIdx] || null;
    const wordItem = _wordItems[wIdx] || null;
    const question = promptItem?.text || 'What did today insist on, that you almost overlooked?';
    const word = wordItem?.text || 'lacuna';
    const packReference = _librarySource?.type === 'pack'
      ? _ctx.content.reference(_librarySource, promptItem?.id || wordItem?.id || 'prompt', {
          prompt: promptItem,
          word: wordItem,
        })
      : undefined;

    _todayPrompt = {
      date: _selectedDate,
      question, word, number, color,
      direction: DIRECTIONS[dirIdx],
      provenance: result.provenance,
      drawn_at: new Date().toISOString(),
      added_late: _selectedDate !== _today,
      ...(packReference ? { pack_reference: packReference } : {}),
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
  try {
    persistPrompt(_selectedDate, _todayPrompt);
    const {
      provenance,
      archive_relations: archiveRelations = [],
      pack_reference: packReference,
      ...prompt
    } = _todayPrompt;
    const saved = await _ctx.archive.save({
      chamber: 'diary',
      type: 'diary-entry',
      createdAt: _todayPrompt.drawn_at,
      summary: `Diary: "${_todayPrompt.question.slice(0, 120)}"`,
      payload: {
        date: _selectedDate,
        added_on: _todayPrompt.added_late ? localDateKey() : null,
        prompt,
        body: _entryText || '',
      },
      provenance,
      relations: _ctx.projects.relations(_route, archiveRelations),
      pack: packReference,
      ...(_ctx.projects.resolve(_route) ? {} : { logicalKey: _selectedDate }),
    });
    if (!silent) toast(`Saved → ${saved.path}`, 'success');
  } catch (e) {
    toast(`${silent ? 'Autosave' : 'Save'} failed: ${e.message || e}`, 'danger');
  }
}

function toHex(n) { return Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'); }
