# Sortilune — Original Build Specification

> **Security correction (July 2026):** This is a historical design document. The timestamp construction originally proposed for The Beacon does not prove when text existed because the pulse is public before the entry hash is created and the hash is not externally committed. The shipped chamber is now described only as a reproducible public-pulse checksum. Current behavior and security claims are defined by the README and wiki, not the superseded claims in section 4.7 below.

A desktop application that lets the user consult, decide, journal, and create with **physical randomness**: numbers drawn from atmospheric noise, quantum vacuum fluctuations, atomic clocks, public-beacon timestamps, planetary weather, and seismic activity. Every result the app produces is traceable to a real-world source. The randomness isn't an implementation detail — it's the entire point.

The name *Sortilune* (sortilege + lune) means "moon-cast lots" — divination by lots, but the lots are cast by the universe.

This document is the complete spec. Build it in phases, top to bottom. Each phase ends with a runnable app. Do not skip phases.

---

## 1. Project Goals

- One installable desktop app with eight distinct **chambers** (modes/rooms), each using physical randomness for a different purpose.
- Zero signup, zero API keys baked into the build, zero account creation by the user.
- Cross-platform: Windows, macOS, Linux from one codebase.
- Single executable per platform.
- Small binary (target under 20 MB) using Tauri.
- The provenance of every random value is shown to the user as first-class content, not a footnote.
- Everything the user does (draws, decisions, journal entries, generative artworks) is archived locally forever in plain readable files.
- No telemetry, no cloud, no analytics. The app phones home zero times after install.
- App is opened on demand. **No background processes, no notifications, no daily-prompt nags.**

---

## 2. Tech Stack (Required)

- **Tauri 2.x** as the desktop wrapper.
- **Rust** for the Tauri backend (mostly default scaffold + `tauri-plugin-http` for CORS-bypassed network requests + `tauri-plugin-fs` for local archive persistence).
- **Vanilla JavaScript + HTML + CSS** for the frontend. No framework. Reasoning: the app is mostly fetch → render → archive. A framework adds weight without earning it.
- **No external CSS framework.** Hand-written CSS using a custom design system (defined in section 7). The cosmic/scientific tone needs precise control; a utility framework would fight it.
- **`crypto.subtle` (Web Crypto API)** for hashing and signing (used by the Beacon chamber for tamper-evident timestamps). Browser-built-in, no dependency.
- **No other runtime dependencies.** Vendor any tiny helpers as single JS files in `src/vendor/`.

If a deviation from this stack is necessary, document it in `NOTES.md` with reasoning.

---

## 3. Architecture

```
┌──────────────────────────────────────────────────────────┐
│                  Sortilune Application                    │
│                                                            │
│  ┌────────────────────────────────────────────────────┐  │
│  │              Chamber Layer (8 chambers)             │  │
│  │  Oracle  Decider  Diary  Constraint                 │  │
│  │  Canvas  Symphony  Beacon  Lottery                  │  │
│  └────────────────────────────────────────────────────┘  │
│                          │                                 │
│  ┌────────────────────────────────────────────────────┐  │
│  │            Shared App State + Layout Shell          │  │
│  │  Navigation, archive viewer, settings, themes       │  │
│  └────────────────────────────────────────────────────┘  │
│                          │                                 │
│  ┌────────────────────────────────────────────────────┐  │
│  │           The Entropy Engine (core)                 │  │
│  │  Multi-source pool. Always attaches provenance.     │  │
│  │  Sources: random.org, ANU Quantum, NIST Beacon,     │  │
│  │  USGS quakes, NOAA weather, system fallback.        │  │
│  └────────────────────────────────────────────────────┘  │
│                          │                                 │
│  ┌────────────────────────────────────────────────────┐  │
│  │     Local Archive (filesystem, JSON + assets)       │  │
│  │  Every result the user keeps lives here forever.    │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

### 3.1 The Entropy Engine

This is the heart of the app. Single module at `src/lib/entropy.js`. Public API:

```js
// Request entropy of a given kind with a given source preference.
// Returns { value, provenance } where provenance fully describes origin.
await entropy.request({
  kind: 'integer',          // 'integer' | 'float' | 'bytes' | 'choice' | 'permutation'
  range: [min, max],         // for integer
  count: 1,                  // how many values
  source: 'preferred',       // 'preferred' | 'atmospheric' | 'quantum' | 'beacon' | 'seismic' | 'atmospheric-weather' | 'any'
  choices: [...],            // for kind='choice'
});

// Returned shape:
{
  value: 42,                 // or array, or chosen item
  provenance: {
    source_id: 'nist-beacon',
    source_name: 'NIST Randomness Beacon',
    description: 'NIST pulse #4827193 generated 2026-05-12T18:30:00Z, ...',
    fetched_at: '2026-05-12T18:30:01.456Z',
    raw: '<hex of original entropy>',
    signature: null | '<hex>', // when source provides one (Beacon does)
    extra: { /* source-specific: pulse_uri, quake_id, station_uuid, etc. */ }
  }
}
```

#### 3.1.1 Sources (in priority order for `source: 'preferred'`)

1. **NIST Randomness Beacon** — `https://beacon.nist.gov/beacon/2.0/pulse/last` (and `/by/time/<unix-ms>` for historical). Returns a signed 512-bit value every 60 seconds. No key. Best provenance of any source (cryptographically signed by NIST). Use as the default for chambers needing strong provenance (Beacon chamber, Decider's "high-stakes" mode).

2. **ANU Quantum Random Numbers** — `https://qrng.anu.edu.au/API/jsonI.php?length=<n>&type=uint8`. Often free without a key but the public endpoint has changed historically. **Implementation:** wrap in a try/catch that on any failure (404, 429, network) silently demotes to the next source. Do not require this to be working.

3. **random.org (atmospheric)** — `https://www.random.org/integers/?num=<n>&min=<lo>&max=<hi>&col=1&base=10&format=plain&rnd=new`. The plaintext free endpoint, no key, rate-limited per IP (~1000 reqs/day, more than enough). Atmospheric radio noise.

4. **USGS earthquakes (seismic)** — `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson`. Fetch recent quakes, derive entropy by hashing concatenated `(time, magnitude, longitude, latitude, depth)` of the N most recent quakes with SHA-256, then read bytes from the digest. Always available. Provenance line reads: "Derived from N earthquakes worldwide in the past hour, including a M5.2 at 38.1°N, 142.3°E."

5. **NOAA / Open-Meteo weather** — `https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lon>&current=temperature_2m,wind_speed_10m,pressure_msl,relative_humidity_2m` for several rotating world cities. Concatenate values, hash, read bytes. No key required. Open-Meteo is preferred over NOAA's api.weather.gov because Open-Meteo is global; NOAA's is US-only. Provenance: "Derived from current weather in Reykjavík, Ulaanbaatar, Quito, and Wellington."

6. **System fallback** — `crypto.getRandomValues()`. Only used if every above source fails. Provenance is honestly labeled: "Local system randomness (no external source reachable)." Never silently used as primary.

The engine tries source 1, falls back through 2-6 on error or timeout (timeout = 3s per source). The user can also pin a specific source per request — chambers will sometimes explicitly want quantum or seismic.

#### 3.1.2 Source Adapter Interface

Each source is a file in `src/lib/entropy/sources/<id>.js`:

```js
export const id = 'nist-beacon';
export const displayName = 'NIST Randomness Beacon';
export const flavor = 'beacon';   // 'beacon' | 'quantum' | 'atmospheric' | 'seismic' | 'weather' | 'system'
export async function fetchRaw(byteCount) {
  // Returns { bytes: Uint8Array, extra: {...} } or throws.
}
export function describe(extra) {
  // Returns human-readable provenance string referencing the extra metadata.
}
```

The engine converts `bytes` into the requested kind (integer in range, float, choice, permutation) using rejection sampling to avoid modulo bias.

#### 3.1.3 Caching and Politeness

- Cache `fetchRaw` results for 60 seconds per source. Two chambers asking for entropy within the same minute may legitimately share the same beacon pulse (this is *fine* — the provenance is honest about it).
- Always send `User-Agent: Sortilune/1.0` on every outbound request.
- Hard limit: never more than 10 requests per minute per source. Queue if necessary.

### 3.2 The Local Archive

Everything the user explicitly saves (Oracle draws, Decider results, Diary entries, Canvas artworks, Beacon-signed entries, Lottery results) is written to a single archive directory:

- Windows: `%APPDATA%/Sortilune/archive/`
- macOS: `~/Library/Application Support/Sortilune/archive/`
- Linux: `~/.local/share/Sortilune/archive/`

Structure:

```
archive/
├── oracle/
│   └── 2026-05-12T18-30-00Z__draw_<id>.json
├── decider/
│   └── 2026-05-12T18-32-15Z__decision_<id>.json
├── diary/
│   └── 2026-05-12.md              (one file per day, appends if same day)
├── constraint/
│   └── 2026-05-12T18-35-00Z__constraint_<id>.json
├── canvas/
│   ├── 2026-05-12T18-40-00Z__work_<id>.json
│   └── 2026-05-12T18-40-00Z__work_<id>.svg
├── symphony/
│   └── 2026-05-12T18-45-00Z__session_<id>.json
├── beacon/
│   └── 2026-05-12T18-50-00Z__entry_<id>.json   (cryptographically signed)
└── lottery/
    └── 2026-05-12T18-55-00Z__flip_<id>.json
```

Every archive file is human-readable. Diary entries are plain Markdown. Other items are JSON with a `human_summary` field at the top. **A user with Sortilune uninstalled should still be able to make sense of their archive by opening files in a text editor.** This is a hard requirement; the archive is a feature, not an implementation detail.

A global "Archive" view (accessible from the navigation) lets the user browse all archived items across all chambers in one timeline.

---

## 4. The Eight Chambers

Each chamber is a JS module in `src/chambers/<name>/`. Shared chamber interface:

```js
export const id = 'oracle';
export const displayName = 'The Oracle';
export const tagline = 'Daily draw from the universe.';
export const icon = '<svg>...</svg>';        // monochrome line icon
export function mount(rootEl, ctx) { /* render into rootEl */ }
export function unmount() { /* cleanup */ }
```

`ctx` is the shared app context: `{ entropy, archive, state, settings, navigate }`.

### 4.1 The Oracle

**Purpose:** Single daily card-style draw. The user picks a deck (Tarot, I-Ching, Runes, custom), the chamber draws using physical randomness, and presents a beautiful card-style result with full provenance.

**Decks (ship with the app, as JSON files in `src/chambers/oracle/decks/`):**
- **Tarot** — 78 cards (Major + Minor Arcana). Card data: name, brief traditional meaning, keywords, suit. **Do not include card artwork** — instead, generate a unique cosmic-style SVG illustration for each draw using the entropy value as the seed (this keeps the build small and gives every draw a unique visual). Suit/major-arcana category determines the color palette and structural motif of the generated illustration.
- **I-Ching** — 64 hexagrams. Card data: hexagram number, name (Chinese + English), the hexagram glyph itself (the six broken/unbroken lines), traditional interpretation.
- **Runes** — Elder Futhark, 24 runes. Card data: name, glyph (Unicode rune), meaning.
- **Cosmic Cards** — an original deck of 36 cards designed for this app. Each card represents a concept (Stillness, Convergence, Threshold, Eclipse, etc.) with a short evocative description. Designed by the implementing agent to fit the cosmic/scientific aesthetic.

**UI flow:**
1. User picks a deck (or last-used is preselected).
2. Big central button: "Draw."
3. During the ~2s draw animation, show a small live diagram of where the entropy is coming from (e.g., "Querying NIST Beacon pulse #..." or "Reading entropy from atmospheric noise..."). This is the ritual.
4. Result reveals: card visual on left, name + meaning on center, full provenance panel on right (source, exact value drawn, raw bytes, timestamp, link to verify if applicable).
5. Below the card: a free-form text area "Reflect on this draw" — anything typed here is saved with the draw.
6. Buttons: "Save to Archive" | "Draw Again" | "Share Image".

**Draw modes:**
- **Single card** (default)
- **Three card spread** — past / present / future (or whatever the user titles them; defaults shown but editable)
- **Custom spread** — user defines N positions with labels

**Provenance display:** every draw shows exactly which source the entropy came from and the raw value. Hover/click expands to full details.

### 4.2 The Decider

**Purpose:** Make a decision by physical randomness. Used for "should I do X or Y", "which restaurant", "which day to travel", "which option to pursue."

**UI flow:**
1. Input: question text + 2–N options (free text list, drag to reorder).
2. Weight option: equal (default), or weighted (user assigns weights summing to ~100%).
3. Source picker: "Let the app choose" (default — uses preferred entropy chain) OR explicit pick (Quantum / Atmospheric / Seismic / Beacon).
4. Stakes selector: "Casual" (any source OK) vs "High stakes" (forces NIST Beacon — gives signed proof you can show others).
5. Big button: "Decide."
6. Animation reveals the choice with a sweep across options that decelerates and lands.
7. Result: chosen option in large type. Below: a **Decision Certificate** panel with:
   - The question and full option list
   - The chosen option
   - Provenance: source, timestamp, raw value, signature if available
   - A unique decision ID (hash of all inputs + provenance, deterministic)
   - "Save to Archive" and "Export as image" buttons (image is a beautiful card-format PNG suitable for sharing)

**Re-roll:** explicitly available. If the user re-rolls, the previous result is *also* saved (with a note "user re-rolled"). Honesty about randomness is sacred to this app — never hide a roll the user made.

### 4.3 The Diary

**Purpose:** Daily journal where each entry is anchored to a randomness pulse from the universe. The randomness gives the user a prompt, a number, a color, a direction — something to write *against*.

**UI flow:**
1. User opens chamber. If today's prompt hasn't been drawn yet, big button "Draw today's prompt."
2. Drawing pulls a NIST beacon pulse + uses the value to select from prompt libraries:
   - A **question** from a library of ~500 reflective questions (varied: philosophical, mundane, sensory, future-looking)
   - A **color** (RGB derived from beacon bytes) shown as the entry's accent
   - A **number** (1–100, derived) presented without interpretation
   - A **cardinal direction** (N/S/E/W/NE/NW/SE/SW)
   - A **word** from a curated list (~2000 evocative words: "threshold", "fern", "static", "lacuna"...)
3. The prompt set is shown at the top of the entry, with provenance.
4. The user writes free-form Markdown below.
5. Entry is autosaved (debounced 2s) to `archive/diary/<date>.md` with the prompt as a YAML frontmatter block.
6. Past entries: a calendar / timeline view of all dates with entries, click to view/edit.

**Important constraints:**
- Today's prompt is sticky for the calendar day at the user's local time. Re-opening the chamber later the same day shows the same prompt; the user isn't tempted to re-roll for something they like better. (Honest randomness.)
- Past days can be opened and *new* entries can be added with their own fresh prompts, but they are stamped "added on 2026-05-15" so the timeline stays honest.

### 4.4 The Constraint

**Purpose:** Daily creative or behavioral constraint generated by randomness. Inspired by Brian Eno's Oblique Strategies, but the constraints are drawn from physical entropy and span multiple categories.

**Categories** (user can enable/disable each):
- **Creative** — "Today, work in only two colors." "Today, write only in fragments."
- **Behavioral** — "Today, take a different route to a familiar place." "Today, give one compliment to a stranger."
- **Perceptual** — "Today, notice every reflection." "Today, count how many things are blue."
- **Linguistic** — "Today, don't use the word 'I' in any message you send." "Today, name something you see."
- **Whimsical** — "Today, walk slower than feels natural." "Today, sit in a chair you don't usually sit in."

**Libraries** (ship as JSON in `src/chambers/constraint/libraries/`): 100+ constraints per category, curated by the implementing agent for tone (cosmic/scientific seriousness with a hint of dry humor; never twee, never bossy).

**UI flow:**
1. Big button: "Draw a constraint."
2. Optional: pick category, otherwise random across enabled categories.
3. Reveal: the constraint in large type, plus provenance.
4. Action buttons: "Accept and archive" | "Pass (draw another)" | "Just close."
5. If accepted, it's saved with the date. Past constraints are browsable.

Unlike Diary, Constraint is *not* daily-sticky — the user can request constraints as often as they want. Each one is archived.

### 4.5 The Canvas

**Purpose:** Generative artwork from physical entropy. Each artwork is a unique cosmic/scientific visualization seeded by a real-world entropy draw.

**Visualization types** (user picks, or random):
- **Constellation** — pseudo-star-field; positions, brightnesses, and clusters derived from entropy bytes. Lines connect "constellations" in patterns suggestive of a star atlas.
- **Spectral diagram** — horizontal spectrum-line plot reminiscent of stellar spectra, with peaks and absorption lines placed by entropy.
- **Particle traces** — bubble-chamber-style curved tracks of fictional particles. Curve directions, momenta, decay branches all from entropy.
- **Lissajous family** — phase-locked curves with parameters from entropy.
- **Voronoi cells** — cosmic-web-like cell tessellations, seed points from entropy.
- **Wave interference** — interference pattern from N point sources at entropy-determined positions.

**UI flow:**
1. Pick visualization type (or "random").
2. Pick entropy source (default: quantum if available, else preferred chain).
3. "Generate."
4. The artwork renders as scalable SVG over ~1–2s with a subtle building animation (it draws itself in).
5. Result panel:
   - The artwork (large)
   - Title (auto-generated from provenance — e.g., "Quantum Constellation, May 12 2026, seeded by ANU pulse 4f2a...")
   - Full provenance
   - "Save to archive" (writes both `.svg` and `.json` metadata)
   - "Export PNG at high resolution"
   - "Set as desktop wallpaper" (Tauri command that writes the PNG and sets it as wallpaper — platform-specific, document in BUILD.md)
   - "Regenerate" (new entropy, same visualization type)

**Aesthetic requirement:** all visualizations must feel like they could be plates in a 1960s astronomy textbook or pages from a CERN report. Restrained palettes (monochrome with one accent color, derived from entropy itself), thin strokes, scientific labels in a clean sans-serif. **Never neon, never cartoony.**

### 4.6 The Symphony

**Purpose:** Real-time ambient soundscape generated from current planetary activity — earthquakes, weather, beacon pulses — interpreted as musical events.

**UI flow:**
1. Center: a circular "now" display showing the planet's current state — a stylized map with active earthquakes pulsing as points, wind/pressure shown as concentric ripples around chosen cities.
2. Below: play/stop button, volume, and a "session timer" (the soundscape plays as long as the user keeps it playing).
3. Sound design:
   - Each earthquake in the most recent USGS feed triggers a tone — pitch inversely proportional to depth, loudness proportional to magnitude, stereo position by longitude. Tones decay over 8 seconds.
   - Wind speeds in rotating monitored cities modulate a low pad's filter cutoff.
   - Each NIST beacon pulse (every 60s) triggers a soft chime.
   - All synthesis using Web Audio API (no samples, no external assets — keeps the binary small).
4. Tone palette is sparse and consonant — a single scale (D Dorian by default, user-changeable). The Symphony is meditative, not chaotic.
5. As events trigger, a scrolling text log on the side shows what just happened ("M4.7 quake, Solomon Islands, 18:32 UTC" — note plays). The log is the soundscape's libretto.
6. "Save session": writes a JSON log of all events that triggered during the session, plus duration. The audio itself is not recorded (would bloat the archive); the user can re-listen to a session by replaying the log against the same synthesis engine, which is deterministic given the logged events.

### 4.7 The Beacon

**Purpose:** Cryptographically tamper-evident journal. Each entry is anchored to a NIST beacon pulse, which provides a signed public commitment that the entry could not have been written before that moment in time.

**Why this is useful:** the user can write a private prediction, a vow, a decision, and later prove to themselves (or someone else) that they wrote it *before* a specific public, unforgeable timestamp. The NIST beacon publishes signed pulses every 60 seconds and archives them forever; the signature on the user's entry references a specific past pulse, so anyone can verify that the entry's hash was computed against that pulse.

**UI flow:**
1. Write entry (Markdown).
2. Optionally attach files (images, PDFs) — they get hashed and the hashes go into the entry.
3. Click "Seal."
4. App fetches the *current* NIST beacon pulse (the most recent one, ≤60s old).
5. App computes: `entry_hash = SHA-256(entry_text || file_hashes || pulse.outputValue)`.
6. App writes a `.json` file to `archive/beacon/` containing the entry text, the pulse data (full pulse JSON, including NIST's signature), the computed entry hash, and a `verify_instructions` field with shell commands to verify everything from scratch using `openssl` and `curl`.
7. Result panel shows the seal with a small "Verified seal" badge: a stylized representation of the pulse number, time, and a fingerprint of the entry hash.

**Verification UI:** a "Verify an entry" button that lets the user re-verify any past entry. The app re-fetches the referenced pulse from NIST's archive, recomputes the hash, and confirms (or flags a mismatch).

**Important:** the app does not encrypt the entry. The user can encrypt before pasting if they want privacy. The seal proves *timing*, not *secrecy*.

### 4.8 The Lottery

**Purpose:** Casual, ceremonious random pickers for everyday use. The "I just need to flip a coin" chamber, but every flip is a tiny ritual with full provenance.

**Pickers (each is a sub-tool inside the chamber):**
- **Coin flip** — animated coin tumbles, lands. Provenance shows.
- **Dice** — pick N dice with M sides each (defaults: 2d6). Roll animation, total + individual values.
- **Wheel** — user enters items, wheel spins, lands on one.
- **Pick a name** — paste a list, get a winner (or multiple). Useful for raffles.
- **Random number** — give range, get value.
- **Shuffle list** — paste a list, get it in randomized order.

**UI flow:**
- Compact sub-navigation across the top of the chamber for the picker types.
- Each picker has a "ceremony level" slider:
  - **Quick** — 100ms animation, fastest source available.
  - **Ritual** — 2–3s animation showing source, full provenance reveal, save-prompt.
  - **Receipt** — generates a shareable PNG certificate of the result (especially useful for the wheel and name-picker).
- Recent rolls visible in a side panel within the chamber. Marked "saved" if the user explicitly archived them; otherwise they vanish on app close.

---

## 5. Cross-Cutting Features

### 5.1 The Archive Browser

A dedicated view (not a chamber, accessed from a top-bar "Archive" button) showing all archived items across all chambers in one unified timeline. Filters: by chamber, by date range, by entropy source used, by tags (user-added). Click any item to view its detail page.

The detail page for any archived item shows everything: the original result, the full provenance, the user's notes, and the raw archive JSON (collapsible "show source" panel for power users).

A "Reveal in folder" button opens the OS file manager pointed at the archive directory.

### 5.2 Settings

A modal accessible from a gear icon, containing:
- **Sources** — enable/disable each entropy source. Show last-success timestamp and last error per source. A "Test sources" button that fetches once from each and reports status.
- **Default source preference** — which source to use when a chamber doesn't pin one.
- **Theme** — Cosmic Dark (default), Cosmic Light, High Contrast.
- **Archive location** — show current path, "open in file manager" button. No "change location" in v1; archives live in OS-standard data directories.
- **About** — version, link to source code, full credits to every entropy source organization, license info.

### 5.3 Source attribution and credits

Every chamber, every result, every archived file includes the originating source. The "About" panel also lists all organizations whose data powers Sortilune (NIST, ANU, random.org, USGS, NOAA, Open-Meteo). This is non-negotiable: the app's premise depends on those public services existing, and the user must always know it.

---

## 6. Visual Design Language

### 6.1 Tone

**Cosmic / scientific.** Think: NASA technical documents, mid-century scientific illustration, dark observatory rooms, restrained typography of academic journals, with a quiet sense of awe. The app should feel like a research instrument that happens to be beautiful — not a mystical toy.

Influences (for the implementing agent to study before designing): the Sagan-era Pioneer plaque, Edward Tufte's information design, the Voyager Golden Record's visual style, vintage Patek Philippe ads, the typography of Scientific American c. 1975, the Royal Society's journal covers.

### 6.2 Palette

- **Cosmic Dark (default):**
  - Background: `#0a0e14` (very dark blue-black, like a clear night sky)
  - Surface: `#141923`
  - Border: `#1f2630`
  - Text primary: `#e8ecf1`
  - Text secondary: `#8b94a3`
  - Accent: `#d4a574` (warm amber, like a sodium-vapor observatory lamp)
  - Highlight: `#7fb3d5` (cool starlight blue)
  - Danger / mismatch: `#c97171`

- **Cosmic Light:** inverse with reduced contrast — paper-white background, near-black ink, warm amber and cool blue accents preserved.

- **High Contrast:** pure black/white, accent in safety-orange.

Colors are defined as CSS custom properties on `:root`. All chamber CSS uses the variables, never hardcoded hex values.

### 6.3 Typography

- **Headings & display:** a clean geometric sans-serif. Use `Inter` if reliably available via Tauri's system font stack; else system stack `-apple-system, "Segoe UI", system-ui, sans-serif`. No web font downloads — keep the binary small.
- **Body:** same family, lighter weight.
- **Numeric / monospace (provenance, hashes, timestamps):** system monospace stack `"SF Mono", "JetBrains Mono", "Cascadia Code", "Consolas", monospace`.
- **Decorative accent for chamber titles** (only): an italic small-caps treatment of the same sans-serif. No script fonts. No display fonts. The restraint is the point.

### 6.4 Layout

- **Top bar:** app name "Sortilune" at left in small-caps, chamber navigation in the center (icon + label for each chamber), archive + settings buttons at right.
- **Chamber area:** full-bleed below the top bar. Each chamber controls its own layout but follows a shared content rhythm — generous whitespace, max content width ~960px centered for reading-heavy chambers, full-bleed for visual chambers (Canvas, Symphony).
- **Provenance panels:** always presented as a bordered, monospace-tinged inset block — visually distinguished from user content so the user always knows what came from them vs. from the universe.

### 6.5 Animation

- Slow, deliberate. Nothing snappy, nothing bouncy. Animations communicate respect for the moment.
- Easing: `cubic-bezier(0.4, 0.0, 0.2, 1)` (Material's standard ease) as default; use `cubic-bezier(0.65, 0, 0.35, 1)` (slow-in slow-out) for major reveals.
- Reveal animations for results: 800–1500ms, never less.
- Background subtle effects: a very faint slow parallax of points (stars) on the dark background, almost imperceptible. Performance budget for this effect: <1% CPU at idle. If it can't be made that cheap, leave it out.

### 6.6 Icons

All icons hand-drawn as inline SVG, single stroke weight (1.5px), no fills except where absolutely needed. Use the established cosmic-instrumentation vocabulary: dials, crosshairs, orbital lines, brackets, tick marks. Avoid generic Material/Feather icon shapes.

---

## 7. File Structure

```
sortilune/
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── src/
│   │   ├── main.rs               # default scaffold + HTTP/FS plugins + wallpaper command
│   │   └── wallpaper.rs          # platform-specific wallpaper setter
│   └── icons/
├── src/
│   ├── index.html
│   ├── main.js                   # entry point, mounts shell + first chamber
│   ├── styles/
│   │   ├── tokens.css            # CSS custom properties for all themes
│   │   ├── base.css              # reset, typography, layout primitives
│   │   ├── components.css        # buttons, inputs, panels, provenance blocks
│   │   ├── shell.css             # top nav, chamber container, archive view
│   │   └── chambers/
│   │       ├── oracle.css
│   │       ├── decider.css
│   │       ├── diary.css
│   │       ├── constraint.css
│   │       ├── canvas.css
│   │       ├── symphony.css
│   │       ├── beacon.css
│   │       └── lottery.css
│   ├── lib/
│   │   ├── http.js               # Tauri HTTP wrapper
│   │   ├── fs.js                 # archive read/write helpers
│   │   ├── state.js              # app state (settings, theme, last-used chamber)
│   │   ├── nav.js                # chamber switching
│   │   ├── hash.js               # SHA-256 helpers using crypto.subtle
│   │   ├── format.js             # date, time, provenance formatting
│   │   └── entropy/
│   │       ├── index.js          # main entropy engine
│   │       ├── convert.js        # bytes → integer / float / choice (rejection sampling)
│   │       └── sources/
│   │           ├── nist-beacon.js
│   │           ├── anu-quantum.js
│   │           ├── random-org.js
│   │           ├── usgs-seismic.js
│   │           ├── open-meteo.js
│   │           └── system.js
│   ├── chambers/
│   │   ├── oracle/
│   │   │   ├── index.js
│   │   │   ├── illustration.js    # SVG generation from entropy seed
│   │   │   └── decks/
│   │   │       ├── tarot.json
│   │   │       ├── i-ching.json
│   │   │       ├── runes.json
│   │   │       └── cosmic.json
│   │   ├── decider/
│   │   │   ├── index.js
│   │   │   └── certificate.js     # PNG export of decision certificates
│   │   ├── diary/
│   │   │   ├── index.js
│   │   │   ├── prompts.json       # ~500 reflective questions
│   │   │   └── words.json         # ~2000 evocative words
│   │   ├── constraint/
│   │   │   ├── index.js
│   │   │   └── libraries/
│   │   │       ├── creative.json
│   │   │       ├── behavioral.json
│   │   │       ├── perceptual.json
│   │   │       ├── linguistic.json
│   │   │       └── whimsical.json
│   │   ├── canvas/
│   │   │   ├── index.js
│   │   │   └── generators/
│   │   │       ├── constellation.js
│   │   │       ├── spectral.js
│   │   │       ├── particles.js
│   │   │       ├── lissajous.js
│   │   │       ├── voronoi.js
│   │   │       └── interference.js
│   │   ├── symphony/
│   │   │   ├── index.js
│   │   │   ├── audio-engine.js     # Web Audio synthesis
│   │   │   └── planet-display.js   # the "now" map SVG
│   │   ├── beacon/
│   │   │   ├── index.js
│   │   │   └── verify.js           # standalone verification logic
│   │   └── lottery/
│   │       ├── index.js
│   │       ├── coin.js
│   │       ├── dice.js
│   │       ├── wheel.js
│   │       ├── name-picker.js
│   │       ├── number.js
│   │       └── shuffle.js
│   ├── archive/
│   │   ├── browser.js              # the global archive view
│   │   └── detail.js               # detail page for any archived item
│   └── settings/
│       └── index.js
├── package.json
├── vite.config.js
├── README.md
├── BUILD.md
└── NOTES.md
```

---

## 8. Phased Build Plan

Each phase ends with a runnable, demoable app. Do not begin the next phase until the current phase runs cleanly end-to-end on at least one platform.

### Phase 1 — Foundation

Goal: empty Sortilune app launches on Windows/Mac/Linux with the design tokens loaded and the shell visible.

- Tauri scaffold (`npm create tauri-app@latest`, vanilla JS).
- Configure `tauri-plugin-http` (scope: `https://**`) and `tauri-plugin-fs` (scope: app data directory).
- Build the design system: `tokens.css`, `base.css`, `components.css`.
- Build the shell: top bar with placeholder chamber tabs (icons + labels for all 8 chambers), an empty chamber container.
- Implement theme switching (Cosmic Dark default, Cosmic Light, High Contrast).
- Subtle starfield background effect (if it meets the <1% idle CPU budget, else leave commented).

Deliverable: a beautiful empty app that already looks like Sortilune.

### Phase 2 — The Entropy Engine

Goal: the engine fetches from every source, normalizes, exposes the public API, and degrades gracefully.

- Build each source adapter in this order: NIST Beacon → USGS Seismic → Open-Meteo → random.org → ANU Quantum → System fallback.
- After each source: write a tiny test page at `src/test-entropy.html` that lets a developer call the engine and see raw output, provenance, and source status. (Ships but hidden in v1; useful for debugging.)
- Implement rejection-sampling conversion (`bytes → integer in [min,max]` without modulo bias).
- Implement caching, rate limiting, timeout-and-fallback.
- Implement the Settings → Sources test panel.

Deliverable: every source either works or fails gracefully; the engine always returns something with honest provenance.

### Phase 3 — The Lottery + The Decider

Goal: two simplest chambers running end-to-end. Validates the full UI + engine + archive loop.

- Build Lottery first (six pickers: coin, dice, wheel, name-picker, number, shuffle).
- Build Decider second (input → reveal → certificate export).
- Implement local archive write/read (`fs.js` helpers).
- Implement the archive detail page for these chamber types.

Deliverable: you can flip a quantum-sourced coin, make a beacon-anchored decision, save both to the archive, and view them later.

### Phase 4 — The Oracle + The Constraint

Goal: two library-driven chambers.

- Build all four decks (Tarot, I-Ching, Runes, Cosmic) as JSON.
- Build the SVG illustration generator for Oracle draws (entropy-seeded; one art system that produces a unique image per draw, with category-influenced palette).
- Build the Oracle UI: single-card + spread modes.
- Build all five Constraint libraries.
- Build the Constraint UI (simpler than Oracle — single button + reveal).

Deliverable: daily oracle drawing and constraint pulling both work end-to-end with archive.

### Phase 5 — The Diary + The Beacon

Goal: writing-centric chambers.

- Build the Diary prompts library (~500 reflective questions) and words library (~2000 words). These can be drafted by the implementing agent and refined later; quality matters but quantity > perfection for v1.
- Build the Diary UI: daily-sticky prompt, Markdown entry, calendar/timeline browser.
- Build the Beacon UI: write → seal → save. Implement signing logic against NIST pulses.
- Build the Beacon verification UI.

Deliverable: a user can keep a daily diary anchored to the universe, and seal entries with verifiable timestamps.

### Phase 6 — The Canvas

Goal: generative artwork chamber.

- Build all six generators (Constellation, Spectral, Particles, Lissajous, Voronoi, Wave Interference).
- Each generator: takes a Uint8Array of entropy, produces an SVG. Constraints: monochrome + single accent, scientific-illustration style, scales to any size.
- Wallpaper-setting Tauri command (platform-specific in Rust). Document quirks in BUILD.md.
- PNG export at high resolution (4K).

Deliverable: the user can generate, save, and set as wallpaper an artwork that is genuinely portrait-of-this-moment-in-the-universe.

### Phase 7 — The Symphony

Goal: live ambient soundscape from planetary activity.

- Web Audio synthesis engine (sparse, consonant, D Dorian default).
- USGS feed polling (every 60s; events trigger tones).
- Open-Meteo polling for rotating cities (modulates pad filter).
- NIST beacon polling (every 60s; triggers chime).
- The "now" planet display SVG with live event indicators.
- Session log + replay-from-log.

Deliverable: a user can sit with the Symphony for a long time and feel that the planet is making music.

### Phase 8 — The Archive Browser + Polish + Package

- Unified archive timeline view across all chambers.
- Filters and search.
- Item detail pages for every chamber's archive item type.
- Settings finalization (sources panel, theme, about, credits).
- App icon design and integration.
- Tauri bundler config for Windows (.msi/.exe), macOS (.dmg, code-signed if cert available else unsigned with documentation), Linux (.AppImage, .deb).
- README with screenshots and install instructions.
- Verify clean installs on each platform meet the acceptance criteria.

Deliverable: a shippable v1 of Sortilune.

---

## 9. Coding Conventions

- ES modules everywhere. No CommonJS.
- No TypeScript. JSDoc comments on every exported function — especially on `entropy.request` and chamber `mount`/`unmount`.
- 2-space indent, single quotes, semicolons.
- All async functions use try/catch at their public boundary and never throw raw — return either a result or `{ error: string, retryable: boolean }`.
- All global state in `src/lib/state.js`. Chambers receive `ctx` and mutate state through documented setters.
- Chamber files ≤500 lines. Split helpers into the chamber's subfolder if growing.
- All UI strings centralized at the top of each chamber file in a `STRINGS` constant. Makes future i18n easier without committing to it now.
- All entropy provenance strings constructed in source adapters' `describe()` methods, never inline elsewhere.

---

## 10. Things NOT to Build in v1

Document in `NOTES.md` as known omissions:

- Cloud sync of archive (privacy-by-default; user can sync the folder themselves with Dropbox/iCloud/etc.).
- Encryption of archive files (user can encrypt the folder at OS level if needed; v2 may add app-level encryption).
- Sharing to social networks directly (PNG export is enough for v1; the user shares manually).
- Multi-user / accounts.
- Telemetry, crash reporting, analytics.
- Auto-update mechanism (manual update for v1; v2 may add).
- Any source requiring an API key.
- A "premium" tier or any monetization. Sortilune is a craft object, not a SaaS.
- Custom user-defined decks for Oracle (deferred to v2).
- Custom user-defined Constraint libraries (deferred to v2).
- Mobile (iOS/Android) builds. Tauri Mobile is possible but out of scope for v1.

---

## 11. Acceptance Criteria

The app is "done" with v1 when all of the following are true on clean installs of Windows 11, recent macOS, and Ubuntu LTS:

1. App launches in under 3 seconds.
2. All 8 chambers render without console errors and complete their primary action.
3. At least 3 of the 6 entropy sources (NIST, Open-Meteo, USGS, random.org, ANU, system) work on a fresh launch with no configuration. NIST and USGS must always work; the others may degrade.
4. A NIST-anchored decision in Decider can be exported as a PNG certificate and the certificate clearly displays the pulse number and timestamp.
5. A Beacon entry, sealed and then verified later, validates successfully against re-fetched pulse data from NIST.
6. The archive folder, opened in a text editor with the app uninstalled, is fully readable and self-describing (Markdown for Diary, JSON with `human_summary` for everything else).
7. Setting a Canvas artwork as desktop wallpaper works on at least Windows and macOS.
8. The Symphony plays for at least 5 minutes without crashing, with at least one quake-triggered tone and at least 5 beacon chimes during that window.
9. Switching chambers does not interrupt the Symphony if it's playing.
10. No API keys, no signup flows, no account creation, no telemetry calls present anywhere in the app or build.
11. Bundle size under 20MB per platform.
12. The "About" panel correctly credits NIST, ANU, random.org, USGS, NOAA, and Open-Meteo.

---

## 12. References

- Tauri 2.x: https://v2.tauri.app
- Tauri HTTP plugin: https://v2.tauri.app/plugin/http-client/
- Tauri FS plugin: https://v2.tauri.app/plugin/file-system/
- NIST Randomness Beacon: https://csrc.nist.gov/projects/interoperable-randomness-beacons + API at https://beacon.nist.gov/beacon/2.0/
- ANU Quantum RNG: https://qrng.anu.edu.au
- random.org HTTP interface: https://www.random.org/clients/http/
- USGS earthquake feeds: https://earthquake.usgs.gov/earthquakes/feed/v1.0/
- Open-Meteo: https://open-meteo.com/en/docs
- Web Audio API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
- Web Crypto subtle: https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto

---

End of spec. Build Phase 1 first, confirm it runs and looks right, then proceed to Phase 2.
