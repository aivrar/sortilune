/**
 * The Canvas chamber.
 * Generative scientific-illustration artwork from physical entropy.
 * Six generators: constellation, spectral, particles, lissajous, voronoi,
 * wave interference. Each takes entropy bytes and returns an SVG.
 *
 * Actions: save to archive (svg + json), export PNG at 4K, set as wallpaper.
 */

import { invoke } from '@tauri-apps/api/core';
import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { hexToBytes, shortHash } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';
import { ActionBar, EmptyState, ErrorState, ResultStage, Skeleton } from '../../ui/primitives.js';
import {
  dailyDerivedProvenance,
  readDailyRouteContext,
  relationsFromDailyRoute,
} from '../../features/today/route-context.js';

import * as constellation from './generators/constellation.js';
import * as spectral from './generators/spectral.js';
import * as particles from './generators/particles.js';
import * as lissajous from './generators/lissajous.js';
import * as voronoi from './generators/voronoi.js';
import * as interference from './generators/interference.js';

const GENERATORS = { constellation, spectral, particles, lissajous, voronoi, interference };
const GENERATOR_LIST = ['constellation', 'spectral', 'particles', 'lissajous', 'voronoi', 'interference'];

const meta = CHAMBER_BY_ID['canvas'];
export const id = 'canvas';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

let _ctx = null;
let _type = 'random';
let _source = 'quantum';
let _generating = false;
let _busyAction = null;
let _last = null;          // { typeId, svg, provenance, drawn_at, id, title }
let _error = null;
let _lifecycle = 0;
let _dailyResult = false;
let _palettes = [];
let _paletteId = 'sortilune';
let _root = null;
let _unsubscribeContent = null;
let _route = null;

export async function mount(rootEl, ctx, route) {
  const lifecycle = ++_lifecycle;
  _ctx = ctx;
  _root = rootEl;
  _route = route;
  _palettes = ctx.content.canvasPalettes();
  if (!_palettes.some((palette) => palette.id === _paletteId)) _paletteId = 'sortilune';
  _unsubscribeContent?.();
  _unsubscribeContent = ctx.content.subscribe(() => {
    _palettes = ctx.content.canvasPalettes();
    if (!_palettes.some((palette) => palette.id === _paletteId)) _paletteId = 'sortilune';
    if (_ctx === ctx && _root) render(_root);
  });
  const hydrated = await hydrateDailyCanvas(route);
  if (_ctx !== ctx || _lifecycle !== lifecycle) return;
  if (!hydrated && _dailyResult) {
    _dailyResult = false;
    _last = null;
  }
  render(rootEl);
}

export function unmount() {
  _lifecycle += 1;
  _ctx = null;
  _generating = false;
  _busyAction = null;
  _unsubscribeContent?.();
  _unsubscribeContent = null;
  _root = null;
  _route = null;
}

async function hydrateDailyCanvas(route) {
  const daily = readDailyRouteContext(route);
  if (!daily || daily.params.daily_stream !== 'canvas') return false;
  const typeId = daily.params.daily_generator || '';
  const raw = daily.params.daily_seed || '';
  const gen = GENERATORS[typeId];
  if (!gen || !/^[0-9a-f]{128}$/.test(raw)) throw new TypeError('Today Canvas handoff is invalid');
  const provenance = dailyDerivedProvenance(route, raw, 'Canvas artwork');
  if (!provenance) throw new TypeError('Today Canvas provenance is incomplete');
  _type = typeId;
  _dailyResult = true;
  _error = null;
  _last = {
    typeId,
    type_label: gen.label,
    svg: gen.generate(hexToBytes(raw), { width: 1600, height: 1000 }),
    provenance,
    drawn_at: provenance.fetched_at,
    id: (await sha256Hex(`${raw}:${typeId}`)).slice(0, 10),
    title: titleFor(typeId, provenance),
    request: { type: typeId, source: 'daily-record' },
    archive_relations: relationsFromDailyRoute(route),
  };
  return true;
}

function render(rootEl) {
  clear(rootEl);
  const busy = _generating || Boolean(_busyAction);
  const frame = h('div', { class: `chamber-frame canvas-frame full-bleed reveal${_last && !_error ? ' has-result' : ''}` }, [
    h('div', { class: 'canvas-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 06/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
    ]),
    h('section', { class: 'canvas-config' }, [
      h('div', { class: 'stack-1' }, [
        h('span', { class: 'label' }, ['Visualization']),
        h('div', { class: 'canvas-type-grid' },
          [{ id: 'random', label: 'Any', description: 'Let entropy pick the generator.' },
           ...GENERATOR_LIST.map((id) => ({ id, label: GENERATORS[id].label, description: GENERATORS[id].description }))]
          .map((t) => h('button', {
            class: 'canvas-type-pill',
            'aria-current': t.id === _type ? 'true' : 'false',
            disabled: busy,
            onclick: () => applyCanvasControl(rootEl, () => { _type = t.id; }),
          }, [
            h('div', { class: 'canvas-type-label' }, [t.label]),
            h('div', { class: 'small muted' }, [t.description]),
          ]))
        ),
      ]),
      h('div', { class: 'row spread', style: { marginTop: '20px' } }, [
        h('div', { class: 'row', style: { gap: '16px', flexWrap: 'wrap' } }, [
        h('label', { class: 'row', style: { gap: '8px' } }, [
          h('span', { class: 'label', style: { marginBottom: 0 } }, ['Source']),
          h('select', {
            class: 'select', style: { width: '220px' },
            disabled: busy,
            onchange: (e) => applyCanvasControl(rootEl, () => { _source = e.target.value; }),
          },
            [
              ['quantum', 'Quantum (if available)'],
              ['preferred', 'Preferred chain'],
              ['nist-beacon', 'NIST Beacon'],
              ['random-org', 'random.org'],
              ['usgs-seismic', 'USGS earthquakes'],
              ['open-meteo', 'Open-Meteo'],
              ['system', 'On-device randomness'],
            ].map(([v, l]) => h('option', { value: v, selected: v === _source ? true : null }, [l]))
          ),
        ]),
        h('label', { class: 'row', style: { gap: '8px' } }, [
          h('span', { class: 'label', style: { marginBottom: 0 } }, ['Palette']),
          h('select', {
            class: 'select', style: { width: '220px' }, disabled: busy,
            onchange: (event) => applyCanvasControl(rootEl, () => { _paletteId = event.target.value; }),
          }, _palettes.map((palette) => h('option', {
            value: palette.id, selected: palette.id === _paletteId ? true : null,
          }, [`${palette.name}${palette.source.type === 'pack' ? ` · ${palette.source.label}` : ''}`]))),
        ]),
        ]),
        !_last && !_error ? h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => generate(rootEl),
          disabled: busy,
        }, [_generating ? 'Generating…' : 'Generate']) : h('span', {
          class: 'small muted canvas-auto-status', role: 'status',
        }, ['Changes regenerate automatically.']),
      ]),
    ]),
    _generating ? ResultStage({
      className: 'canvas-result canvas-loading',
      label: 'Generating artwork',
      status: 'loading',
      children: [Skeleton(4)],
    }) : (_error ? buildError(rootEl) : (_last ? buildResult(rootEl, _last) : buildEmptyCanvas())),
  ]);
  rootEl.appendChild(frame);
}

function applyCanvasControl(rootEl, update) {
  if (_generating || _busyAction) return;
  update();
  if (_last || _error) void generate(rootEl);
  else render(rootEl);
}

function buildEmptyCanvas() {
  const state = EmptyState(
    'Awaiting a seed',
    'Pick a visualization and a source. The universe will paint you a plate.',
  );
  state.classList.add('canvas-empty');
  return state;
}

async function generate(rootEl, repeatRequest = null) {
  if (_generating || _busyAction) return;
  const ctx = _ctx;
  if (!ctx) return;
  const lifecycle = _lifecycle;
  const request = repeatRequest
    ? structuredClone(repeatRequest)
    : (() => {
        const palette = _palettes.find((candidate) => candidate.id === _paletteId) || _palettes[0];
        return {
          type: _type,
          source: _source,
          palette_id: palette?.id || 'sortilune',
          palette_name: palette?.name || 'Sortilune',
          palette_colors: palette?.colors?.slice() || [],
          palette_source: palette?.source ? structuredClone(palette.source) : null,
        };
      })();
  _generating = true;
  _error = null;
  render(rootEl);
  try {
    // Pick generator
    let typeId = request.type;
    if (typeId === 'random') {
      const pick = await ctx.entropy.request({ kind: 'integer', range: [0, GENERATOR_LIST.length - 1], source: 'preferred' });
      typeId = GENERATOR_LIST[pick.value];
    }
    const gen = GENERATORS[typeId];

    // Draw 64 bytes of entropy
    const entropy = await ctx.entropy.request({
      kind: 'bytes',
      count: 64,
      source: request.source,
      fallback: request.source === 'quantum',
    });
    const bytes = hexToBytes(entropy.provenance.raw);

    const svgStr = gen.generate(bytes, { width: 1600, height: 1000, palette: request.palette_colors });
    const drawnAt = new Date().toISOString();
    const idHex = (await sha256Hex(entropy.provenance.raw + typeId)).slice(0, 10);
    const packReference = request.palette_source?.type === 'pack'
      ? ctx.content.reference(request.palette_source, request.palette_id, {
          id: request.palette_id,
          name: request.palette_name,
          colors: request.palette_colors,
        })
      : undefined;
    const result = {
      typeId,
      type_label: gen.label,
      svg: svgStr,
      provenance: entropy.provenance,
      drawn_at: drawnAt,
      id: idHex,
      title: titleFor(typeId, entropy.provenance),
      request,
      ...(packReference ? { pack_reference: packReference } : {}),
    };
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    _last = result;
    _dailyResult = false;
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    _error = { message: String(e?.message || e), request };
    toast(`Generation failed: ${_error.message}`, 'danger');
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _generating = false;
      render(rootEl);
    }
  }
}

function titleFor(typeId, provenance) {
  const date = new Date(provenance.fetched_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const sourceLabel = ({
    'nist-beacon': 'NIST pulse',
    'anu-quantum': 'ANU quantum',
    'random-org': 'atmospheric',
    'usgs-seismic': 'seismic',
    'open-meteo': 'weather',
    'system': 'on-device',
    'daily-record': 'Today',
  })[provenance.source_id] || provenance.source_id;
  return `${capitalize(GENERATORS[typeId]?.label || typeId)} — ${date}, seeded by ${sourceLabel} ${shortHash(provenance.raw, 6)}`;
}

function buildError(rootEl) {
  const busy = _generating || Boolean(_busyAction);
  return ResultStage({
    className: 'canvas-result canvas-error',
    label: 'Artwork generation error',
    status: 'error',
    children: [ErrorState(
      'Artwork was not generated',
      _error.message,
      ActionBar({
        label: 'Canvas error actions',
        primary: [h('button', {
          class: 'btn btn-primary',
          disabled: busy,
          onclick: () => generate(rootEl, _error.request),
        }, ['Retry'])],
        secondary: [h('button', {
          class: 'btn',
          disabled: busy,
          onclick: () => {
            _error = null;
            render(rootEl);
          },
        }, ['Clear'])],
      }),
    )],
  });
}

function buildResult(rootEl, result) {
  const busy = _generating || Boolean(_busyAction);
  const desktopAvailable = Boolean(window.__TAURI_INTERNALS__);
  return ResultStage({
    className: 'canvas-result',
    label: 'Generated artwork',
    status: 'result',
    children: [
      h('div', { class: 'canvas-art-stage' }, [
        h('div', { class: 'canvas-art', html: result.svg }),
      ]),
      h('div', { class: 'canvas-meta' }, [
        h('h3', { class: 'canvas-title' }, [result.title]),
        buildProvenance(result.provenance),
      ]),
      ActionBar({
        label: 'Canvas result actions',
        primary: [h('button', {
          class: 'btn btn-primary',
          disabled: busy || Boolean(result.saved_path),
          onclick: () => save(rootEl),
        }, [result.saved_path ? 'Saved' : (_busyAction === 'save' ? 'Saving…' : 'Save')])],
        secondary: [
          h('button', {
            class: 'btn',
            disabled: busy,
            title: 'Export a 3840 × 2400 PNG.',
            onclick: () => exportPNG(rootEl),
          }, [_busyAction === 'export' ? 'Exporting…' : 'Export']),
          h('button', {
            class: 'btn',
            disabled: busy || !desktopAvailable,
            title: desktopAvailable ? 'Set this artwork as the Windows wallpaper.' : 'Available in the portable desktop app.',
            onclick: () => setWallpaper(rootEl),
          }, [_busyAction === 'wallpaper' ? 'Setting wallpaper…' : 'Set as wallpaper']),
          h('button', {
            class: 'btn',
            disabled: busy,
            onclick: () => generate(rootEl, result.request),
          }, ['Repeat']),
          h('button', {
            class: 'btn btn-ghost',
            disabled: busy,
            onclick: () => clearCanvasResult(rootEl),
          }, ['Clear']),
        ],
      }),
    ],
  });
}

function clearCanvasResult(rootEl) {
  if (_generating || _busyAction) return;
  _last = null;
  _error = null;
  render(rootEl);
}

async function performResultAction(rootEl, action, task, onSuccess) {
  if (_generating || _busyAction || !_last) return;
  const ctx = _ctx;
  if (!ctx) return;
  const result = _last;
  const lifecycle = _lifecycle;
  _busyAction = action;
  render(rootEl);
  try {
    const value = await task(ctx, result);
    if (_ctx !== ctx || _lifecycle !== lifecycle || _last !== result) return;
    onSuccess?.(value, result);
  } catch (e) {
    if (_ctx !== ctx || _lifecycle !== lifecycle) return;
    const labels = { save: 'Save', export: 'Export', wallpaper: 'Wallpaper' };
    toast(`${labels[action] || 'Action'} failed: ${e.message || e}`, 'danger');
  } finally {
    if (_ctx === ctx && _lifecycle === lifecycle) {
      _busyAction = null;
      render(rootEl);
    }
  }
}

async function save(rootEl) {
  if (!_ctx?.archive || !_last || _last.saved_path) return;
  await performResultAction(rootEl, 'save', async (ctx, result) => {
    const {
      svg,
      provenance,
      saved_path: _savedPath,
      archive_relations: archiveRelations = [],
      pack_reference: packReference,
      ...payload
    } = result;
    return ctx.archive.save({
      chamber: 'canvas',
      type: 'canvas-work',
      createdAt: result.drawn_at,
      summary: result.title,
      payload,
      provenance,
      relations: ctx.projects.relations(_route, archiveRelations),
      pack: packReference,
      assets: [{
        role: 'artwork',
        mediaType: 'image/svg+xml',
        extension: 'svg',
        content: svg,
        width: 1600,
        height: 1000,
      }],
    });
  }, (saved, result) => {
    result.saved_path = saved.path;
    toast(`Saved → ${saved.path}`, 'success');
  });
}

async function exportPNG(rootEl) {
  await performResultAction(rootEl, 'export', async (_ctxValue, result) => {
    const blob = await renderSvgToPng(result.svg, 3840, 2400);
    triggerDownload(blob, `sortilune-${result.typeId}-${result.id}.png`);
  }, () => toast('PNG export ready.', 'success'));
}

async function setWallpaper(rootEl) {
  if (!window.__TAURI_INTERNALS__) return;
  await performResultAction(rootEl, 'wallpaper', async (_ctxValue, result) => {
    const blob = await renderSvgToPng(result.svg, 3840, 2400);
    const ab = await blob.arrayBuffer();
    const bytes = Array.from(new Uint8Array(ab));
    await invoke('set_wallpaper', { bytes });
  }, () => toast('Wallpaper set.', 'success'));
}

async function renderSvgToPng(svgStr, targetW, targetH) {
  // We need to substitute CSS variables with absolute colors so the offscreen
  // <img> render is faithful — getComputedStyle on the page picks them up.
  const cs = getComputedStyle(document.documentElement);
  const inlinedSvg = svgStr
    .replace(/var\((--[a-z0-9-]+)\)/gi, (_m, name) => cs.getPropertyValue(name).trim() || '#0a0e14');

  const blob = new Blob([inlinedSvg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas rendering is unavailable');
    // Fill background with surface color in case SVG transparency
    const bg = cs.getPropertyValue('--bg').trim() || '#0a0e14';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const output = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!output) throw new Error('PNG encoding returned no data');
    return output;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }
