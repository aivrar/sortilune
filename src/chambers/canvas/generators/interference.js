import { makeRng, deriveAccent } from '../rng.js';

export const id = 'interference';
export const label = 'Wave interference';
export const description = 'Concentric wavefronts from N sources; bright fringes where they meet.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width, H = height;
  const sources = 2 + rng.int(0, 3);
  const points = [];
  for (let i = 0; i < sources; i++) {
    points.push({
      x: rng.range(W * 0.2, W * 0.8),
      y: rng.range(H * 0.2, H * 0.8),
      wavelength: 20 + rng.next() * 40,
      phase: rng.next() * Math.PI * 2,
    });
  }
  let inner = '';
  // Sample on a grid; for each grid point sum cosines, draw a dot if peak
  const step = 10;
  for (let y = step; y < H - step; y += step) {
    for (let x = step; x < W - step; x += step) {
      let sum = 0;
      for (const p of points) {
        const d = Math.hypot(x - p.x, y - p.y);
        sum += Math.cos((d / p.wavelength) * Math.PI * 2 + p.phase);
      }
      const amp = sum / sources;
      if (amp > 0.7) {
        inner += `<circle cx="${x}" cy="${y}" r="${(1.2 + amp * 1.2).toFixed(2)}" fill="${accent}" opacity="${Math.min(0.9, amp).toFixed(2)}"/>`;
      } else if (amp < -0.7) {
        inner += `<circle cx="${x}" cy="${y}" r="1" fill="currentColor" opacity="${Math.min(0.45, -amp * 0.5).toFixed(2)}"/>`;
      }
    }
  }
  // sources marked
  for (const p of points) {
    inner += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="none" stroke="${accent}" stroke-width="1.5"/>`;
    inner += `<line x1="${p.x.toFixed(1) - 8}" y1="${p.y.toFixed(1)}" x2="${p.x.toFixed(1) + 8}" y2="${p.y.toFixed(1)}" stroke="${accent}" stroke-width="1"/>`;
    inner += `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1) - 8}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1) + 8}" stroke="${accent}" stroke-width="1"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" opacity="0.25"/>
    ${inner}
    <g font-family="JetBrains Mono, monospace" font-size="11" fill="currentColor" opacity="0.6">
      <text x="36" y="${H - 30}">WAVE INTERFERENCE PATTERN · ${sources} SOURCES</text>
      <text x="${W - 36}" y="${H - 30}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
