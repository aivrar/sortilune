/**
 * Entropy-seeded SVG illustration for an Oracle draw.
 * Generates a unique cosmic-style line drawing per draw. The seed comes from
 * the entropy bytes; the deck/category influences the palette.
 *
 * The illustration is intentionally restrained: a frame, a central motif
 * (rings, lines, points, glyphs), and minimal labels. It is meant to feel
 * like a plate from a 1960s astronomy textbook, not a tarot card.
 */

const PALETTES = {
  major:     { stroke: 'var(--accent)',    accent: 'var(--highlight)' },
  wands:     { stroke: 'var(--accent)',    accent: '#e08552' },
  cups:      { stroke: 'var(--highlight)', accent: '#5fb3a5' },
  swords:    { stroke: '#b8c4d4',          accent: 'var(--highlight)' },
  pentacles: { stroke: 'var(--accent)',    accent: '#a48a4a' },
  // I-Ching
  iching:    { stroke: 'var(--accent)',    accent: 'var(--highlight)' },
  // Runes
  rune:      { stroke: 'var(--accent)',    accent: '#c98a4a' },
  // Cosmic deck per category
  interior:  { stroke: 'var(--text-primary)', accent: 'var(--accent)' },
  motion:    { stroke: 'var(--accent)',       accent: 'var(--highlight)' },
  boundary:  { stroke: 'var(--highlight)',    accent: 'var(--accent)' },
  light:     { stroke: 'var(--accent)',       accent: '#e8d5a8' },
  matter:    { stroke: 'var(--text-primary)', accent: 'var(--accent)' },
  scale:     { stroke: 'var(--highlight)',    accent: '#a48a4a' },
  default:   { stroke: 'var(--accent)',       accent: 'var(--highlight)' },
};

/** Generate an SVG illustration string. */
export function makeIllustration({ rawBytes, deck, card, size = 380 }) {
  const rng = makeRng(rawBytes || randomBytes(32));
  const paletteKey = pickPaletteKey(deck, card);
  const palette = PALETTES[paletteKey] || PALETTES.default;

  // Choose a motif by rng. Multiple compositional schemes.
  const motifIdx = Math.floor(rng() * 5);
  const motif = MOTIFS[motifIdx];

  const W = size;
  const H = size;
  const inner = motif({ W, H, rng, palette });

  const labelText = labelFor(deck, card);

  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="oracle-illustration"
    style="color:${palette.stroke}">
    <rect x="0" y="0" width="${W}" height="${H}" fill="none"/>
    <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="currentColor" stroke-width="1" opacity="0.55"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="currentColor" stroke-width="0.5" opacity="0.3"/>
    <g transform="translate(0, 0)">${inner}</g>
    <g font-family="JetBrains Mono, Consolas, monospace" font-size="9" fill="currentColor" opacity="0.65">
      <text x="${W / 2}" y="${H - 28}" text-anchor="middle">${escape(labelText)}</text>
    </g>
  </svg>`;
}

// ---------- motifs ----------

const MOTIFS = [motifConstellation, motifRings, motifLinesAndPoints, motifGrid, motifTrace];

function motifConstellation({ W, H, rng, palette }) {
  const cx = W / 2, cy = H / 2;
  const n = 22 + Math.floor(rng() * 14);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const r = 40 + rng() * (W / 2 - 55);
    const a = rng() * Math.PI * 2;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), size: 1.8 + rng() * 2.6 });
  }
  const order = pts.slice().sort((a, b) => a.x - b.x);
  let lines = '';
  for (let i = 0; i < order.length - 1; i++) {
    const a = order[i], b = order[i + 1];
    if (rng() < 0.8) {
      lines += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="currentColor" stroke-width="1" opacity="0.85"/>`;
    }
  }
  let dots = '';
  for (const p of pts) {
    dots += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.size.toFixed(2)}" fill="currentColor"/>`;
  }
  return `<circle cx="${cx}" cy="${cy}" r="46" fill="none" stroke="currentColor" stroke-width="0.8" opacity="0.7"/>
    ${lines}${dots}
    <line x1="${cx - 12}" y1="${cy}" x2="${cx + 12}" y2="${cy}" stroke="${palette.accent}" stroke-width="1.5"/>
    <line x1="${cx}" y1="${cy - 12}" x2="${cx}" y2="${cy + 12}" stroke="${palette.accent}" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="2.5" fill="${palette.accent}"/>`;
}

function motifRings({ W, H, rng, palette }) {
  const cx = W / 2, cy = H / 2;
  const rings = 6 + Math.floor(rng() * 4);
  let out = '';
  for (let i = 0; i < rings; i++) {
    const r = 28 + i * (W / 2 - 45) / rings;
    const dash = rng() < 0.5 ? `stroke-dasharray="${(2 + rng() * 4).toFixed(1)} ${(3 + rng() * 6).toFixed(1)}"` : '';
    out += `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" stroke="currentColor" stroke-width="1" opacity="0.75" ${dash}/>`;
  }
  const dotsOnRing = 10 + Math.floor(rng() * 8);
  const outerR = 28 + (rings - 1) * (W / 2 - 45) / rings;
  for (let i = 0; i < dotsOnRing; i++) {
    const a = rng() * Math.PI * 2;
    const x = cx + outerR * Math.cos(a);
    const y = cy + outerR * Math.sin(a);
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2.2 + rng() * 1.8).toFixed(2)}" fill="${palette.accent}"/>`;
  }
  out += `<circle cx="${cx}" cy="${cy}" r="8" fill="${palette.accent}"/>`;
  out += `<circle cx="${cx}" cy="${cy}" r="14" fill="none" stroke="${palette.accent}" stroke-width="1"/>`;
  return out;
}

function motifLinesAndPoints({ W, H, rng, palette }) {
  let out = '';
  const tracks = 12 + Math.floor(rng() * 10);
  for (let t = 0; t < tracks; t++) {
    const startY = 60 + rng() * (H - 120);
    const endY = startY + (rng() - 0.5) * 80;
    const curve = (rng() - 0.5) * 90;
    const startX = 30, endX = W - 30;
    const path = `M${startX},${startY.toFixed(1)} Q${(W / 2).toFixed(1)},${(startY + curve).toFixed(1)} ${endX},${endY.toFixed(1)}`;
    out += `<path d="${path}" fill="none" stroke="currentColor" stroke-width="1" opacity="${(0.55 + rng() * 0.4).toFixed(2)}"/>`;
    if (rng() < 0.6) {
      const t = 0.3 + rng() * 0.4;
      const x = (1 - t) * (1 - t) * startX + 2 * (1 - t) * t * (W / 2) + t * t * endX;
      const y = (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * (startY + curve) + t * t * endY;
      out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(2 + rng() * 2).toFixed(2)}" fill="${palette.accent}"/>`;
    }
  }
  return out;
}

function motifGrid({ W, H, rng, palette }) {
  const n = 14 + Math.floor(rng() * 10);
  const pts = [];
  for (let i = 0; i < n; i++) {
    pts.push({ x: 40 + rng() * (W - 80), y: 40 + rng() * (H - 80) });
  }
  let out = '';
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < W / 2.5) {
        out += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="currentColor" stroke-width="0.7" opacity="${(0.55 - d / (W * 1.8)).toFixed(2)}"/>`;
      }
    }
  }
  for (const p of pts) {
    out += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="${palette.accent}"/>`;
  }
  return out;
}

function motifTrace({ W, H, rng, palette }) {
  const cx = W / 2, cy = H / 2;
  // Ensure a and b are different for an actual Lissajous, not a straight line.
  const a = 1 + Math.floor(rng() * 4);
  let b = 1 + Math.floor(rng() * 4);
  if (b === a) b = ((b) % 4) + 1;
  const phase = rng() * Math.PI;
  const r = W / 2 - 50;
  let d = '';
  for (let t = 0; t <= 800; t++) {
    const u = (t / 800) * Math.PI * 2;
    const x = cx + r * Math.sin(a * u + phase);
    const y = cy + r * Math.sin(b * u);
    d += (t === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1) + ' ';
  }
  // A second offset trace in accent colour for richness
  let d2 = '';
  const r2 = r * 0.55;
  for (let t = 0; t <= 800; t++) {
    const u = (t / 800) * Math.PI * 2;
    const x = cx + r2 * Math.sin((a + 1) * u + phase * 1.3);
    const y = cy + r2 * Math.sin(b * u);
    d2 += (t === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1) + ' ';
  }
  return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.9"/>
    <path d="${d2}" fill="none" stroke="${palette.accent}" stroke-width="0.8" opacity="0.7"/>
    <circle cx="${cx}" cy="${cy}" r="4" fill="${palette.accent}"/>`;
}

function pickPaletteKey(deck, card) {
  if (deck === 'tarot') {
    return card?.arcana || 'major';
  }
  if (deck === 'i-ching') return 'iching';
  if (deck === 'runes') return 'rune';
  if (deck === 'cosmic') return card?.category || 'default';
  return 'default';
}

function labelFor(deck, card) {
  if (deck === 'tarot') return `${(card.arcana || '').toUpperCase()} · ${card.name}`;
  if (deck === 'i-ching') return `HEXAGRAM ${card.id} · ${card.name_en}`;
  if (deck === 'runes') return `${(card.aett || '').toUpperCase()} · ${card.name}`;
  if (deck === 'cosmic') return `${(card.category || '').toUpperCase()} · ${card.name}`;
  return card?.name || '';
}

function makeRng(bytes) {
  let i = 0;
  return function rng() {
    // Combine four bytes into a 32-bit fraction
    const a = bytes[i++ % bytes.length];
    const b = bytes[i++ % bytes.length];
    const c = bytes[i++ % bytes.length];
    const d = bytes[i++ % bytes.length];
    const v = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
    return v / 4294967296;
  };
}

function randomBytes(n) {
  const out = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(out);
  else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

function escape(s) { return String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])); }
