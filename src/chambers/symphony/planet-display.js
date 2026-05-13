/**
 * Planet "now" display — equirectangular world map.
 * Real Natural Earth 110m simplified land outlines (Ramer-Douglas-Peucker
 * smoothed to ~1370 points, 48 polygons, ~17 KB inline) so the rectangle
 * actually reads as Earth.
 */

import { LAND } from './_land.js';

const CITIES = [
  { name: 'Reykjavík',   lat: 64.13,  lon: -21.94 },
  { name: 'Ulaanbaatar', lat: 47.92,  lon: 106.92 },
  { name: 'Quito',       lat: -0.18,  lon: -78.47 },
  { name: 'Wellington',  lat: -41.29, lon: 174.78 },
  { name: 'Tromsø',      lat: 69.65,  lon: 18.96 },
];

export class PlanetDisplay {
  constructor(rootEl) {
    this.rootEl = rootEl;
    this.W = 800; this.H = 420;
    this.quakes = [];
    this.cityWind = {};
    this.recent = [];
    this._landPathCache = null;
    this.render();
  }

  setQuakes(list) {
    const now = Date.now();
    this.quakes = list.filter((q) => now - new Date(q.time).getTime() < 3600_000);
    this.render();
  }
  pingQuake(q) {
    this.recent.unshift({ ...q, t: Date.now() });
    if (this.recent.length > 12) this.recent.length = 12;
    this.render();
  }
  setCityWind(map) {
    this.cityWind = map || {};
    this.render();
  }

  project(lat, lon) {
    const x = ((lon + 180) / 360) * this.W;
    const y = ((90 - lat) / 180) * this.H;
    return [x, y];
  }

  /** Pre-compute the land path string once. */
  landPath() {
    if (this._landPathCache) return this._landPathCache;
    const parts = [];
    for (const ring of LAND) {
      let d = '';
      for (let i = 0; i < ring.length; i++) {
        const [lon, lat] = ring[i];
        const [x, y] = this.project(lat, lon);
        d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1) + ' ';
      }
      d += 'Z';
      parts.push(d);
    }
    this._landPathCache = parts.join(' ');
    return this._landPathCache;
  }

  render() {
    const W = this.W, H = this.H;

    const landPath = `<path d="${this.landPath()}"
      fill="var(--surface-raised)"
      stroke="var(--text-faint)"
      stroke-width="0.6"
      stroke-linejoin="round"
      opacity="0.7"/>`;

    let grid = '';
    for (let lat = -60; lat <= 60; lat += 30) {
      const [, y] = this.project(lat, 0);
      grid += `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="currentColor" stroke-width="0.4" opacity="0.16"/>`;
    }
    for (let lon = -150; lon <= 150; lon += 30) {
      const [x] = this.project(0, lon);
      grid += `<line x1="${x.toFixed(1)}" y1="0" x2="${x.toFixed(1)}" y2="${H}" stroke="currentColor" stroke-width="0.4" opacity="0.16"/>`;
    }
    const [, eqY] = this.project(0, 0);
    grid += `<line x1="0" y1="${eqY.toFixed(1)}" x2="${W}" y2="${eqY.toFixed(1)}" stroke="var(--accent)" stroke-width="0.8" opacity="0.55" stroke-dasharray="4 6"/>`;
    grid += `<text x="10" y="${(eqY - 6).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="13" fill="var(--accent)" opacity="0.85" letter-spacing="1">EQUATOR</text>`;

    let frame = `<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="currentColor" stroke-width="0.7" opacity="0.6"/>`;
    const cornerLabelStyle = 'font-family="JetBrains Mono, monospace" font-size="12" fill="currentColor" opacity="0.7" letter-spacing="0.5"';
    frame += `<text x="10" y="20" ${cornerLabelStyle}>90°N</text>`;
    frame += `<text x="10" y="${H - 10}" ${cornerLabelStyle}>90°S</text>`;
    frame += `<text x="${W - 10}" y="20" ${cornerLabelStyle} text-anchor="end">180°E</text>`;
    frame += `<text x="${W - 10}" y="${H - 10}" ${cornerLabelStyle} text-anchor="end">180°W</text>`;

    let citiesSvg = '';
    for (const c of CITIES) {
      const [x, y] = this.project(c.lat, c.lon);
      const wind = this.cityWind[c.name] || 0;
      const rings = Math.min(4, Math.ceil(wind / 3));
      for (let r = 1; r <= rings; r++) {
        citiesSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r * 7}" fill="none" stroke="var(--highlight)" stroke-width="0.7" opacity="${(0.45 - r * 0.08).toFixed(2)}"/>`;
      }
      citiesSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="var(--highlight)"/>`;
      citiesSvg += `<text x="${x.toFixed(1)}" y="${(y - 12).toFixed(1)}" font-family="JetBrains Mono, monospace" font-size="12" fill="var(--highlight)" text-anchor="middle">${c.name}</text>`;
    }

    let quakeSvg = '';
    for (const q of this.quakes) {
      const [x, y] = this.project(q.lat, q.lon);
      const r = 2 + Math.max(0, q.mag || 1) * 1.7;
      quakeSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="var(--accent)" opacity="0.8"/>`;
    }

    let pingSvg = '';
    const now = Date.now();
    for (const r of this.recent) {
      const age = (now - r.t) / 1000;
      if (age > 4) continue;
      const [x, y] = this.project(r.lat, r.lon);
      const radius = 8 + age * 16;
      const opacity = (1 - age / 4) * 0.6;
      pingSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius.toFixed(1)}" fill="none" stroke="var(--accent)" stroke-width="1.2" opacity="${opacity.toFixed(2)}"/>`;
    }

    this.rootEl.innerHTML = `<div class="planet-display-title">
        <span class="planet-display-heading">PLANETARY ACTIVITY · LIVE</span>
        <span class="planet-display-count">${this.quakes.length} quakes · past hour</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" style="color:var(--text-faint); width:100%; height:auto;" preserveAspectRatio="xMidYMid meet">
      <rect x="0" y="0" width="${W}" height="${H}" fill="var(--bg)"/>
      ${landPath}
      ${grid}
      ${frame}
      ${citiesSvg}
      ${quakeSvg}
      ${pingSvg}
    </svg>
    <ul class="planet-legend">
      <li><span class="planet-legend-dot quake"></span><span class="planet-legend-text">earthquake <span class="muted small">— sized by magnitude</span></span></li>
      <li><span class="planet-legend-dot city"></span><span class="planet-legend-text">monitored city <span class="muted small">— rings show wind speed</span></span></li>
      <li><span class="planet-legend-dot ping"></span><span class="planet-legend-text">live ping <span class="muted small">— a quake just played</span></span></li>
    </ul>`;
  }
}

export const PLANET_CITIES = CITIES;
