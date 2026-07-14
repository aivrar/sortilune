import { makeRng, deriveAccent } from '../rng.js';

export const id = 'interference';
export const label = 'Wave interference';
export const description = 'Overlapping circular wavefronts with bright and dark interference fringes.';

export function generate(bytes, { width = 1600, height = 1000, palette } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes, palette);
  const W = width;
  const H = height;
  const sources = 2 + rng.int(0, 3);
  const points = Array.from({ length: sources }, () => ({
    x: rng.range(W * 0.18, W * 0.82),
    y: rng.range(H * 0.18, H * 0.82),
    wavelength: rng.range(34, 68),
    phase: rng.angle(),
  }));

  const wavefronts = points.map((point, sourceIndex) => {
    const maxRadius = Math.hypot(Math.max(point.x, W - point.x), Math.max(point.y, H - point.y));
    const rings = [];
    for (let radius = point.wavelength; radius < maxRadius; radius += point.wavelength) {
      rings.push(`<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${radius.toFixed(1)}" fill="none" stroke="${sourceIndex % 2 ? 'currentColor' : accent}" stroke-width="1.35" opacity="${(0.08 + (1 - radius / maxRadius) * 0.13).toFixed(2)}"/>`);
    }
    return `<g data-layer="wavefronts" data-source="${sourceIndex + 1}">${rings.join('')}</g>`;
  }).join('');

  const fringes = [];
  const step = 16;
  for (let y = 48; y < H - 48; y += step) {
    for (let x = 48; x < W - 48; x += step) {
      let sum = 0;
      for (const point of points) {
        const distance = Math.hypot(x - point.x, y - point.y);
        sum += Math.cos((distance / point.wavelength) * Math.PI * 2 + point.phase);
      }
      const amplitude = sum / sources;
      if (Math.abs(amplitude) < 0.48) continue;
      const strength = (Math.abs(amplitude) - 0.48) / 0.52;
      const radius = 1.8 + strength * 4.8;
      fringes.push(`<circle cx="${x}" cy="${y}" r="${radius.toFixed(2)}" fill="${amplitude > 0 ? accent : 'currentColor'}" opacity="${(0.24 + strength * 0.68).toFixed(2)}"/>`);
    }
  }

  const sourceMarks = points.map((point, index) => `<g data-layer="wave-source">
    <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="18" fill="${accent}" opacity="0.10" filter="url(#wave-glow)"/>
    <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="8" fill="var(--bg)" stroke="${accent}" stroke-width="2.5"/>
    <circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="2.8" fill="${accent}"/>
    <text x="${(point.x + 14).toFixed(1)}" y="${(point.y - 13).toFixed(1)}" font-family="JetBrains Mono, Consolas, monospace" font-size="13" fill="${accent}">S${index + 1}</text>
  </g>`).join('');

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet"
    style="color:var(--text-primary);background:var(--bg);" class="canvas-svg">
    <defs>
      <radialGradient id="wave-field" cx="50%" cy="50%" r="72%"><stop offset="0" stop-color="${accent}" stop-opacity="0.10"/><stop offset="1" stop-color="var(--bg)" stop-opacity="0"/></radialGradient>
      <filter id="wave-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7"/></filter>
    </defs>
    <rect width="${W}" height="${H}" fill="var(--bg)"/>
    <rect width="${W}" height="${H}" fill="url(#wave-field)"/>
    <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.26"/>
    ${wavefronts}
    <g data-layer="interference-fringes">${fringes.join('')}</g>
    ${sourceMarks}
    <g font-family="JetBrains Mono, Consolas, monospace" font-size="13" fill="currentColor" opacity="0.68">
      <text x="44" y="${H - 42}">WAVE INTERFERENCE · ${sources} COHERENT SOURCES</text>
      <text x="${W - 44}" y="${H - 42}" text-anchor="end" fill="${accent}">SORTILUNE</text>
    </g>
  </svg>`;
}
