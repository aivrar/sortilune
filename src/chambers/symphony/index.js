/**
 * The Symphony chamber.
 * Live ambient soundscape from planetary activity (earthquakes, weather, NIST pulses).
 * Sound design in D Dorian; quakes trigger tones, beacon pulses trigger chimes,
 * wind modulates the pad filter.
 */

import { h, clear } from '../../lib/dom.js';
import { CHAMBER_BY_ID } from '../manifest.js';
import { fetchJSON } from '../../lib/http.js';
import { humanDate } from '../../lib/format.js';
import { toast } from '../lottery/_shared.js';
import { Engine } from './audio-engine.js';
import { PlanetDisplay, PLANET_CITIES } from './planet-display.js';
import { ActionBar, ResultStage } from '../../ui/primitives.js';
import { readDailyRouteContext, relationsFromDailyRoute } from '../../features/today/route-context.js';

const meta = CHAMBER_BY_ID['symphony'];
export const id = 'symphony';
export const displayName = meta.displayName;
export const tagline = meta.tagline;
export const icon = meta.icon;

const USGS = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson';
const NIST_LAST = 'https://beacon.nist.gov/beacon/2.0/pulse/last';

const QUAKE_POLL_MS = 60_000;
const BEACON_POLL_MS = 60_000;
const WEATHER_POLL_MS = 5 * 60_000;

// Module-level state persists across navigations so playing continues even
// when the user moves to another chamber.
const symphonyState = {
  engine: null,
  display: null,
  running: false,
  sessionId: 0,
  startedAt: null,
  stoppedAt: null,
  lastPulseIndex: null,
  volume: 0.6,
  seenQuakes: new Set(),
  log: [],
  pollTimers: [],
  dailyMotif: null,
  sessionDailyMotifs: [],
  sessionRelations: [],
  domEls: { sessionLabel: null, eventLog: null, statusDot: null },
};

export function mount(rootEl, ctx, route) {
  symphonyState.ctx = ctx;
  const motif = readDailyMotif(route);
  if (motif) symphonyState.dailyMotif = motif;
  else if (!symphonyState.running) {
    symphonyState.dailyMotif = null;
    symphonyState.sessionDailyMotifs = [];
    symphonyState.sessionRelations = [];
  }
  render(rootEl);
}

export function unmount() {
  // Keep the engine running across chamber switches per acceptance criterion;
  // only the visible display is paused.
  symphonyState.display = null;
  symphonyState.domEls = { sessionLabel: null, eventLog: null, statusDot: null };
}

function render(rootEl) {
  clear(rootEl);
  const frame = h('div', { class: 'chamber-frame full-bleed reveal' }, [
    h('div', { class: 'symphony-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 07/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
      h('div', { class: 'symphony-status row', style: { gap: '12px' } }, [
        h('span', { class: 'status-dot', id: 'sym-status-dot' }, []),
        h('span', { class: 'mono small muted', id: 'sym-session-label' }, [
          symphonyState.running ? sessionStr(symphonyState.startedAt) : 'idle',
        ]),
      ]),
    ]),
    symphonyState.dailyMotif ? buildDailyMotif(rootEl, symphonyState.dailyMotif) : null,
    h('section', { class: 'symphony-body' }, [
      ResultStage({
        className: 'symphony-stage',
        label: 'Live planetary soundscape',
        status: symphonyState.running ? 'live' : 'idle',
        children: [h('div', { class: 'planet-display', id: 'sym-planet' })],
      }),
      h('section', { class: 'symphony-controls panel' }, [
        ActionBar({
          label: 'Symphony controls',
          primary: [h('button', {
            class: 'btn btn-primary btn-big',
            onclick: () => toggle(rootEl),
          }, [symphonyState.running ? 'Stop' : 'Play'])],
          secondary: [h('button', {
            class: 'btn',
            onclick: () => saveSession(),
            disabled: !symphonyState.log.length,
          }, ['Save'])],
        }),
        h('label', { class: 'stack-1', style: { marginTop: '20px' } }, [
          h('span', { class: 'label' }, ['Volume']),
          h('input', {
            type: 'range', min: 0, max: 100,
            value: String(Math.round(symphonyState.volume * 100)),
            oninput: (e) => {
              symphonyState.volume = parseInt(e.target.value, 10) / 100;
              if (symphonyState.engine) symphonyState.engine.setVolume(symphonyState.volume);
            },
          }),
        ]),
        h('div', { class: 'sym-libretto' }, [
          h('div', { class: 'spread', style: { alignItems: 'baseline' } }, [
            h('div', { class: 'label' }, ['Timeline']),
            h('span', { class: 'small muted' }, ['the soundscape’s libretto']),
          ]),
          h('ul', { class: 'sym-log', id: 'sym-event-log' },
            symphonyState.log.slice(-12).reverse().map((ev) => h('li', { class: 'sym-log-row' }, [
              h('span', { class: 'mono small muted' }, [new Date(ev.time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })]),
              h('span', null, [ev.text]),
            ]))
          ),
        ]),
      ]),
    ]),
  ]);
  rootEl.appendChild(frame);

  // Wire DOM refs
  symphonyState.domEls.sessionLabel = document.getElementById('sym-session-label');
  symphonyState.domEls.eventLog = document.getElementById('sym-event-log');
  symphonyState.domEls.statusDot = document.getElementById('sym-status-dot');
  if (symphonyState.domEls.statusDot) {
    symphonyState.domEls.statusDot.className = 'status-dot' + (symphonyState.running ? ' running' : '');
  }

  // Wire planet display
  const planetEl = document.getElementById('sym-planet');
  symphonyState.display = new PlanetDisplay(planetEl);
  refreshDisplay();
}

function readDailyMotif(route) {
  const daily = readDailyRouteContext(route);
  if (!daily || daily.params.daily_stream !== 'symphony') return null;
  let value;
  try {
    value = JSON.parse(daily.params.daily_motif || '');
  } catch {
    throw new TypeError('Today Symphony motif is not valid JSON');
  }
  const tempo = value?.tempo;
  const notes = value?.notes;
  const durations = value?.durations;
  if (
    !Number.isSafeInteger(tempo)
    || tempo < 54
    || tempo > 84
    || !Array.isArray(notes)
    || notes.length !== 8
    || notes.some((note) => !Number.isSafeInteger(note) || note < 0 || note > 127)
    || !Array.isArray(durations)
    || durations.length !== 8
    || durations.some((duration) => !Number.isSafeInteger(duration) || duration < 1 || duration > 4)
  ) {
    throw new TypeError('Today Symphony motif is invalid');
  }
  return {
    dailyRecordId: daily.dailyRecordId,
    tempo,
    notes: [...notes],
    durations: [...durations],
    relations: relationsFromDailyRoute(route),
  };
}

function buildDailyMotif(rootEl, motif) {
  return h('section', { class: 'symphony-daily-motif panel', 'aria-labelledby': 'symphony-daily-title' }, [
    h('div', { class: 'stack-1' }, [
      h('div', { class: 'label' }, ['From Today']),
      h('h2', { id: 'symphony-daily-title' }, [`${motif.tempo} BPM · D Dorian`]),
      h('p', { class: 'small muted' }, ['An eight-note motif derived from the archived daily stream. Playing it adds that DailyRecord relation to this session.']),
    ]),
    h('div', { class: 'symphony-motif-notes', 'aria-hidden': 'true' }, motif.notes.map((note, index) => h('span', {
      style: {
        height: `${18 + (note - Math.min(...motif.notes)) * 5}px`,
        width: `${6 + motif.durations[index] * 5}px`,
      },
    }))),
    h('button', {
      class: 'btn btn-primary',
      onclick: () => playDailyMotif(rootEl),
    }, ['Play daily motif']),
  ]);
}

function toggle(rootEl) {
  if (symphonyState.running) stop();
  else start();
  render(rootEl);
}

function start() {
  try {
    symphonyState.engine = new Engine();
    symphonyState.engine.start();
    symphonyState.engine.setVolume(symphonyState.volume);
  } catch (e) {
    toast(`Audio failed: ${e.message || e}`, 'danger');
    return;
  }
  symphonyState.running = true;
  symphonyState.sessionId++;
  symphonyState.startedAt = new Date().toISOString();
  symphonyState.stoppedAt = null;
  symphonyState.lastPulseIndex = null;
  symphonyState.seenQuakes = new Set();
  symphonyState.log = [];
  symphonyState.sessionDailyMotifs = [];
  symphonyState.sessionRelations = [];

  // Polls
  symphonyState.pollTimers.push(setInterval(pollQuakes, QUAKE_POLL_MS));
  symphonyState.pollTimers.push(setInterval(pollBeacon, BEACON_POLL_MS));
  symphonyState.pollTimers.push(setInterval(pollWeather, WEATHER_POLL_MS));
  // Tick the planet for ping animations
  symphonyState.pollTimers.push(setInterval(() => refreshDisplay(), 250));
  // Initial polls
  pollQuakes();
  pollBeacon();
  pollWeather();
  appendLog({ time: Date.now(), text: 'session opened.' });
}

function playDailyMotif(rootEl) {
  const motif = symphonyState.dailyMotif;
  if (!motif) return;
  if (!symphonyState.running) start();
  if (!symphonyState.running || !symphonyState.engine) return;
  symphonyState.engine.playMotif(motif);
  if (!symphonyState.sessionDailyMotifs.some((entry) => entry.dailyRecordId === motif.dailyRecordId)) {
    symphonyState.sessionDailyMotifs.push({
      dailyRecordId: motif.dailyRecordId,
      tempo: motif.tempo,
      notes: [...motif.notes],
      durations: [...motif.durations],
    });
  }
  for (const relation of motif.relations) {
    if (!symphonyState.sessionRelations.some((entry) => entry.kind === relation.kind && entry.target_id === relation.target_id)) {
      symphonyState.sessionRelations.push(relation);
    }
  }
  appendLog({ time: Date.now(), text: `Today motif · ${motif.tempo} BPM.` });
  render(rootEl);
}

function stop() {
  if (symphonyState.engine) symphonyState.engine.stop();
  for (const t of symphonyState.pollTimers) clearInterval(t);
  symphonyState.pollTimers = [];
  symphonyState.running = false;
  symphonyState.sessionId++;
  symphonyState.stoppedAt = new Date().toISOString();
  appendLog({ time: Date.now(), text: 'session closed.' });
}

async function pollQuakes() {
  const sessionId = symphonyState.sessionId;
  try {
    const data = await fetchJSON(USGS);
    if (!symphonyState.running || sessionId !== symphonyState.sessionId) return;
    const features = Array.isArray(data?.features) ? data.features : [];
    const fresh = features.filter((f) => !symphonyState.seenQuakes.has(f.id));
    // First poll: register everything as seen, then play the 3 most significant
    // quakes from the past hour as an opening invocation — staggered ~2 s apart
    // so the session announces the planet instead of waiting in silence.
    if (symphonyState.seenQuakes.size === 0 && features.length > 0) {
      for (const f of features) symphonyState.seenQuakes.add(f.id);
      const list = features.map((f) => ({
        id: f.id,
        lat: f.geometry.coordinates[1],
        lon: f.geometry.coordinates[0],
        mag: f.properties.mag,
        depth: f.geometry.coordinates[2],
        time: new Date(f.properties.time).toISOString(),
        place: f.properties.place,
      }));
      if (symphonyState.display) symphonyState.display.setQuakes(list);
      appendLog({ time: Date.now(), text: `loaded ${features.length} quakes from the past hour.` });

      const opening = [...features]
        .filter((f) => typeof f.properties.mag === 'number')
        .sort((a, b) => (b.properties.mag || 0) - (a.properties.mag || 0))
        .slice(0, 3);
      opening.forEach((f, i) => {
        setTimeout(() => {
          if (!symphonyState.running || !symphonyState.engine || sessionId !== symphonyState.sessionId) return;
          const lat = f.geometry.coordinates[1];
          const lon = f.geometry.coordinates[0];
          const depth = f.geometry.coordinates[2];
          const mag = f.properties.mag;
          const place = f.properties.place || `(${lat.toFixed(1)}, ${lon.toFixed(1)})`;
          symphonyState.engine.playQuake({ mag, depth, lon });
          appendLog({ time: Date.now(), text: `M${(mag ?? 0).toFixed(1)} · ${place}  (opening)` });
          if (symphonyState.display) symphonyState.display.pingQuake({ lat, lon, mag });
        }, 1500 + i * 2200);
      });
      return;
    }
    for (const f of fresh) {
      symphonyState.seenQuakes.add(f.id);
      const lat = f.geometry.coordinates[1];
      const lon = f.geometry.coordinates[0];
      const depth = f.geometry.coordinates[2];
      const mag = f.properties.mag;
      const place = f.properties.place || `(${lat.toFixed(1)}, ${lon.toFixed(1)})`;
      symphonyState.engine.playQuake({ mag, depth, lon });
      const ev = { time: new Date(f.properties.time).toISOString(), text: `M${(mag ?? 0).toFixed(1)} · ${place}` };
      appendLog(ev);
      if (symphonyState.display) {
        symphonyState.display.pingQuake({ lat, lon, mag });
      }
    }
    const list = features.map((f) => ({
      id: f.id,
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
      mag: f.properties.mag,
      depth: f.geometry.coordinates[2],
      time: new Date(f.properties.time).toISOString(),
      place: f.properties.place,
    }));
    if (symphonyState.display) symphonyState.display.setQuakes(list);
  } catch (e) {
    if (symphonyState.running && sessionId === symphonyState.sessionId) {
      appendLog({ time: Date.now(), text: `quake feed unreachable: ${e.message || e}` });
    }
  }
}

async function pollBeacon() {
  if (!symphonyState.engine) return;
  const sessionId = symphonyState.sessionId;
  try {
    const data = await fetchJSON(NIST_LAST);
    if (!symphonyState.running || sessionId !== symphonyState.sessionId) return;
    if (data?.pulse?.pulseIndex != null && data.pulse.pulseIndex !== symphonyState.lastPulseIndex) {
      symphonyState.lastPulseIndex = data.pulse.pulseIndex;
      symphonyState.engine.playChime();
      appendLog({ time: Date.now(), text: `beacon pulse #${data.pulse.pulseIndex}` });
    }
  } catch (e) {
    if (symphonyState.running && sessionId === symphonyState.sessionId) {
      appendLog({ time: Date.now(), text: `beacon unreachable: ${e.message || e}` });
    }
  }
}

async function pollWeather() {
  if (!symphonyState.engine) return;
  const sessionId = symphonyState.sessionId;
  try {
    const winds = {};
    let totalSpeed = 0; let count = 0;
    await Promise.all(PLANET_CITIES.map(async (c) => {
      try {
        const data = await fetchJSON(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=wind_speed_10m`);
        const w = data?.current?.wind_speed_10m;
        if (typeof w === 'number') { winds[c.name] = w; totalSpeed += w; count++; }
      } catch { /* one unavailable city should not fail the global average */ }
    }));
    if (!symphonyState.running || sessionId !== symphonyState.sessionId) return;
    if (count > 0) {
      const avg = totalSpeed / count;
      symphonyState.engine.setWindLevel(avg);
      if (symphonyState.display) symphonyState.display.setCityWind(winds);
      appendLog({ time: Date.now(), text: `wind average ${avg.toFixed(1)} m/s across ${count} cities.` });
    }
  } catch (e) {
    if (symphonyState.running && sessionId === symphonyState.sessionId) {
      appendLog({ time: Date.now(), text: `weather unreachable: ${e.message || e}` });
    }
  }
}

function appendLog(event) {
  symphonyState.log.push(event);
  if (symphonyState.log.length > 500) symphonyState.log.shift();
  if (symphonyState.domEls.eventLog) {
    const el = symphonyState.domEls.eventLog;
    const recent = symphonyState.log.slice(-12).reverse();
    el.innerHTML = '';
    for (const ev of recent) {
      const li = document.createElement('li');
      li.className = 'sym-log-row';
      li.innerHTML = `<span class="mono small muted">${new Date(ev.time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span><span>${escape(ev.text)}</span>`;
      el.appendChild(li);
    }
  }
  if (symphonyState.domEls.sessionLabel && symphonyState.running) {
    symphonyState.domEls.sessionLabel.textContent = sessionStr(symphonyState.startedAt);
  }
}

function refreshDisplay() {
  if (symphonyState.display) symphonyState.display.render();
}

function sessionStr(startedAt) {
  if (!startedAt) return 'idle';
  const dur = Math.round((Date.now() - new Date(startedAt).getTime()) / 1000);
  const m = Math.floor(dur / 60); const s = dur % 60;
  return `playing · ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function saveSession() {
  if (!symphonyState.ctx?.archive || !symphonyState.log.length) return;
  try {
    const createdAt = symphonyState.startedAt || new Date().toISOString();
    const saved = await symphonyState.ctx.archive.save({
      chamber: 'symphony',
      type: 'symphony-session',
      createdAt,
      summary: `Symphony session of ${symphonyState.log.length} events, started ${humanDate(createdAt)}`,
      payload: {
        started_at: symphonyState.startedAt,
        stopped_at: symphonyState.stoppedAt,
        snapshot_at: new Date().toISOString(),
        events: symphonyState.log,
        daily_motifs: symphonyState.sessionDailyMotifs,
      },
      relations: symphonyState.sessionRelations,
    });
    toast(`Saved → ${saved.path}`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}

function escape(s) { return String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c])); }
