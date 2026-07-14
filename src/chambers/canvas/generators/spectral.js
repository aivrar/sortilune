import { makeRng, deriveAccent } from '../rng.js';

export const id = 'spectral';
export const label = 'Spectrum';
export const description = 'A luminous stellar spectrum with a continuum profile and readable emission peaks.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width;
  const H = height;
  const left = 105;
  const right = W - 70;
  const top = 95;
  const baseline = H * 0.76;
  const plotWidth = right - left;
  const emissionLines = Array.from({ length: 12 + rng.int(0, 10) }, () => ({
    x: left + rng.next() * plotWidth,
    height: rng.range(120, 470),
    width: rng.range(2.1, 5.4),
  })).sort((a, b) => a.x - b.x);

  const samples = 112;
  const profile = [];
  for (let index = 0; index <= samples; index += 1) {
    const x = left + (index / samples) * plotWidth;
    const t = index / samples;
    let intensity = 90 + Math.sin(t * Math.PI) * 92 + Math.sin(t * Math.PI * 5 + rng.next() * 0.35) * 22;
    for (const line of emissionLines) {
      const distance = (x - line.x) / Math.max(12, line.width * 7);
      intensity += line.height * 0.46 * Math.exp(-(distance * distance));
    }
    profile.push({ x, y: Math.max(top + 35, baseline - intensity) });
  }
  const profilePath = profile.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const areaPath = `${profilePath} L${right} ${baseline} L${left} ${baseline} Z`;

  const grid = Array.from({ length: 7 }, (_, index) => {
    const y = top + index * ((baseline - top) / 6);
    return `<line x1="${left}" y1="${y.toFixed(1)}" x2="${right}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-width="1" opacity="0.10"/>`;
  }).join('');
  const ticks = Array.from({ length: 9 }, (_, index) => {
    const x = left + (index / 8) * plotWidth;
    const wavelength = Math.round(380 + index * 50);
    return `<line x1="${x.toFixed(1)}" y1="${top}" x2="${x.toFixed(1)}" y2="${baseline + 12}" stroke="currentColor" stroke-width="1" opacity="0.10"/>
      <text x="${x.toFixed(1)}" y="${baseline + 38}" text-anchor="middle" font-family="JetBrains Mono, Consolas, monospace" font-size="13" fill="currentColor" opacity="0.62">${wavelength} nm</text>`;
  }).join('');

  const lines = emissionLines.map((line, index) => {
    const y = Math.max(top + 20, baseline - line.height);
    const wavelength = Math.round(380 + ((line.x - left) / plotWidth) * 400);
    const label = index % 4 === 0
      ? `<text x="${line.x.toFixed(1)}" y="${Math.max(top + 16, y - 14).toFixed(1)}" text-anchor="middle" font-family="JetBrains Mono, Consolas, monospace" font-size="12" fill="${accent}" opacity="0.78">${wavelength}</text>`
      : '';
    return `<g data-layer="emission-line">
      <line x1="${line.x.toFixed(1)}" y1="${baseline}" x2="${line.x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${accent}" stroke-width="${line.width.toFixed(1)}" opacity="0.88"/>
      <line x1="${line.x.toFixed(1)}" y1="${baseline}" x2="${line.x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${accent}" stroke-width="${(line.width * 4).toFixed(1)}" opacity="0.10" filter="url(#spectrum-glow)"/>
      ${label}
    </g>`;
  }).join('');

  const absorption = Array.from({ length: 18 + rng.int(0, 16) }, () => {
    const x = left + rng.next() * plotWidth;
    const depth = rng.range(22, 95);
    return `<line x1="${x.toFixed(1)}" y1="${baseline}" x2="${x.toFixed(1)}" y2="${(baseline + depth).toFixed(1)}" stroke="currentColor" stroke-width="${rng.range(1, 2.5).toFixed(1)}" opacity="${rng.range(0.24, 0.62).toFixed(2)}"/>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <defs>
      <linearGradient id="spectrum-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accent}" stop-opacity="0.42"/><stop offset="1" stop-color="${accent}" stop-opacity="0.03"/></linearGradient>
      <linearGradient id="spectrum-band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7b78ff" stop-opacity="0.16"/><stop offset="0.35" stop-color="${accent}" stop-opacity="0.20"/><stop offset="0.72" stop-color="#e7b06f" stop-opacity="0.18"/><stop offset="1" stop-color="#d86f68" stop-opacity="0.14"/></linearGradient>
      <filter id="spectrum-glow" x="-100%" y="-20%" width="300%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <rect width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.26"/>
    <rect x="${left}" y="${top}" width="${plotWidth}" height="${baseline - top}" fill="url(#spectrum-band)" opacity="0.42"/>
    <g data-layer="spectrum-grid">${grid}${ticks}</g>
    <path d="${areaPath}" fill="url(#spectrum-fill)"/>
    <path d="${profilePath}" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linejoin="round" opacity="0.92"/>
    <line x1="${left}" y1="${baseline}" x2="${right}" y2="${baseline}" stroke="currentColor" stroke-width="1.6" opacity="0.62"/>
    <g data-layer="emission-spectrum">${lines}</g>
    <g data-layer="absorption-spectrum">${absorption}</g>
    <text x="${left}" y="${top - 24}" font-family="JetBrains Mono, Consolas, monospace" font-size="15" fill="${accent}" opacity="0.84">RELATIVE INTENSITY / WAVELENGTH</text>
    <g font-family="JetBrains Mono, Consolas, monospace" font-size="13" fill="currentColor" opacity="0.68">
      <text x="44" y="${H - 42}">STELLAR SPECTRUM · ENTROPY EMISSION PROFILE</text>
      <text x="${W - 44}" y="${H - 42}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
