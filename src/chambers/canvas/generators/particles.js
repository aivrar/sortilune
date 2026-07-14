import { makeRng, deriveAccent } from '../rng.js';

export const id = 'particles';
export const label = 'Particle traces';
export const description = 'Curved bubble-chamber tracks of fictional particles; momenta and decay branches from entropy.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width, H = height;
  const cx = W / 2, cy = H / 2;
  let inner = '';

  // Background reference circle (the chamber)
  inner += `<circle cx="${cx}" cy="${cy}" r="${Math.min(W, H) * 0.4}" fill="none" stroke="currentColor" stroke-width="0.4" opacity="0.4"/>`;

  // Tracks
  const tracks = 12 + rng.int(0, 14);
  for (let i = 0; i < tracks; i++) {
    inner += drawTrack(rng, accent, cx, cy, W, H);
  }
  // A few "vertex" events
  const vertexCount = 1 + rng.int(0, 3);
  for (let i = 0; i < vertexCount; i++) {
    const vx = cx + rng.range(-W * 0.2, W * 0.2);
    const vy = cy + rng.range(-H * 0.2, H * 0.2);
    inner += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="${(3 + rng.next() * 3).toFixed(2)}" fill="${accent}"/>`;
    inner += `<circle cx="${vx.toFixed(1)}" cy="${vy.toFixed(1)}" r="${(10 + rng.next() * 10).toFixed(2)}" fill="none" stroke="${accent}" stroke-width="0.5" opacity="0.4"/>`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" opacity="0.25"/>
    ${inner}
    <g font-family="JetBrains Mono, monospace" font-size="11" fill="currentColor" opacity="0.6">
      <text x="36" y="${H - 30}">BUBBLE CHAMBER TRACE · UNDATED EVENT</text>
      <text x="${W - 36}" y="${H - 30}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}

function drawTrack(rng, accent, cx, cy, W, H) {
  const startA = rng.angle();
  const startR = Math.min(W, H) * 0.42;
  const x0 = cx + startR * Math.cos(startA);
  const y0 = cy + startR * Math.sin(startA);
  // Spiral inward with decay
  const turns = 0.6 + rng.next() * 2.4;
  const segments = 80;
  const direction = rng.next() < 0.5 ? 1 : -1;
  let d = `M${x0.toFixed(1)},${y0.toFixed(1)} `;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const r = startR * (1 - t) * (0.85 + rng.next() * 0.15);
    const a = startA + direction * turns * Math.PI * 2 * t;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    d += `L${x.toFixed(1)},${y.toFixed(1)} `;
  }
  const useAccent = rng.next() < 0.3;
  return `<path d="${d}" fill="none" stroke="${useAccent ? accent : 'currentColor'}" stroke-width="${(0.7 + rng.next() * 0.5).toFixed(2)}" opacity="${(0.5 + rng.next() * 0.4).toFixed(2)}"/>`;
}
