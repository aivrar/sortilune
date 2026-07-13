import { makeRng, deriveAccent } from '../rng.js';

export const id = 'constellation';
export const label = 'Constellation';
export const description = 'A field of stars with suggestive line-clusters; a plate from an imagined atlas.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width, H = height;
  const starCount = 90 + rng.int(0, 80);
  const stars = [];
  for (let i = 0; i < starCount; i++) {
    stars.push({
      x: rng.range(40, W - 40),
      y: rng.range(40, H - 40),
      r: rng.next() < 0.85 ? 0.6 + rng.next() * 1.0 : 1.4 + rng.next() * 2.6,
      bright: rng.next() < 0.18,
    });
  }
  // Pick a few clusters
  const constellationCount = 3 + rng.int(0, 4);
  const constellations = [];
  for (let c = 0; c < constellationCount; c++) {
    const cx = rng.range(120, W - 120);
    const cy = rng.range(120, H - 120);
    const segments = 3 + rng.int(0, 5);
    const radius = 90 + rng.next() * 200;
    const angle0 = rng.angle();
    const pts = [];
    let lastA = angle0;
    for (let k = 0; k < segments; k++) {
      const a = lastA + (rng.next() - 0.5) * Math.PI;
      const r = radius * (0.4 + rng.next() * 0.8);
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      pts.push({ x, y });
      lastA = a;
    }
    constellations.push(pts);
  }

  let starsSvg = '';
  for (const s of stars) {
    const fill = s.bright ? accent : 'currentColor';
    const op = (0.35 + rng.next() * 0.5).toFixed(2);
    starsSvg += `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${s.r.toFixed(2)}" fill="${fill}" opacity="${op}"/>`;
  }

  let linesSvg = '';
  let dotsSvg = '';
  for (const c of constellations) {
    for (let i = 0; i < c.length - 1; i++) {
      linesSvg += `<line x1="${c[i].x.toFixed(1)}" y1="${c[i].y.toFixed(1)}" x2="${c[i + 1].x.toFixed(1)}" y2="${c[i + 1].y.toFixed(1)}" stroke="${accent}" stroke-width="0.6" opacity="0.7"/>`;
    }
    for (const p of c) {
      dotsSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.2" fill="${accent}"/>`;
      dotsSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" fill="none" stroke="${accent}" stroke-width="0.5" opacity="0.4"/>`;
    }
  }

  return wrap(W, H, starsSvg + linesSvg + dotsSvg, { accent, label: 'CONSTELLATION · LATE NIGHT WATCH' });
}

function wrap(W, H, inner, { accent, label }) {
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary); background:var(--bg);" class="canvas-svg">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="${20}" y="${20}" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" opacity="0.25"/>
    ${inner}
    <g font-family="JetBrains Mono, Consolas, monospace" font-size="11" fill="currentColor" opacity="0.6">
      <text x="${36}" y="${H - 30}">${label}</text>
      <text x="${W - 36}" y="${H - 30}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
