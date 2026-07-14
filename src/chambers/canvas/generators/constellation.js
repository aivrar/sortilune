import { makeRng, deriveAccent } from '../rng.js';

export const id = 'constellation';
export const label = 'Constellation';
export const description = 'A luminous star atlas with connected figures and deep-field detail.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width;
  const H = height;
  const stars = Array.from({ length: 160 + rng.int(0, 90) }, () => ({
    x: rng.range(44, W - 44),
    y: rng.range(44, H - 44),
    radius: rng.next() < 0.82 ? rng.range(1.1, 2.5) : rng.range(3, 6.5),
    opacity: rng.range(0.42, 0.96),
    accent: rng.next() < 0.22,
  }));

  const figures = [];
  const figureCount = 4 + rng.int(0, 4);
  for (let figureIndex = 0; figureIndex < figureCount; figureIndex += 1) {
    const points = [];
    let x = rng.range(W * 0.16, W * 0.84);
    let y = rng.range(H * 0.18, H * 0.80);
    const pointCount = 5 + rng.int(0, 5);
    for (let pointIndex = 0; pointIndex < pointCount; pointIndex += 1) {
      points.push({ x, y });
      const angle = rng.angle();
      const distance = rng.range(75, 180);
      x = clamp(x + Math.cos(angle) * distance, 76, W - 76);
      y = clamp(y + Math.sin(angle) * distance, 76, H - 76);
    }
    figures.push(points);
  }

  const starField = stars.map((star) => {
    const color = star.accent ? accent : 'currentColor';
    const core = `<circle cx="${star.x.toFixed(1)}" cy="${star.y.toFixed(1)}" r="${star.radius.toFixed(1)}" fill="${color}" opacity="${star.opacity.toFixed(2)}"/>`;
    if (star.radius < 3) return core;
    return `<circle cx="${star.x.toFixed(1)}" cy="${star.y.toFixed(1)}" r="${(star.radius * 3.4).toFixed(1)}" fill="${color}" opacity="0.10" filter="url(#star-glow)"/>${core}`;
  }).join('');

  const atlasFigures = figures.map((points, index) => {
    const path = points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
    const nodes = points.map((point, pointIndex) => `
      <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${pointIndex === 0 ? 5.4 : 4}" fill="${accent}"/>
      <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${pointIndex === 0 ? 18 : 12}" fill="none" stroke="${accent}" stroke-width="1" opacity="0.32"/>`).join('');
    const labelPoint = points[0];
    return `<g data-layer="constellation-figure">
      <polyline points="${path}" fill="none" stroke="${accent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>
      <polyline points="${path}" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round" opacity="0.08" filter="url(#star-glow)"/>
      ${nodes}
      <text x="${(labelPoint.x + 15).toFixed(1)}" y="${(labelPoint.y - 14).toFixed(1)}" fill="${accent}" font-family="JetBrains Mono, Consolas, monospace" font-size="13" opacity="0.72">FIG ${String(index + 1).padStart(2, '0')}</text>
    </g>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <defs>
      <radialGradient id="constellation-sky" cx="50%" cy="46%" r="72%">
        <stop offset="0" stop-color="${accent}" stop-opacity="0.10"/>
        <stop offset="0.58" stop-color="${accent}" stop-opacity="0.025"/>
        <stop offset="1" stop-color="var(--bg)" stop-opacity="0"/>
      </radialGradient>
      <filter id="star-glow" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="4"/></filter>
    </defs>
    <rect width="${W}" height="${H}" fill="var(--bg)"/>
    <rect width="${W}" height="${H}" fill="url(#constellation-sky)"/>
    <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.26"/>
    <g data-layer="deep-star-field">${starField}</g>
    <g data-layer="atlas-figures">${atlasFigures}</g>
    <g font-family="JetBrains Mono, Consolas, monospace" font-size="13" fill="currentColor" opacity="0.68">
      <text x="44" y="${H - 42}">CONSTELLATION · ENTROPY STAR ATLAS</text>
      <text x="${W - 44}" y="${H - 42}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
