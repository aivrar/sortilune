import { makeRng, deriveAccent } from '../rng.js';

export const id = 'voronoi';
export const label = 'Voronoi cells';
export const description = 'A cosmic-web tessellation derived from N seed points.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width, H = height;
  const n = 50 + rng.int(0, 70);
  const seeds = [];
  for (let i = 0; i < n; i++) {
    seeds.push({ x: rng.range(0, W), y: rng.range(0, H) });
  }

  // Render via raster: for each pixel at coarse resolution, find nearest seed.
  // Then trace cell boundaries by where the nearest-seed-index changes.
  const cell = 6; // px
  const cols = Math.floor(W / cell);
  const rows = Math.floor(H / cell);
  const grid = new Int16Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const px = c * cell + cell / 2;
      const py = r * cell + cell / 2;
      let best = 0, bestD = Infinity;
      for (let k = 0; k < seeds.length; k++) {
        const dx = px - seeds[k].x;
        const dy = py - seeds[k].y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = k; }
      }
      grid[r * cols + c] = best;
    }
  }
  let inner = '';
  // Draw vertical edges
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = grid[r * cols + c];
      const b = grid[r * cols + c + 1];
      if (a !== b) {
        const x = (c + 1) * cell;
        const y = r * cell;
        inner += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + cell}" stroke="currentColor" stroke-width="1.1" opacity="0.85"/>`;
      }
    }
  }
  // Horizontal edges
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r * cols + c];
      const b = grid[(r + 1) * cols + c];
      if (a !== b) {
        const x = c * cell;
        const y = (r + 1) * cell;
        inner += `<line x1="${x}" y1="${y}" x2="${x + cell}" y2="${y}" stroke="currentColor" stroke-width="1.1" opacity="0.85"/>`;
      }
    }
  }
  // Seeds in accent — larger so they're visible against the grid
  for (const s of seeds) {
    inner += `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="3" fill="${accent}"/>`;
  }

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" opacity="0.25"/>
    ${inner}
    <g font-family="JetBrains Mono, monospace" font-size="11" fill="currentColor" opacity="0.6">
      <text x="36" y="${H - 30}">VORONOI TESSELLATION · COSMIC WEB</text>
      <text x="${W - 36}" y="${H - 30}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
