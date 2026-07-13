import { makeRng, deriveAccent } from '../rng.js';

export const id = 'spectral';
export const label = 'Spectrum';
export const description = 'A horizontal spectrum plot with emission and absorption lines, like a stellar spectrogram.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width, H = height;
  const margin = 80;
  const baselineY = H / 2;
  const plotW = W - margin * 2;

  const emissionLines = 16 + rng.int(0, 18);
  const absorptionLines = 12 + rng.int(0, 14);

  let inner = '';

  // baseline
  inner += `<line x1="${margin}" y1="${baselineY}" x2="${W - margin}" y2="${baselineY}" stroke="currentColor" stroke-width="0.6" opacity="0.55"/>`;

  // ticks
  const ticks = 20;
  for (let i = 0; i <= ticks; i++) {
    const x = margin + (i / ticks) * plotW;
    const h = i % 5 === 0 ? 12 : 5;
    inner += `<line x1="${x.toFixed(1)}" y1="${baselineY}" x2="${x.toFixed(1)}" y2="${baselineY + h}" stroke="currentColor" stroke-width="0.6" opacity="0.55"/>`;
    if (i % 5 === 0) {
      inner += `<text x="${x.toFixed(1)}" y="${baselineY + 26}" font-family="JetBrains Mono, monospace" font-size="10" fill="currentColor" opacity="0.55" text-anchor="middle">${(380 + i * 20).toFixed(0)}nm</text>`;
    }
  }

  // emission lines (upward, accent)
  for (let i = 0; i < emissionLines; i++) {
    const x = margin + rng.next() * plotW;
    const intensity = 60 + rng.next() * 220;
    inner += `<line x1="${x.toFixed(1)}" y1="${baselineY}" x2="${x.toFixed(1)}" y2="${(baselineY - intensity).toFixed(1)}" stroke="${accent}" stroke-width="${(0.7 + rng.next() * 0.6).toFixed(2)}" opacity="${(0.5 + rng.next() * 0.5).toFixed(2)}"/>`;
  }
  // absorption (downward, dim)
  for (let i = 0; i < absorptionLines; i++) {
    const x = margin + rng.next() * plotW;
    const depth = 30 + rng.next() * 140;
    inner += `<line x1="${x.toFixed(1)}" y1="${baselineY}" x2="${x.toFixed(1)}" y2="${(baselineY + depth).toFixed(1)}" stroke="currentColor" stroke-width="0.6" opacity="${(0.3 + rng.next() * 0.5).toFixed(2)}"/>`;
  }
  // a soft continuum band
  inner += `<rect x="${margin}" y="${baselineY - 1}" width="${plotW}" height="2" fill="${accent}" opacity="0.18"/>`;

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" opacity="0.25"/>
    ${inner}
    <g font-family="JetBrains Mono, monospace" font-size="11" fill="currentColor" opacity="0.6">
      <text x="36" y="${H - 30}">STELLAR SPECTRUM · COSMIC ENTROPY ATLAS</text>
      <text x="${W - 36}" y="${H - 30}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
