# The Symphony

> *Live sound from a living planet.*

![The Symphony chamber playing](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/13-symphony.png)

The Symphony is the most-living of Sortilune's chambers. Press **Play** and it begins polling **USGS** for earthquakes, **Open-Meteo** for weather, and **NIST** for beacon pulses, turning each one into sound. The planet plays itself.

---

## The sound design

All synthesis is pure Web Audio — sine, triangle, sawtooth oscillators; biquad filters; a master compressor. No samples. No external audio files. The entire audio engine is ~200 lines in [`audio-engine.js`](https://github.com/aivrar/sortilune/blob/main/src/chambers/symphony/audio-engine.js).

Every pitch is quantized to **D Dorian** (D, E, F, G, A, B, C, D). The result is consonant and meditative — never harsh, never random-noise-y.

### The three event types

**Earthquake tones** — when a new earthquake appears in the USGS feed:
- Two sine oscillators play the same fundamental with a small detune for warmth.
- **Pitch** comes from depth: shallow quakes are higher (up to ~523 Hz / C5), deep quakes are lower (down to ~196 Hz / G3). Quantized to the scale.
- **Loudness** is magnitude-driven, capped at 0.22 even for very large quakes. The compressor catches any peak.
- **Stereo pan** is longitude — events on Japan's coast pan hard right, Chilean coast hard left.
- 0.6-second attack, 8-second exponential release.
- Throttled to one tone every 1.2 seconds so simultaneous quakes don't overlap into a smear.

**Beacon chime** — every NIST pulse (every 60 seconds):
- A bell-like cluster of four sine partials at integer ratios (1×, 2×, 3×, 4×) above the fundamental (~523 Hz, C5).
- Fast attack, exponential decay over 6 seconds.
- Modest amplitude — the chime is a heartbeat, not a foreground event.

**Wind pad** — modulated by global average wind speed:
- A continuous chord of three sine oscillators at the same fundamental (~98 Hz, G2), detuned ±7 cents, plus an octave-up partial.
- A lowpass biquad filter whose cutoff frequency (400–1100 Hz) tracks the average wind speed across the five monitored cities.
- Fades in over 6 seconds when you press Play.
- Master volume so low the pad is barely conscious — it's the air the events live in.

---

## The opening invocation

When you press Play for the first time, Sortilune plays the **top 3 most-significant earthquakes** from the past hour, staggered 2.2 seconds apart, tagged `(opening)` in the timeline. This way the chamber announces itself instead of waiting in silence for the next live event.

After the opening, the regular cadence begins — only genuinely new quakes trigger tones, the beacon chimes every minute, the wind pad slowly modulates.

---

## The planet display

The left half of the chamber is a live world map (equirectangular projection):

- **Real continent outlines** — Natural Earth 110m simplified data, ~17 KB of polygon coordinates, drawn as a single SVG path.
- **A latitude / longitude grid** with the equator highlighted in dashed amber.
- **Amber dots** for every earthquake in the past hour, sized by magnitude.
- **Cyan dots** with city names for the five monitored cities (Reykjavík, Ulaanbaatar, Quito, Wellington, Tromsø). Each city has concentric "ripple" rings whose count is scaled by local wind speed.
- **Expanding amber rings** for live pings — when a new earthquake triggers a sound, a circle expands and fades from its location.
- **Corner labels** (90°N / 90°S / 180°E / 180°W) so the projection is unambiguous.
- A **legend** below the map explains the three dot types.

---

## The timeline (libretto)

The right half has the play/stop button, the volume slider, and a **scrolling event log** ("Timeline · the soundscape's libretto") showing what just happened:

```
03:24:43 PM   M2.0 · 22 km ESE of Naalehu, Hawaii (opening)
03:24:41 PM   M3.5 · 32 km WNW of Ivanof Bay, Alaska (opening)
03:24:38 PM   M5.3 · 65 km N of Namuac, Philippines (opening)
03:24:38 PM   wind average 10.5 m/s across 5 cities.
03:24:37 PM   beacon pulse #1786352
03:24:37 PM   loaded 4 quakes from the past hour.
03:24:37 PM   session opened.
```

The most recent 12 events are shown. The full log is kept in memory for the session and can be saved.

---

## How to use it

1. Click **Play**.
2. For a few seconds, nothing happens — the audio context starts and the pad swells in.
3. The opening invocation begins (the 3 biggest past-hour quakes).
4. Listen. Watch the planet for live pings. Read the libretto.
5. Adjust **Volume** as needed.
6. When you want to stop, click **Stop**.
7. Optional: **Save session log** writes the full event log as JSON to your archive.

The chamber **keeps playing across chamber switches**. You can navigate to Oracle or Decider while Symphony is going; come back later and it's still playing. (This is per spec — switching chambers should not interrupt the soundscape.)

---

## Polling cadence

| What | Interval | Why |
|------|----------|-----|
| USGS earthquakes feed | 60 s | New events trigger tones |
| NIST pulse | 60 s | One chime per pulse |
| Open-Meteo weather (5 cities, parallel) | 5 min | Wind modulates the pad's filter slowly; faster would be wasted |

The polling continues only while Symphony is playing. Stop the chamber and all timers clear.

---

## Archive format

`archive/symphony/<timestamp>__session_<id>.json`:

```json
{
  "human_summary": "Symphony session of 27 events, started May 13, 2026, 3:24:37 PM",
  "type": "symphony-session",
  "started_at": "2026-05-13T22:24:37.123Z",
  "stopped_at": "2026-05-13T22:34:51.456Z",
  "events": [
    { "time": 1715638477123, "text": "session opened." },
    { "time": 1715638478000, "text": "loaded 4 quakes from the past hour." },
    { "time": 1715638479000, "text": "beacon pulse #1786352" },
    { "time": 1715638479200, "text": "M5.3 · 65 km N of Namuac, Philippines (opening)" },
    /* ... */
  ]
}
```

The audio itself is **not** recorded. Current logs are readable session histories, but they omit synthesis details and the engine still contains unseeded variation, so they cannot reproduce the exact audio. Versioned deterministic replay and WAV/MIDI export are roadmap work, not current behavior.

---

## Tips

- **Play it in the background** for an hour and the planet's pace becomes audible. Quiet hours have just the pad and the minute-pulse chime. Active hours (a busy seismic stretch, a Pacific Rim event) get denser.
- **The wind pad change is gradual** — don't expect it to morph dramatically minute-to-minute. Listen for it over 10–20 minute windows.
- **Save a session log** if you listened during something memorable (an earthquake you felt locally, an unusually quiet hour).
- **The synthesis is light on CPU.** Symphony running uses ~2–4% CPU on a modern laptop. Safe to leave playing.
- **Volume control matters more than you'd expect.** The default 45% master is calibrated for "in the room with you, not commanding attention." Boost it if you want it foreground; cut it for ambient background.

---

## Related

- [The Entropy Engine](The-Entropy-Engine) — the same USGS / Open-Meteo / NIST source adapters
- [The Beacon](The-Beacon) — the NIST pulse mechanism, used here for chimes, used there for cryptographic seals
- [The Canvas](The-Canvas) — also a continuous-creative chamber, but spatial instead of temporal
