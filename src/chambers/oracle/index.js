/**
 * The Oracle chamber.
 *
 * A single page with three zones:
 *   1. A face-down card stage at the center (always visible).
 *   2. A big Draw button under it (always visible).
 *   3. Deck + spread controls above, as a small subtitle bar.
 *
 * After a draw, the face-down card flips and the card panels appear below.
 */

import { h, svg, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { hexToBytes, bytesToHex } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { makeIllustration } from './illustration.js';
import { selectSpreadIndices, spreadSelectionByteCount } from './selection.js';
import { ActionBar, Dialog, ResultStage } from '../../ui/primitives.js';
import {
  dailyDerivedProvenance,
  readDailyRouteContext,
  relationsFromDailyRoute,
} from '../../features/today/route-context.js';

const meta = CHAMBER_BY_ID['oracle'];
export const id = 'oracle';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

const DECKS = [
  {
    id: 'tarot',
    label: 'Tarot',
    count: 78,
    hint: '78 cards · Major + Minor Arcana',
    origin: 'Rider–Waite tradition',
    blurb:
      'The classic 78-card divination deck. 22 Major Arcana for life’s larger movements, plus four suits (Wands, Cups, Swords, Pentacles) of 14 Minor Arcana each — daily currents, choices, and pressures.',
  },
  {
    id: 'i-ching',
    label: 'I-Ching',
    count: 64,
    hint: '64 hexagrams',
    origin: 'Wilhelm / Baynes tradition',
    blurb:
      'The Chinese Book of Changes. Sixty-four hexagrams — each a stack of six broken or unbroken lines — whose patterns describe the character of a moment. Contemplative, archaic, exact.',
  },
  {
    id: 'runes',
    label: 'Runes',
    count: 24,
    hint: '24 runes · Elder Futhark',
    origin: 'Germanic Iron Age tradition',
    blurb:
      'The Elder Futhark — 24 carved symbols from pre-Christian Germanic culture. Each rune names something material or communal: cattle, journey, ice, hall, gift, the ancestral land.',
  },
  {
    id: 'cosmic',
    label: 'Cosmic',
    count: 36,
    hint: '36 original cards',
    origin: 'Original to Sortilune',
    blurb:
      'An original deck of 36 cards designed for Sortilune. Each card names a concept drawn from astronomy and philosophy — Stillness, Threshold, Penumbra, Catenary, Inflection — across six categories of mind and matter.',
  },
];

const SPREADS = {
  single: { label: 'One card',     positions: ['Draw'] },
  three:  { label: 'Three cards',  positions: ['Past', 'Present', 'Future'] },
};

let _ctx = null;
let _dailyDraw = false;
let _deck = 'cosmic';
let _spread = 'single';
let _customPositions = ['', '', ''];
let _useCustom = false;
let _drawing = false;
let _drawingStatus = '';
let _lastDraw = null;
let _reflection = '';
let _revealTimer = null;
let _illustrationDialog = null;
let _deckCache = {};

const DECK_LOADERS = Object.freeze({
  tarot: () => import('./decks/generated/tarot.generated.js'),
  'i-ching': () => import('./decks/generated/i-ching.generated.js'),
  runes: () => import('./decks/generated/runes.generated.js'),
  cosmic: () => import('./decks/generated/cosmic.generated.js'),
});

export async function mount(rootEl, ctx, route) {
  _ctx = ctx;
  const s = ctx.state?.get?.();
  if (s?.lastUsedDeck) _deck = s.lastUsedDeck;
  const hydrated = await hydrateDailyDraw(route);
  if (!hydrated) {
    if (_dailyDraw) {
      _dailyDraw = false;
      _lastDraw = null;
      _reflection = '';
    }
    // Preload the chosen deck so the first draw feels instant.
    loadDeck(_deck).catch(() => {});
  }
  render(rootEl);
}

export function unmount() {
  if (_revealTimer) {
    clearTimeout(_revealTimer);
    _revealTimer = null;
  }
  _illustrationDialog?.close();
  _illustrationDialog = null;
  _ctx = null;
}

async function hydrateDailyDraw(route) {
  const daily = readDailyRouteContext(route);
  if (!daily || daily.params.daily_stream !== 'oracle') return false;
  const index = Number(daily.params.daily_card_index);
  const raw = daily.params.daily_seed || '';
  if (!Number.isSafeInteger(index) || !/^[0-9a-f]{128}$/.test(raw)) {
    throw new TypeError('Today Oracle handoff is invalid');
  }
  const deck = await loadDeck('cosmic');
  if (index < 0 || index >= deck.length) throw new RangeError('Today Oracle card is outside the built-in deck');
  const provenance = dailyDerivedProvenance(route, raw, 'Oracle card and illustration');
  if (!provenance) throw new TypeError('Today Oracle provenance is incomplete');
  const card = deck[index];
  const bytes = hexToBytes(raw);
  _deck = 'cosmic';
  _spread = 'single';
  _useCustom = false;
  _reflection = '';
  _dailyDraw = true;
  _lastDraw = {
    deckId: 'cosmic',
    spread: 'single',
    positions: ['Daily signal'],
    cards: [{
      position: 'Daily signal',
      card,
      provenance,
      illustration: makeIllustration({ rawBytes: bytes, deck: 'cosmic', card, size: 380 }),
      raw_hex: raw,
    }],
    drawn_at: provenance.fetched_at,
    id: (await sha256Hex(`${raw}:cosmic:${index}`)).slice(0, 12),
    archive_relations: relationsFromDailyRoute(route),
  };
  return true;
}

async function loadDeck(deckId) {
  if (_deckCache[deckId]) return _deckCache[deckId];
  try {
    const loader = DECK_LOADERS[deckId];
    if (!loader) throw new RangeError(`unknown built-in deck: ${deckId}`);
    const mod = await loader();
    const arr = mod.default || mod;
    _deckCache[deckId] = arr;
    return arr;
  } catch (e) {
    console.error(`failed to load deck ${deckId}`, e);
    return [];
  }
}

function render(rootEl) {
  clear(rootEl);
  const frame = h('div', { class: `chamber-frame full-bleed reveal${_lastDraw ? ' oracle-has-result' : ''}` }, [
    h('div', { class: 'oracle-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 01/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [
          'Pick a deck below, then click ',
          h('strong', { class: 'amber' }, ['Draw']),
          '. The universe will pick a card.',
        ]),
      ]),
    ]),

    !_lastDraw ? h('section', { class: 'oracle-config-bar' }, [
      buildDeckRow(rootEl),
      buildSpreadRow(rootEl),
    ]) : null,

    !_lastDraw ? buildStage(rootEl) : null,
    _lastDraw ? buildResult(rootEl) : null,
  ]);
  rootEl.appendChild(frame);
}

function buildDeckRow(rootEl) {
  return h('div', { class: 'oracle-row' }, [
    h('span', { class: 'oracle-row-label' }, ['Deck']),
    h('div', { class: 'oracle-deck-pills' },
      DECKS.map((d) => h('button', {
        class: 'oracle-deck-pill',
        'aria-current': d.id === _deck ? 'true' : 'false',
        title: d.hint,
        onclick: () => {
          _deck = d.id;
          _ctx?.state?.set?.({ lastUsedDeck: d.id });
          loadDeck(d.id).catch(() => {});
          render(rootEl);
        },
      }, [d.label, h('span', { class: 'small muted', style: { marginLeft: '6px' } }, [`(${d.count})`])]))
    ),
  ]);
}

function buildSpreadRow(rootEl) {
  const mode = _useCustom ? 'custom' : _spread;
  return h('div', { class: 'oracle-row' }, [
    h('span', { class: 'oracle-row-label' }, ['Spread']),
    h('div', { class: 'segmented' }, [
      ['single', 'One card'],
      ['three', 'Three cards'],
      ['custom', 'Custom'],
    ].map(([id, label]) => h('button', {
      class: 'segmented-opt',
      'aria-pressed': mode === id ? 'true' : 'false',
      onclick: () => {
        if (id === 'custom') _useCustom = true;
        else { _useCustom = false; _spread = id; }
        render(rootEl);
      },
    }, [label]))),
    _useCustom
      ? h('input', {
          type: 'text', class: 'input', placeholder: 'Position names, comma separated (e.g. body, mind, spirit)',
          style: { marginLeft: '12px', flex: '1' },
          value: _customPositions.join(', '),
          oninput: (e) => {
            _customPositions = e.target.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
          },
        })
      : null,
  ]);
}

function buildStage(rootEl) {
  const deck = DECKS.find((d) => d.id === _deck) || DECKS[0];
  const positionCount = _useCustom
    ? Math.max(1, _customPositions.length || 1)
    : SPREADS[_spread].positions.length;

  return h('section', { class: 'oracle-stage' }, [
    h('section', { class: 'oracle-deck-blurb' }, [
      h('div', { class: 'oracle-deck-blurb-meta' }, [
        h('h3', { class: 'oracle-deck-blurb-name' }, [deck.label]),
        h('span', { class: 'mono small muted' }, [`${deck.count} cards · ${deck.origin}`]),
      ]),
      h('p', { class: 'oracle-deck-blurb-text' }, [deck.blurb]),
    ]),
    h('div', { class: 'oracle-card-backs' },
      Array.from({ length: positionCount }, () => cardBack(_drawing, _deck))
    ),
    h('div', { class: 'oracle-stage-action' }, [
      _drawing
        ? h('div', { class: 'oracle-status mono' }, [_drawingStatus || 'drawing…'])
        : h('div', { class: 'muted small center-x' }, [
            `${positionCount === 1 ? '1 card' : positionCount + ' cards'} · ${deck.label} · ${deck.count} possibilities`,
          ]),
      h('button', {
        class: 'btn btn-primary btn-big oracle-draw-btn',
        onclick: () => doDraw(rootEl),
        disabled: _drawing,
      }, [_drawing ? 'drawing…' : 'Draw']),
      h('p', { class: 'muted small center-x', style: { marginTop: '12px', maxWidth: '460px' } }, [
        'Pose your question in silence. The draw is bound to a moment of physical randomness; that is the whole ritual.',
      ]),
    ]),
  ]);
}

/** Render the face-down card. Each deck gets a distinct central motif. */
function cardBack(animated, deckId) {
  const motif = DECK_MOTIFS[deckId] || DECK_MOTIFS.cosmic;
  return svg(`<svg viewBox="0 0 220 320" class="oracle-card-back ${animated ? 'is-drawing' : ''}" style="color:var(--accent)">
    <rect x="6" y="6" width="208" height="308" rx="14" fill="var(--surface)" stroke="currentColor" stroke-width="1.2"/>
    <rect x="14" y="14" width="192" height="292" rx="10" fill="none" stroke="currentColor" stroke-width="0.5" opacity="0.5"/>
    <g transform="translate(110, 150)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      ${motif.glyph}
    </g>
    <text x="110" y="278" text-anchor="middle" font-family="JetBrains Mono, Consolas, monospace"
      font-size="13" fill="currentColor" opacity="0.95" letter-spacing="3">${motif.title}</text>
    <text x="110" y="296" text-anchor="middle" font-family="JetBrains Mono, Consolas, monospace"
      font-size="8" fill="currentColor" opacity="0.55" letter-spacing="2">SORTILUNE</text>
  </svg>`);
}

const DECK_MOTIFS = {
  tarot: {
    title: 'TAROT',
    glyph: `
      <circle r="48" stroke-width="1" opacity="0.55"/>
      <circle r="20" stroke-width="1"/>
      <path d="M0 -48 L7 -8 L48 0 L7 8 L0 48 L-7 8 L-48 0 L-7 -8 Z" stroke-width="1.5"/>
      <circle cx="0" cy="-48" r="2" fill="currentColor"/>
      <circle cx="48" cy="0" r="2" fill="currentColor"/>
      <circle cx="0" cy="48" r="2" fill="currentColor"/>
      <circle cx="-48" cy="0" r="2" fill="currentColor"/>
    `,
  },
  'i-ching': {
    title: 'I·CHING',
    glyph: `
      <rect x="-44" y="-50" width="88" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="-44" y="-32" width="36" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="8"  y="-32" width="36" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="-44" y="-14" width="88" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="-44" y="4"   width="36" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="8"   y="4"   width="36" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="-44" y="22"  width="88" height="8" rx="1" fill="currentColor" stroke="none"/>
      <rect x="-44" y="40"  width="88" height="8" rx="1" fill="currentColor" stroke="none"/>
    `,
  },
  runes: {
    title: 'RUNES',
    glyph: `
      <circle r="52" stroke-width="0.7" opacity="0.45" stroke-dasharray="2 4"/>
      <line x1="-22" y1="-40" x2="-22" y2="40" stroke-width="3"/>
      <line x1="22"  y1="-40" x2="22"  y2="40" stroke-width="3"/>
      <line x1="-22" y1="-40" x2="22"  y2="0"  stroke-width="3"/>
      <line x1="-22" y1="40"  x2="22"  y2="0"  stroke-width="3"/>
    `,
  },
  cosmic: {
    title: 'COSMIC',
    glyph: `
      <circle r="48" stroke-width="1" opacity="0.6"/>
      <path d="M18 -38 a46 46 0 1 0 0 76 a36 36 0 1 1 0 -76 z" stroke-width="1.6"/>
      <line x1="-62" y1="0" x2="-54" y2="0" stroke-width="1"/>
      <line x1="54"  y1="0" x2="62"  y2="0" stroke-width="1"/>
      <circle cx="0" cy="0" r="1.5" fill="currentColor"/>
    `,
  },
};

function buildResult(rootEl) {
  const deck = DECKS.find((candidate) => candidate.id === _lastDraw.deckId);
  return ResultStage({
    className: 'oracle-result',
    label: 'Oracle draw result',
    status: 'result',
    children: [
    h('div', { class: 'oracle-result-summary spread' }, [
      h('div', null, [
        h('div', { class: 'label' }, ['Draw complete']),
        h('div', { class: 'small muted' }, [
          `${deck?.label ?? _lastDraw.deckId} · ${_lastDraw.cards.length} ${_lastDraw.cards.length === 1 ? 'card' : 'cards'}`,
        ]),
      ]),
      h('span', { class: 'badge' }, ['Result']),
    ]),
    ..._lastDraw.cards.map((c) => buildCardPanel(c)),
    h('section', { class: 'oracle-reflection panel-flush' }, [
      h('div', { class: 'label' }, ['Reflect on this draw']),
      h('textarea', {
        class: 'textarea', rows: 4,
        placeholder: 'Anything you write here is saved with the draw.',
        oninput: (e) => { _reflection = e.target.value; },
        value: _reflection,
      }),
    ]),
    ActionBar({
      label: 'Oracle result actions',
      primary: [h('button', { class: 'btn btn-primary', onclick: () => save() }, ['Save'])],
      secondary: [
        h('button', { class: 'btn', onclick: () => doDraw(rootEl) }, ['Repeat']),
        h('button', {
          class: 'btn btn-ghost',
          onclick: () => {
            _lastDraw = null;
            _reflection = '';
            render(rootEl);
            setTimeout(() => document.querySelector('.oracle-config-bar')?.scrollIntoView({ block: 'start' }), 50);
          },
        }, ['Back']),
      ],
    }),
  ] });
}

function buildCardPanel(c) {
  return h('article', { class: 'oracle-card panel reveal' }, [
    h('div', { class: 'oracle-card-position small muted' }, [c.position]),
    h('div', { class: 'oracle-card-body' }, [
      h('button', {
        class: 'oracle-card-art',
        type: 'button',
        'aria-label': `Enlarge illustration for ${cardName(c.card, _lastDraw.deckId)}`,
        onclick: () => openIllustration(c),
      }, [
        svg(c.illustration),
        h('span', { class: 'oracle-art-expand', 'aria-hidden': 'true' }, ['Enlarge']),
      ]),
      h('div', { class: 'oracle-card-info' }, [
        h('h2', { class: 'oracle-card-name' }, [cardName(c.card, _lastDraw.deckId)]),
        c.card.keywords ? h('div', { class: 'oracle-card-keywords' }, c.card.keywords.map((k) => h('span', { class: 'badge' }, [k]))) : null,
        h('p', { class: 'oracle-card-meaning' }, [cardMeaning(c.card, _lastDraw.deckId)]),
      ]),
      h('div', { class: 'oracle-card-provenance' }, [buildProvenance(c.provenance)]),
    ]),
  ]);
}

function openIllustration(drawCard) {
  const name = cardName(drawCard.card, _lastDraw?.deckId);
  _illustrationDialog?.close();
  const dialog = Dialog({
    title: `${name} illustration`,
    className: 'oracle-art-dialog',
    closeLabel: 'Close enlarged illustration',
    content: [h('figure', { class: 'oracle-art-focus' }, [
      svg(drawCard.illustration),
      h('figcaption', null, [name]),
    ])],
    onClose: () => {
      if (_illustrationDialog === dialog) _illustrationDialog = null;
    },
  });
  _illustrationDialog = dialog;
  dialog.open();
}

function cardName(card, deckId) {
  if (deckId === 'i-ching') return `${card.id}. ${card.name_en} ${card.name_zh ? `· ${card.name_zh}` : ''}`;
  if (deckId === 'runes') return `${card.glyph}  ${card.name}`;
  return card.name || '';
}
function cardMeaning(card, deckId) {
  if (deckId === 'i-ching') return card.meaning;
  if (deckId === 'runes') return card.meaning;
  if (deckId === 'cosmic') return card.description;
  return card.meaning || '';
}

async function doDraw(rootEl) {
  if (_drawing) return;
  _drawing = true;
  _drawingStatus = `Loading deck '${_deck}'…`;
  _lastDraw = null;
  render(rootEl);

  let deck;
  try {
    deck = await loadDeck(_deck);
  } catch (e) {
    _drawing = false;
    toast(`Could not load deck: ${e.message || e}`, 'danger');
    render(rootEl);
    return;
  }
  if (!deck.length) {
    _drawing = false;
    _drawingStatus = '';
    toast(`Deck '${_deck}' is empty or missing`, 'danger');
    render(rootEl);
    return;
  }

  const positions = _useCustom
    ? (_customPositions.length ? _customPositions : ['Draw'])
    : SPREADS[_spread].positions;

  const cards = [];
  try {
    const deckIndices = Array.from({ length: deck.length }, (_, index) => index);
    const selectionByteCount = spreadSelectionByteCount(deckIndices.length);
    const illustrationByteCount = positions.length * 64;
    _drawingStatus = 'querying entropy source for the complete spread…';
    render(rootEl);
    const result = await _ctx.entropy.request({
      kind: 'bytes',
      count: selectionByteCount + illustrationByteCount,
      source: 'preferred',
    });
    const rawBytes = hexToBytes(result.provenance.raw);
    const selectedIndices = selectSpreadIndices(rawBytes, deckIndices.length, positions.length);
    for (let i = 0; i < positions.length; i++) {
      _drawingStatus = `${positions[i]}: composing illustration…`;
      const pickIdx = selectedIndices[i];
      const card = deck[pickIdx];
      const artStart = selectionByteCount + i * 64;
      const artBytes = rawBytes.subarray(artStart, artStart + 64);
      const illustration = makeIllustration({ rawBytes: artBytes, deck: _deck, card, size: 380 });
      cards.push({
        position: positions[i],
        card,
        provenance: result.provenance,
        illustration,
        raw_hex: bytesToHex(artBytes),
      });
    }
    const drawId = (await sha256Hex(result.provenance.raw)).slice(0, 12);
    _lastDraw = {
      deckId: _deck,
      spread: _useCustom ? 'custom' : _spread,
      positions,
      cards,
      drawn_at: new Date().toISOString(),
      id: drawId,
    };
  } catch (e) {
    if (_ctx) toast(`Draw failed: ${e.message || e}`, 'danger');
    console.error('oracle draw failed', e);
  }
  _drawing = false;
  _drawingStatus = '';
  if (!_ctx) return;
  render(rootEl);
  // Smooth-scroll the first card panel into view so the reveal is obvious.
  _revealTimer = setTimeout(() => {
    _revealTimer = null;
    if (!_ctx) return;
    const first = document.querySelector('.oracle-result .oracle-card');
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 80);
}

async function save() {
  if (!_ctx?.archive || !_lastDraw) return;
  try {
    const summary = `Oracle (${_lastDraw.deckId}) draw: ${_lastDraw.cards.map((c) => `${c.position}=${cardName(c.card, _lastDraw.deckId)}`).join('; ')}`;
    const provenance = _lastDraw.cards.map((card) => card.provenance);
    const { archive_relations: archiveRelations = [], ...drawPayload } = _lastDraw;
    const cards = _lastDraw.cards.map(({ illustration: _illustration, provenance: _provenance, ...card }, index) => ({
      ...card,
      illustration_asset_role: `card-illustration-${index + 1}`,
    }));
    const saved = await _ctx.archive.save({
      chamber: 'oracle',
      type: 'oracle-draw',
      createdAt: _lastDraw.drawn_at,
      summary,
      payload: { ...drawPayload, cards, reflection: _reflection },
      provenance,
      relations: archiveRelations,
      assets: _lastDraw.cards.map((card, index) => ({
        role: `card-illustration-${index + 1}`,
        mediaType: 'image/svg+xml',
        extension: 'svg',
        content: card.illustration,
        width: 380,
        height: 380,
      })),
    });
    toast(`Saved → ${saved.path}`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}
