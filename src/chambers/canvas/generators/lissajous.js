import { makeRng, deriveAccent } from '../rng.js';

export const id = 'lissajous';
export const label = 'Lissajous';
export const description = 'A family of phase-locked curves; parameters drawn from entropy.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width, H = height;
  const cx = W / 2, cy = H / 2;
  const r = Math.min(W, H) * 0.4;
  const curves = 4 + rng.int(0, 4);

  let inner = '';
  for (let i = 0; i < curves; i++) {
    const a = 1 + rng.int(0, 6);
    const b = 1 + rng.int(0, 6);
    const delta = rng.next() * Math.PI;
    const opacity = (0.3 + rng.next() * 0.55).toFixed(2);
    const isAccent = i === Math.floor(curves / 2);
    let d = '';
    const N = 1500;
    const localR = r * (0.6 + 0.4 * (i / curves));
    for (let t = 0; t <= N; t++) {
      const u = (t / N) * Math.PI * 2;
      const x = cx + localR * Math.sin(a * u + delta);
      const y = cy + localR * Math.sin(b * u);
      d += (t === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1) + ' ';
    }
    inner += `<path d="${d}" fill="none" stroke="${isAccent ? accent : 'currentColor'}" stroke-width="${(0.5 + rng.next() * 0.5).toFixed(2)}" opacity="${opacity}"/>`;
  }

  // crosshair
  inner += `<line x1="${cx - 14}" y1="${cy}" x2="${cx + 14}" y2="${cy}" stroke="${accent}" stroke-width="1"/>`;
  inner += `<line x1="${cx}" y1="${cy - 14}" x2="${cx}" y2="${cy + 14}" stroke="${accent}" stroke-width="1"/>`;

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" opacity="0.25"/>
    ${inner}
    <g font-family="JetBrains Mono, monospace" font-size="11" fill="currentColor" opacity="0.6">
      <text x="36" y="${H - 30}">LISSAJOUS FAMILY · PHASE LOCKED</text>
      <text x="${W - 36}" y="${H - 30}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
