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
import {
  beaconScoreEvent,
  buildSymphonyScore,
  markerScoreEvent,
  motifScoreEvent,
  quakeScoreEvent,
  windScoreEvent,
} from '../../symphony/score.js';
import { encodeSymphonyMidi, encodeSymphonyWav } from '../../symphony/export.js';
import { validateSymphonyScore } from '../../schemas/validate.js';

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
  scoreEvents: [],
  rootEl: null,
  revealNext: true,
  replay: {
    mode: 'idle',
    positionMs: 0,
    speed: 1,
    anchorPositionMs: 0,
    anchorWallMs: 0,
    nextEventIndex: 0,
    activeEventId: null,
    engine: null,
    timer: null,
  },
  domEls: { sessionLabel: null, eventLog: null, statusDot: null, replayRange: null, replayTime: null },
};

export function mount(rootEl, ctx, route) {
  symphonyState.ctx = ctx;
  symphonyState.rootEl = rootEl;
  symphonyState.revealNext = true;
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
  haltReplay();
  symphonyState.rootEl = null;
  symphonyState.revealNext = true;
  symphonyState.domEls = { sessionLabel: null, eventLog: null, statusDot: null, replayRange: null, replayTime: null };
}

function render(rootEl) {
  clear(rootEl);
  const frameClass = `chamber-frame full-bleed${symphonyState.revealNext ? ' reveal' : ''}`;
  symphonyState.revealNext = false;
  const frame = h('div', { class: frameClass }, [
    h('div', { class: 'symphony-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Chamber · 07/08']),
        h('h1', { class: 'chamber-title-big' }, [meta.displayName]),
        h('p', { class: 'chamber-tagline' }, [meta.tagline]),
      ]),
      h('div', { class: 'symphony-status row', style: { gap: '12px' } }, [
        h('span', { class: 'status-dot', id: 'sym-status-dot' }, []),
        h('span', { class: 'mono small muted', id: 'sym-session-label' }, [
          symphonyState.running ? sessionStr(symphonyState.startedAt)
            : symphonyState.replay.mode !== 'idle' ? `replay · ${formatDuration(symphonyState.replay.positionMs)}` : 'idle',
        ]),
      ]),
    ]),
    symphonyState.dailyMotif ? buildDailyMotif(rootEl, symphonyState.dailyMotif) : null,
    h('section', { class: 'symphony-body' }, [
      ResultStage({
        className: 'symphony-stage',
        label: 'Live planetary soundscape',
        status: symphonyState.running ? 'live' : symphonyState.replay.mode === 'playing' ? 'replay' : 'idle',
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
        buildReplayPanel(rootEl),
        h('div', { class: 'sym-libretto' }, [
          h('div', { class: 'spread', style: { alignItems: 'baseline' } }, [
            h('div', { class: 'label' }, ['Timeline']),
            h('span', { class: 'small muted' }, ['the soundscape’s libretto']),
          ]),
          h('ul', { class: 'sym-log', id: 'sym-event-log' }, timelineRows()),
        ]),
      ]),
    ]),
  ]);
  rootEl.appendChild(frame);

  // Wire DOM refs
  symphonyState.domEls.sessionLabel = document.getElementById('sym-session-label');
  symphonyState.domEls.eventLog = document.getElementById('sym-event-log');
  symphonyState.domEls.statusDot = document.getElementById('sym-status-dot');
  symphonyState.domEls.replayRange = document.getElementById('sym-replay-range');
  symphonyState.domEls.replayTime = document.getElementById('sym-replay-time');
  if (symphonyState.domEls.statusDot) {
    symphonyState.domEls.statusDot.className = 'status-dot' + (symphonyState.running || symphonyState.replay.mode === 'playing' ? ' running' : '');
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

function buildReplayPanel(rootEl) {
  if (!symphonyState.scoreEvents.length || !symphonyState.startedAt) {
    return h('section', { class: 'sym-replay empty' }, [
      h('div', { class: 'label' }, ['Replay & export']),
      h('p', { class: 'small muted' }, ['Play a session to create a deterministic score.']),
    ]);
  }
  const score = currentScore();
  const mode = symphonyState.replay.mode;
  return h('section', { class: 'sym-replay', 'aria-labelledby': 'sym-replay-title' }, [
    h('div', { class: 'spread', style: { alignItems: 'baseline' } }, [
      h('div', { class: 'label', id: 'sym-replay-title' }, ['Replay & export']),
      h('span', { class: 'small muted' }, [`Exact v1 score · ${score.events.length} events`]),
    ]),
    h('div', { class: 'sym-replay-buttons' }, [
      h('button', {
        class: 'btn btn-small',
        onclick: () => mode === 'playing' ? pauseReplay(rootEl) : startReplay(rootEl),
      }, [mode === 'playing' ? 'Pause replay' : mode === 'paused' ? 'Resume replay' : 'Replay']),
      h('button', {
        class: 'btn btn-small btn-ghost',
        disabled: mode === 'idle',
        onclick: () => stopReplay(rootEl),
      }, ['Stop replay']),
      h('label', { class: 'sym-speed small' }, [
        h('span', null, ['Speed']),
        h('select', {
          onchange: (event) => setReplaySpeed(Number(event.target.value)),
        }, [0.5, 1, 1.5, 2].map((speed) => h('option', {
          value: String(speed),
          selected: speed === symphonyState.replay.speed,
        }, [`${speed}×`]))),
      ]),
    ]),
    h('label', { class: 'sym-seek' }, [
      h('span', { class: 'sr-only' }, ['Replay position']),
      h('input', {
        id: 'sym-replay-range',
        type: 'range',
        min: 0,
        max: score.duration_ms,
        step: 100,
        value: Math.min(score.duration_ms, symphonyState.replay.positionMs),
        oninput: (event) => previewReplayPosition(Number(event.target.value)),
        onchange: (event) => seekReplay(rootEl, Number(event.target.value)),
      }),
      h('span', { class: 'mono small muted', id: 'sym-replay-time' }, [
        `${formatDuration(symphonyState.replay.positionMs)} / ${formatDuration(score.duration_ms)}`,
      ]),
    ]),
    h('div', { class: 'sym-export-buttons' }, [
      h('button', { class: 'btn btn-small', onclick: downloadWav }, ['Download WAV']),
      h('button', { class: 'btn btn-small', onclick: downloadMidi }, ['Download MIDI']),
    ]),
    score.duration_ms > 5 * 60 * 1000
      ? h('p', { class: 'small muted' }, ['WAV is limited to five-minute sessions; MIDI and Archive saving remain available.'])
      : null,
  ]);
}

function toggle(rootEl) {
  if (symphonyState.running) stop();
  else {
    if (symphonyState.replay.mode !== 'idle') haltReplay();
    start();
  }
  render(rootEl);
}

function start() {
  if (symphonyState.replay.mode !== 'idle') haltReplay();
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
  symphonyState.scoreEvents = [];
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
  recordEvent(markerScoreEvent({ atMs: 0, sourceId: `session-${symphonyState.sessionId}`, label: 'session opened.' }));
  const opening = motifScoreEvent({
    atMs: 350,
    sourceId: `opening-${symphonyState.sessionId}`,
    source: 'session',
    label: 'opening phrase · D Dorian.',
    tempo: 72,
    notes: [62, 65, 69, 72, 69, 65, 64, 62],
    durations: [1, 1, 1, 2, 1, 1, 1, 2],
  });
  symphonyState.engine.playScoreEvent(opening);
  recordEvent(opening);
}

function playDailyMotif(rootEl) {
  const motif = symphonyState.dailyMotif;
  if (!motif) return;
  if (!symphonyState.running) start();
  if (!symphonyState.running || !symphonyState.engine) return;
  const event = motifScoreEvent({
    atMs: scoreOffset(),
    sourceId: motif.dailyRecordId,
    label: `Today motif · ${motif.tempo} BPM.`,
    tempo: motif.tempo,
    notes: motif.notes,
    durations: motif.durations,
  });
  symphonyState.engine.playScoreEvent(event);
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
  recordEvent(event);
  render(rootEl);
}

function stop() {
  if (symphonyState.engine) symphonyState.engine.stop();
  for (const t of symphonyState.pollTimers) clearInterval(t);
  symphonyState.pollTimers = [];
  symphonyState.running = false;
  symphonyState.sessionId++;
  symphonyState.stoppedAt = new Date().toISOString();
  recordEvent(markerScoreEvent({
    atMs: scoreOffset(symphonyState.stoppedAt),
    sourceId: `session-${symphonyState.sessionId}`,
    label: 'session closed.',
  }));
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
      appendMessage(`loaded ${features.length} quakes from the past hour.`, 'usgs', 'opening-feed');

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
          const event = quakeScoreEvent({
            atMs: scoreOffset(), sourceId: f.id, label: `M${(mag ?? 0).toFixed(1)} · ${place} (opening)`,
            magnitude: mag, depth, lat, lon,
          });
          symphonyState.engine.playScoreEvent(event);
          recordEvent(event);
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
      const event = quakeScoreEvent({
        atMs: scoreOffset(), sourceId: f.id, label: `M${(mag ?? 0).toFixed(1)} · ${place}`,
        magnitude: mag, depth, lat, lon,
      });
      symphonyState.engine.playScoreEvent(event);
      recordEvent(event);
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
      appendMessage(`quake feed unreachable: ${e.message || e}`, 'usgs', 'feed-error');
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
      const event = beaconScoreEvent({
        atMs: scoreOffset(),
        sourceId: String(data.pulse.pulseIndex),
        label: `beacon pulse #${data.pulse.pulseIndex}`,
      });
      symphonyState.engine.playScoreEvent(event);
      recordEvent(event);
    }
  } catch (e) {
    if (symphonyState.running && sessionId === symphonyState.sessionId) {
      appendMessage(`beacon unreachable: ${e.message || e}`, 'nist', 'feed-error');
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
        const data = await fetchJSON(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=wind_speed_10m&wind_speed_unit=ms`);
        const w = data?.current?.wind_speed_10m;
        if (typeof w === 'number') { winds[c.name] = w; totalSpeed += w; count++; }
      } catch { /* one unavailable city should not fail the global average */ }
    }));
    if (!symphonyState.running || sessionId !== symphonyState.sessionId) return;
    if (count > 0) {
      const avg = totalSpeed / count;
      const event = windScoreEvent({
        atMs: scoreOffset(),
        sourceId: `city-average-${Date.now()}`,
        label: `wind average ${avg.toFixed(1)} m/s across ${count} cities.`,
        windMps: avg,
      });
      symphonyState.engine.playScoreEvent(event);
      if (symphonyState.display) symphonyState.display.setCityWind(winds);
      recordEvent(event);
    }
  } catch (e) {
    if (symphonyState.running && sessionId === symphonyState.sessionId) {
      appendMessage(`weather unreachable: ${e.message || e}`, 'weather', 'feed-error');
    }
  }
}

function recordEvent(scoreEvent) {
  symphonyState.scoreEvents.push(scoreEvent);
  if (symphonyState.scoreEvents.length > 500) symphonyState.scoreEvents.shift();
  const start = Date.parse(symphonyState.startedAt || new Date().toISOString());
  symphonyState.log.push({
    time: new Date(start + scoreEvent.at_ms).toISOString(),
    text: scoreEvent.label,
    source: scoreEvent.source,
    source_id: scoreEvent.source_id,
    score_event_id: scoreEvent.id,
  });
  if (symphonyState.log.length > 500) symphonyState.log.shift();
  renderTimeline();
  if (symphonyState.domEls.sessionLabel && symphonyState.running) {
    symphonyState.domEls.sessionLabel.textContent = sessionStr(symphonyState.startedAt);
  }
}

function appendMessage(text, source = 'session', sourceId = 'message') {
  recordEvent(markerScoreEvent({
    atMs: scoreOffset(),
    sourceId: `${sourceId}-${symphonyState.scoreEvents.length + 1}`,
    label: text,
    source,
  }));
}

function scoreOffset(time = Date.now()) {
  if (!symphonyState.startedAt) return 0;
  const timestamp = typeof time === 'number' ? time : Date.parse(time);
  return Math.max(0, Math.round(timestamp - Date.parse(symphonyState.startedAt)));
}

function currentScore() {
  if (!symphonyState.startedAt) throw new Error('Play a Symphony session first.');
  const end = symphonyState.running ? new Date().toISOString() : symphonyState.stoppedAt;
  return buildSymphonyScore(symphonyState.startedAt, symphonyState.scoreEvents, end);
}

function timelineRows() {
  const events = symphonyState.replay.mode === 'idle'
    ? symphonyState.log.slice(-12).reverse()
    : symphonyState.log;
  return events.map((event) => h('li', {
    class: `sym-log-row${event.score_event_id === symphonyState.replay.activeEventId ? ' is-current' : ''}`,
    'data-score-event': event.score_event_id,
  }, [
    h('span', { class: 'mono small muted' }, [new Date(event.time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })]),
    h('span', { class: `sym-source sym-source-${event.source || 'legacy'}` }, [symphonySourceLabel(event.source)]),
    h('span', null, [event.text]),
  ]));
}

function symphonySourceLabel(source) {
  return ({
    session: 'On device',
    usgs: 'USGS',
    nist: 'NIST',
    weather: 'Open-Meteo',
    today: 'Today',
    legacy: 'Legacy',
  })[source] || source || 'Unknown';
}

function renderTimeline() {
  const list = symphonyState.domEls.eventLog;
  if (!list) return;
  clear(list);
  list.append(...timelineRows());
}

function startReplay(rootEl) {
  if (!symphonyState.scoreEvents.length) return;
  if (symphonyState.running) stop();
  const score = currentScore();
  if (symphonyState.replay.positionMs >= score.duration_ms) symphonyState.replay.positionMs = 0;
  beginReplayAudio(score);
  render(rootEl);
  tickReplay();
}

function beginReplayAudio(score) {
  releaseReplayAudio();
  try {
    symphonyState.replay.engine = new Engine();
    symphonyState.replay.engine.start();
    symphonyState.replay.engine.setVolume(symphonyState.volume);
  } catch (error) {
    symphonyState.replay.engine = null;
    symphonyState.replay.mode = 'idle';
    toast(`Replay failed: ${error.message || error}`, 'danger');
    return;
  }
  symphonyState.replay.mode = 'playing';
  symphonyState.replay.anchorPositionMs = symphonyState.replay.positionMs;
  symphonyState.replay.anchorWallMs = performance.now();
  const index = score.events.findIndex((event) => event.at_ms >= symphonyState.replay.positionMs);
  symphonyState.replay.nextEventIndex = index < 0 ? score.events.length : index;
  symphonyState.replay.timer = setInterval(tickReplay, 50);
}

function pauseReplay(rootEl) {
  synchronizeReplayClock();
  releaseReplayAudio();
  symphonyState.replay.mode = 'paused';
  render(rootEl);
  updateReplayDom();
}

function stopReplay(rootEl) {
  haltReplay();
  render(rootEl);
}

function haltReplay() {
  releaseReplayAudio();
  symphonyState.replay.mode = 'idle';
  symphonyState.replay.positionMs = 0;
  symphonyState.replay.activeEventId = null;
}

function releaseReplayAudio() {
  if (symphonyState.replay.timer) clearInterval(symphonyState.replay.timer);
  symphonyState.replay.timer = null;
  if (symphonyState.replay.engine) symphonyState.replay.engine.stop();
  symphonyState.replay.engine = null;
}

function tickReplay() {
  if (symphonyState.replay.mode !== 'playing') return;
  const score = currentScore();
  synchronizeReplayClock();
  while (symphonyState.replay.nextEventIndex < score.events.length) {
    const event = score.events[symphonyState.replay.nextEventIndex];
    if (!event || event.at_ms > symphonyState.replay.positionMs) break;
    symphonyState.replay.engine?.playScoreEvent(event);
    if (event.location && symphonyState.display) symphonyState.display.pingQuake({
      lat: event.location.lat,
      lon: event.location.lon,
      mag: event.location.magnitude,
    });
    symphonyState.replay.nextEventIndex++;
  }
  updateReplayDom(score);
  if (symphonyState.replay.positionMs >= score.duration_ms) {
    releaseReplayAudio();
    symphonyState.replay.mode = 'paused';
    symphonyState.replay.positionMs = score.duration_ms;
    if (symphonyState.rootEl) render(symphonyState.rootEl);
  }
}

function synchronizeReplayClock() {
  if (symphonyState.replay.mode !== 'playing') return;
  const elapsed = (performance.now() - symphonyState.replay.anchorWallMs) * symphonyState.replay.speed;
  symphonyState.replay.positionMs = Math.min(currentScore().duration_ms, symphonyState.replay.anchorPositionMs + elapsed);
}

function setReplaySpeed(speed) {
  if (![0.5, 1, 1.5, 2].includes(speed)) return;
  synchronizeReplayClock();
  symphonyState.replay.speed = speed;
  symphonyState.replay.anchorPositionMs = symphonyState.replay.positionMs;
  symphonyState.replay.anchorWallMs = performance.now();
}

function previewReplayPosition(positionMs) {
  const time = symphonyState.domEls.replayTime;
  if (time) time.textContent = `${formatDuration(positionMs)} / ${formatDuration(currentScore().duration_ms)}`;
}

function seekReplay(rootEl, positionMs) {
  const score = currentScore();
  const wasPlaying = symphonyState.replay.mode === 'playing';
  releaseReplayAudio();
  symphonyState.replay.positionMs = Math.max(0, Math.min(score.duration_ms, positionMs));
  if (wasPlaying) beginReplayAudio(score);
  else if (symphonyState.replay.mode !== 'idle') symphonyState.replay.mode = 'paused';
  render(rootEl);
  updateReplayDom(score);
}

function updateReplayDom(score = currentScore()) {
  const position = Math.min(score.duration_ms, symphonyState.replay.positionMs);
  if (symphonyState.domEls.replayRange) symphonyState.domEls.replayRange.value = String(Math.round(position));
  if (symphonyState.domEls.replayTime) {
    symphonyState.domEls.replayTime.textContent = `${formatDuration(position)} / ${formatDuration(score.duration_ms)}`;
  }
  if (symphonyState.domEls.sessionLabel && symphonyState.replay.mode !== 'idle') {
    symphonyState.domEls.sessionLabel.textContent = `replay · ${formatDuration(position)}`;
  }
  const active = [...score.events].reverse().find((event) => event.at_ms <= position);
  if (active?.id === symphonyState.replay.activeEventId) return;
  symphonyState.replay.activeEventId = active?.id ?? null;
  document.querySelectorAll('.sym-log-row[data-score-event]').forEach((row) => {
    const selected = row.getAttribute('data-score-event') === symphonyState.replay.activeEventId;
    row.classList.toggle('is-current', selected);
    if (selected) {
      row.setAttribute('aria-current', 'true');
      row.scrollIntoView({ block: 'nearest' });
    } else row.removeAttribute('aria-current');
  });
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
    const score = currentScore();
    if (!validateSymphonyScore(score)) throw new TypeError('The Symphony score could not be validated.');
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
        score,
        daily_motifs: symphonyState.sessionDailyMotifs,
      },
      relations: symphonyState.sessionRelations,
    });
    toast(`Saved → ${saved.path}`, 'success');
  } catch (e) {
    toast(`Save failed: ${e.message || e}`, 'danger');
  }
}

function downloadWav() {
  try {
    const score = currentScore();
    if (!validateSymphonyScore(score)) throw new TypeError('The Symphony score could not be validated.');
    downloadBytes(encodeSymphonyWav(score), 'audio/wav', 'wav');
    toast('WAV score exported.', 'success');
  } catch (error) {
    toast(`WAV export failed: ${error.message || error}`, 'danger');
  }
}

function downloadMidi() {
  try {
    const score = currentScore();
    if (!validateSymphonyScore(score)) throw new TypeError('The Symphony score could not be validated.');
    downloadBytes(encodeSymphonyMidi(score), 'audio/midi', 'mid');
    toast('MIDI score exported.', 'success');
  } catch (error) {
    toast(`MIDI export failed: ${error.message || error}`, 'danger');
  }
}

function downloadBytes(bytes, mediaType, extension) {
  const blob = new Blob([bytes], { type: mediaType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const stamp = (symphonyState.startedAt || new Date().toISOString()).replaceAll(':', '-').replaceAll('.', '-');
  anchor.href = url;
  anchor.download = `sortilune-symphony-${stamp}.${extension}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatDuration(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1_000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
