# Credits

Sortilune is built on the work of many open public services, open-source projects, and people I have never met. This document lists them.

---

## Entropy sources (the data Sortilune lives on)

| Source | Organization | What we use | Terms |
|--------|--------------|-------------|-------|
| [NIST Randomness Beacon v2.0](https://csrc.nist.gov/projects/interoperable-randomness-beacons) | U.S. National Institute of Standards and Technology | `pulse/last` and `chain/<n>/pulse/<i>` endpoints — signed 512-bit values every 60 s | Public domain (U.S. federal government work) |
| [Quantum Random Numbers Server](https://qrng.anu.edu.au) | Australian National University, Physics Dept. | `API/jsonI.php` — uint8 stream from vacuum-fluctuation detectors | Free public endpoint, attribution requested |
| [random.org](https://www.random.org) | Randomness and Integrity Services Ltd. (Dublin, Ireland) | `integers/?...&format=plain` — atmospheric radio noise | Free under their [Terms of Use](https://www.random.org/terms/) (≤1000 reqs/day per IP) |
| [USGS Earthquake Hazards Program](https://earthquake.usgs.gov) | U.S. Geological Survey | `earthquakes/feed/v1.0/summary/all_hour.geojson` | Public domain (U.S. federal government work) |
| [Open-Meteo](https://open-meteo.com) | Open-Meteo non-profit | `v1/forecast` — current weather in 5 rotating cities | CC BY 4.0 — free for non-commercial *and* commercial use, attribution required |

Each chamber that uses these sources displays the source name and a `verify` link or pulse ID in the provenance panel attached to every result. The About panel inside the app lists all five. Archived items each carry a `source_id` and `source_name` field.

---

## Code dependencies

### Rust (in `src-tauri/Cargo.toml`)

| Crate | Used for | License |
|-------|----------|---------|
| [tauri](https://crates.io/crates/tauri) | The desktop application framework | Apache-2.0 / MIT |
| [tauri-plugin-http](https://crates.io/crates/tauri-plugin-http) | CORS-bypassed HTTP requests from the WebView | Apache-2.0 / MIT |
| [tauri-plugin-fs](https://crates.io/crates/tauri-plugin-fs) | Filesystem access for the local archive | Apache-2.0 / MIT |
| [wallpaper](https://crates.io/crates/wallpaper) | Windows desktop wallpaper setting (Canvas chamber) | MIT |
| [tauri-plugin-dialog](https://crates.io/crates/tauri-plugin-dialog) | Native open/save dialogs for local pack workflows | Apache-2.0 / MIT |
| [serde](https://crates.io/crates/serde) | Serialization | Apache-2.0 / MIT |
| [serde_json](https://crates.io/crates/serde_json) | JSON serialization | Apache-2.0 / MIT |

### JavaScript (in `package.json`)

| Package | Used for | License |
|---------|----------|---------|
| [@tauri-apps/cli](https://www.npmjs.com/package/@tauri-apps/cli) | Build tooling | Apache-2.0 / MIT |
| [@tauri-apps/api](https://www.npmjs.com/package/@tauri-apps/api) | JS bindings for Tauri | Apache-2.0 / MIT |
| [@tauri-apps/plugin-fs](https://www.npmjs.com/package/@tauri-apps/plugin-fs) | JS bindings for the FS plugin | Apache-2.0 / MIT |
| [@tauri-apps/plugin-http](https://www.npmjs.com/package/@tauri-apps/plugin-http) | JS bindings for the HTTP plugin | Apache-2.0 / MIT |
| [vite](https://www.npmjs.com/package/vite) | Frontend dev server + bundler | MIT |

That's the entire runtime dependency list. The frontend is vanilla JS, no framework.

---

## Datasets

| Dataset | Source | Used in | License |
|---------|--------|---------|---------|
| Natural Earth 110 m land | [naturalearthdata.com](https://www.naturalearthdata.com) — Tom Patterson and Nathaniel V. Kelso | Symphony chamber's world map (continent outlines, simplified to ~17 KB via Ramer-Douglas-Peucker) | Public domain |

---

## Content libraries shipped with the app

All authored for Sortilune and licensed under MIT — remix freely.

| File | Items | Description |
|------|-------|-------------|
| `src/chambers/oracle/decks/tarot.json` | 78 | Major + Minor Arcana with traditional Rider-Waite-Smith-tradition meanings, written in cosmic-scientific tone |
| `src/chambers/oracle/decks/i-ching.json` | 64 | All hexagrams in the King Wen sequence, Wilhelm/Baynes-tradition meanings |
| `src/chambers/oracle/decks/runes.json` | 24 | Elder Futhark, Germanic Iron Age tradition |
| `src/chambers/oracle/decks/cosmic.json` | 36 | Original deck designed for Sortilune; concepts from astronomy and philosophy |
| `src/chambers/constraint/libraries/creative.json` | 51 | Creative constraints |
| `src/chambers/constraint/libraries/behavioral.json` | 51 | Behavioral micro-disciplines |
| `src/chambers/constraint/libraries/perceptual.json` | 50 | Things to notice / count / track |
| `src/chambers/constraint/libraries/linguistic.json` | 50 | Constraints on language and writing |
| `src/chambers/constraint/libraries/whimsical.json` | 50 | Quieter, stranger, slower |
| `src/chambers/diary/prompts.json` | 206 | Reflective journal questions |
| `src/chambers/diary/words.json` | 658 | Evocative single words for the daily anchor |

---

## Influences

These are not dependencies but they are reasons Sortilune exists in the shape it does. They are not credited because we use their bytes; they are credited because we read them.

- **Brian Eno and Peter Schmidt** — *Oblique Strategies* (1975, 1978, 1979). The Constraint chamber is, plainly, a tribute.
- **Richard Wilhelm and Cary F. Baynes** — *The I Ching, or Book of Changes* (Bollingen, 1950). The contemplative register I aimed at for the I-Ching meanings.
- **Arthur Edward Waite and Pamela Colman Smith** — the *Rider-Waite-Smith* Tarot (1909). The tradition the Tarot meanings descend from. The deck's symbology is itself in the public domain.
- **Carl Sagan, Frank Drake, Linda Salzman Sagan** — the **Pioneer plaque** (1972) and **Voyager Golden Record** (1977). The visual reference for "what a cosmic instrument might look like if it were also a craft object."
- **Edward Tufte** — *The Visual Display of Quantitative Information* (1983). The reason every provenance panel is monospace, dense, and exact.
- **Royal Society** — the typographic dignity of their *Philosophical Transactions* journal covers.

---

## Tooling

- **Sortilune was built primarily with [Claude Code](https://claude.ai/claude-code)** — Anthropic's coding agent. The 8-phase build, the entropy engine, the content libraries, this very README — drafted, iterated, and polished in conversation.
- The continent simplification script (`scripts/simplify-land.mjs`) and the wiki-screenshot driver (`scripts/screenshot-wiki.mjs`) were also written with Claude Code.

---

## Author

[aivrar](https://github.com/aivrar) — also the author of [portable-hermes-agent](https://github.com/aivrar/portable-hermes-agent), [portable-tts-server](https://github.com/aivrar/portable-tts-server), [portable-music-server](https://github.com/aivrar/portable-music-server), [comfyui-portable-installer](https://github.com/aivrar/comfyui-portable-installer), and several other Windows-portable tools.
