/**
 * The Canvas chamber.
 * Generative scientific-illustration artwork from physical entropy.
 * Six generators: constellation, spectral, particles, lissajous, voronoi,
 * wave interference. Each takes entropy bytes and returns an SVG.
 *
 * Actions: save to archive (svg + json), export PNG at 4K, set as wallpaper.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { fileSafeISO, hexToBytes, shortHash } from '../../lib/format.js';
import { sha256Hex } from '../../lib/hash.js';
import { buildProvenance, toast } from '../lottery/_shared.js';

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
let _last = null;          // { typeId, svg, provenance, drawn_at, id, title }

export function mount(rootEl, ctx) {
  _ctx = ctx;
  render(rootEl);
}

export function unmount() {
  _ctx = null;
}

function render(rootEl) {
  clear(rootEl);
  const frame = h('div', { class: 'chamber-frame full-bleed reveal' }, [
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
            onclick: () => { _type = t.id; render(rootEl); },
          }, [
            h('div', { class: 'canvas-type-label' }, [t.label]),
            h('div', { class: 'small muted' }, [t.description]),
          ]))
        ),
      ]),
      h('div', { class: 'row spread', style: { marginTop: '20px' } }, [
        h('label', { class: 'row', style: { gap: '8px' } }, [
          h('span', { class: 'label', style: { marginBottom: 0 } }, ['Source']),
          h('select', {
            class: 'select', style: { width: '220px' },
            onchange: (e) => { _source = e.target.value; },
          },
            [
              ['quantum', 'Quantum (if available)'],
              ['preferred', 'Preferred chain'],
              ['nist-beacon', 'NIST Beacon'],
              ['random-org', 'random.org'],
              ['usgs-seismic', 'USGS earthquakes'],
              ['open-meteo', 'Open-Meteo'],
              ['system', 'System fallback'],
            ].map(([v, l]) => h('option', { value: v, selected: v === _source ? true : null }, [l]))
          ),
        ]),
        h('button', {
          class: 'btn btn-primary btn-big',
          onclick: () => generate(rootEl),
          disabled: _generating,
        }, [_generating ? 'generating…' : (_last ? 'Regenerate' : 'Generate')]),
      ]),
    ]),
    _last ? buildResult(rootEl) : h('div', { class: 'canvas-empty muted center-x', style: { padding: '60px' } }, [
      'Pick a visualization and a source. The universe will paint you a plate.',
    ]),
  ]);
  rootEl.appendChild(frame);
}

async function generate(rootEl) {
  if (_generating) return;
  _generating = true;
  render(rootEl);
  try {
    // Pick generator
    let typeId = _type;
    if (typeId === 'random') {
      const pick = await _ctx.entropy.request({ kind: 'integer', range: [0, GENERATOR_LIST.length - 1], source: 'preferred' });
      typeId = GENERATOR_LIST[pick.value];
    }
    const gen = GENERATORS[typeId];

    // Draw 64 bytes of entropy
    const entropy = await _ctx.entropy.request({
      kind: 'bytes',
      count: 64,
      source: _source,
      fallback: _source === 'quantum',
    });
    const bytes = hexToBytes(entropy.provenance.raw);

    const svgStr = gen.generate(bytes, { width: 1600, height: 1000 });
    const drawnAt = new Date().toISOString();
    const idHex = (await sha256Hex(entropy.provenance.raw + typeId)).slice(0, 10);
    _last = {
      typeId,
      type_label: gen.label,
      svg: svgStr,
      provenance: entropy.provenance,
      drawn_at: drawnAt,
      id: idHex,
      title: titleFor(typeId, entropy.provenance),
    };
  } catch (e) {
    if (_ctx) toast(`Generation failed: ${e.message || e}`, 'danger');
  }
  _generating = false;
  if (!_ctx) return;
  render(rootEl);
}

function titleFor(typeId, provenance) {
  const date = new Date(provenance.fetched_at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const sourceLabel = ({
    'nist-beacon': 'NIST pulse',
    'anu-quantum': 'ANU quantum',
    'random-org': 'atmospheric',
    'usgs-seismic': 'seismic',
    'open-meteo': 'weather',
    'system': 'system',
  })[provenance.source_id] || provenance.source_id;
  return `${capitalize(GENERATORS[typeId]?.label || typeId)} — ${date}, seeded by ${sourceLabel} ${shortHash(provenance.raw, 6)}`;
}

function buildResult(rootEl) {
  return h('section', { class: 'canvas-result' }, [
    h('div', { class: 'canvas-art-stage' }, [
      h('div', { class: 'canvas-art', html: _last.svg }),
    ]),
    h('div', { class: 'canvas-meta panel' }, [
      h('h3', { class: 'canvas-title' }, [_last.title]),
      buildProvenance(_last.provenance),
      h('div', { class: 'row', style: { gap: '12px', marginTop: '16px', flexWrap: 'wrap' } }, [
        h('button', { class: 'btn btn-primary', onclick: () => save() }, ['Save to archive']),
        h('button', { class: 'btn', onclick: () => exportPNG() }, ['Export PNG (4K)']),
        h('button', { class: 'btn', onclick: () => setWallpaper() }, ['Set as wallpaper']),
        h('button', { class: 'btn btn-ghost', onclick: () => generate(rootEl) }, ['Regenerate']),
      ]),
    ]),
  ]);
}

async function save() {
  if (!_ctx?.archive || !_last) return;
  const stamp = fileSafeISO(new Date(_last.drawn_at));
  const baseRel = `archive/canvas/${stamp}__work_${_last.id}`;
  try {
    await _ctx.archive.writeText(`${baseRel}.svg`, _last.svg);
    await _ctx.archive.writeJSON(`${baseRel}.json`, {
      human_summary: _last.title,
      type: 'canvas-work',
      generator: _last.typeId,
      ..._last,
      // remove the large svg from JSON to keep it small; reference the sibling .svg file
      svg: undefined,
      svg_path: `${baseRel}.svg`,
    });
    toast(`Saved → ${baseRel}.(svg|json)`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}

async function exportPNG() {
  if (!_last) return;
  try {
    const blob = await renderSvgToPng(_last.svg, 3840, 2400);
    triggerDownload(blob, `sortilune-${_last.typeId}-${_last.id}.png`);
  } catch (e) {
    toast(`Export failed: ${e.message || e}`, 'danger');
  }
}

async function setWallpaper() {
  if (!_last) return;
  try {
    // Render PNG
    const blob = await renderSvgToPng(_last.svg, 3840, 2400);
    const ab = await blob.arrayBuffer();
    const bytes = Array.from(new Uint8Array(ab));

    if (!window.__TAURI_INTERNALS__) {
      toast('Wallpaper-setting requires the desktop build.', 'danger');
      return;
    }
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_wallpaper', { bytes });
    toast('Wallpaper set.', 'success');
  } catch (e) {
    toast(`Could not set wallpaper: ${e.message || e}`, 'danger');
  }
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
    // Fill background with surface color in case SVG transparency
    const bg = cs.getPropertyValue('--bg').trim() || '#0a0e14';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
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
