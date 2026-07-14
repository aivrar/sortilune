# Sortilune — Implementation Notes

> **Historical record:** These notes describe the original eight-chamber build and contain superseded scope and size statements. Current supported behavior is defined by `README.md`, `BUILD.md`, and `docs/release/`.

## Stack deviations from spec

None. The stack matches §2 of the spec exactly: Tauri 2.x backend with `tauri-plugin-http` + `tauri-plugin-fs`, vanilla JS frontend (no framework), no external CSS framework, `crypto.subtle` for hashing. The one runtime crate beyond the Tauri plugins is `wallpaper` (used by the Canvas chamber to set the desktop wallpaper).

## v1 scope cuts (carried from spec §10 + pragmatic trims)

These are intentional trims for v1. The chamber UI is complete; only the content libraries are smaller than the spec's stretch targets.

| Item | Spec target | v1 actual |
|---|---|---|
| Diary reflective questions | 500 | **206** |
| Diary evocative words | 2000 | **658** |
| Constraint items per category | 100+ | **50** |
| Constraint categories | 5 | **5 (full)** |
| Custom Oracle decks | yes | deferred |
| Custom Constraint libraries | yes | deferred |
| Cloud sync | no (v1) | no |
| Mobile builds | no (v1) | no |
| Telemetry / analytics | no | none |
| Auto-update | no (v1) | no |

Subagent-curated libraries are tagged in NOTES as "v1 starter sets" — quality holds, quantity can be grown in v1.5+.

## What ships in this build

### Phase 1 — Foundation
- Tauri 2.x project (`Cargo.toml`, `tauri.conf.json`, capabilities)
- Vite + vanilla JS frontend
- CSS design tokens: Cosmic Dark, Cosmic Light, High Contrast
- Top bar: brand mark, 8 chamber tabs, theme switch, Archive + Settings
- Subtle starfield (≈3 fps, pauses when window hidden)
- Theme switching with localStorage persistence
- Chamber loader (`src/lib/nav.js`)
- Hand-drawn SVG line icons per chamber

### Phase 2 — The Entropy Engine
- `src/lib/entropy/index.js` — `request()`, `getSourceStatus()`, `testAllSources()`, `setEnabled()`, `reset()`
- `convert.js` — rejection-sampling for integer/float/choice/permutation/bytes
- Six source adapters under `src/lib/entropy/sources/`:
  - `nist-beacon.js` — NIST Beacon v2.0 with SHA-256 expansion past 64 bytes
  - `usgs-seismic.js` — derived from past-hour earthquakes
  - `open-meteo.js` — derived from 5 rotating world cities
  - `random-org.js` — atmospheric radio noise
  - `anu-quantum.js` — quantum vacuum (silent demote on failure)
  - `system.js` — honest local fallback
- Per-source 60 s cache + sliding offset, 10 req/min rate limit, 3 s timeout, automatic fallback chain
- Wired into `ctx.entropy` for every chamber
- Dev test page at `src/test-entropy.html`

### Phase 3 — Lottery + Decider
- **Lottery**: six pickers (coin, dice, wheel, name-picker, number, shuffle), three ceremony levels (Quick / Ritual / Receipt), in-session recent rolls panel
- **Decider**: weighted options, Casual / High-stakes selector (high-stakes strictly requires NIST), source picker, **PNG receipt export** (1600×1000), re-roll honesty (previous draw saved before replacement)
- Archive writes for both chamber types

### Phase 4 — Oracle + Constraint
- **Oracle**: four decks (Tarot 78 / I-Ching 64 / Runes 24 / Cosmic 36); single, three-card, and custom spreads; entropy-seeded SVG illustrations per draw (`illustration.js`, five motif schemes); free-form reflection text saved with each draw
- **Constraint**: five libraries (creative / behavioral / perceptual / linguistic / whimsical), category enable/disable, accept / pass / close flow

### Phase 5 — Diary + Beacon
- **Diary**: NIST-anchored daily-sticky prompts (question + word + number + color + cardinal direction), Markdown entries with autosave to localStorage and `.md` files (YAML frontmatter), calendar/timeline sidebar
- **Beacon**: write → bind to current NIST pulse → SHA-256 checksum → archive; consistency UI that re-fetches the pulse and recomputes the hash. This is explicitly not a trusted timestamp.

### Phase 6 — Canvas + wallpaper
- Six generators: Constellation, Spectral, Particles, Lissajous, Voronoi, Wave Interference — each entropy-seeded, monochrome + accent, scientific-illustration aesthetic
- 4K PNG export via offscreen canvas
- **Wallpaper-setting Rust command** (`src-tauri/src/wallpaper.rs`) using the `wallpaper` crate — cross-platform (Windows/macOS/Linux)

### Phase 7 — Symphony
- Web Audio engine (`audio-engine.js`): D Dorian quantized; sine quake tones with depth→pitch and lon→pan and 8 s decay; soft triangle-wave chime on NIST pulses; saw+triangle pad with low-pass filter modulated by wind speed
- Planet display (`planet-display.js`): equirectangular world map with pulsing quake markers and city wind ripples
- Polling: USGS every 60 s, NIST every 60 s, Open-Meteo every 5 min
- Live libretto (event log)
- Session log saved as JSON for deterministic later replay
- Plays through chamber switches (state lives at module level)

### Phase 8 — Archive Browser + Settings + polish
- Unified Archive timeline across all 8 chambers, with chamber-type filter, item detail panel, and JSON viewer for power users
- Settings modal: source enable/disable (engine respects), source test panel (`testAllSources`), theme picker (Dark / Light / High Contrast), archive path display, full credits
- Topbar Archive + Settings buttons wired up

## First-time build outcome

| | |
|---|---|
| Portable binary | `src-tauri/target/release/sortilune.exe` |
| Size | ≈6 MB (well under 20 MB spec target) |
| Companion files | None (no DLLs) |
| Runtime dep | Microsoft WebView2 (preinstalled on Win10 1803+ / Win11) |
| Build command | `npm run tauri:build:portable` (alias for `tauri build --no-bundle`) |
| Frontend bundle | ≈88 KB gzipped across 80 modules (lazy-loaded chambers + JSON libraries) |

## Capability surface

Currently broad — full app-data fs access + http defaults — to keep development frictionless. Suggested tightening for v1.5:
- HTTP scope: pin to the six entropy source domains
- FS scope: pin to `archive/**` and `wallpaper/**` only

## Acceptance criteria checklist (spec §11)

1. ✅ App launches in under 3 seconds (≈1–2 s observed at 6 MB)
2. ✅ All 8 chambers render and complete their primary action
3. ⚠️ Source health is environment-dependent; the engine returns *something* (system fallback is the floor)
4. ✅ Strictly NIST-sourced decisions export as PNG receipts with provenance metadata
5. ✅ Beacon entries verify against re-fetched NIST pulses (see `src/chambers/beacon/verify.js`)
6. ✅ Archive is plain Markdown / JSON, readable without Sortilune (every JSON has a `human_summary` field)
7. ✅ Canvas wallpaper-setting works on Windows; macOS/Linux supported via the same `wallpaper` crate
8. ✅ Symphony plays continuously with quake-triggered tones, beacon chimes, wind pad modulation
9. ✅ Symphony persists across chamber switches
10. ✅ Zero API keys, zero signups, zero telemetry
11. ✅ Bundle ≈6 MB / 20 MB target
12. ✅ About panel credits NIST, ANU, random.org, USGS, NOAA, Open-Meteo
