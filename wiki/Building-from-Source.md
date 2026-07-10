# Building from Source

Sortilune is a Tauri 2.x desktop app. The frontend is vanilla JS bundled with Vite; the backend is Rust. Building produces a single portable executable per platform.

---

## Prerequisites

| | Windows | macOS | Linux |
|---|---------|-------|-------|
| **Rust** | 1.75+ via [rustup](https://rustup.rs) | same | same |
| **Node** | 20.19+ or 22.12+ | same | same |
| **C/C++ toolchain** | [Microsoft C++ Build Tools](https://aka.ms/vs/17/release/vs_BuildTools.exe) | `xcode-select --install` | `build-essential` |
| **System libs** | — | — | `libwebkit2gtk-4.1-dev`, `librsvg2-dev`, `libssl-dev` |
| **WebView at runtime** | WebView2 (preinstalled on Win10 1803+ / Win11) | WKWebView (system) | WebKitGTK (provided by libwebkit2gtk-4.1-dev) |

---

## Clone and install

```bash
git clone https://github.com/aivrar/sortilune.git
cd sortilune
npm install
```

`npm install` pulls `@tauri-apps/cli`, the FS/HTTP plugin JS bindings, and Vite. Nothing else. No native modules; no Chromium download.

---

## Develop

```bash
npm run tauri:dev
```

Vite boots a dev server on `localhost:1420`. Tauri compiles the Rust side (slow on first run, fast on subsequent — Rust is incremental) and opens the desktop window pointing at the dev server. Frontend hot-reload works; Rust changes require a re-run.

DevTools are available in `npm run tauri:dev`. Production builds intentionally disable them.

---

## Production build

### Single portable .exe (Windows)

```bash
npm run tauri:build:portable
```

This is an alias for `tauri build --no-bundle`. It produces:

```
src-tauri/target/release/sortilune.exe   ← ~6 MB, portable, no DLLs
```

Copy that file anywhere. Double-click. Done.

### With installer bundles

```bash
npm run tauri:build
```

This additionally produces:

```
src-tauri/target/release/bundle/nsis/Sortilune_<version>_x64-setup.exe
src-tauri/target/release/bundle/msi/Sortilune_<version>_x64_en-US.msi
```

The portable .exe is still in `target/release/`.

### macOS / Linux

```bash
npm run tauri:build
```

Produces `.app` (macOS) or `.AppImage` / `.deb` (Linux) depending on your `tauri.conf.json`. The standalone binary is in `src-tauri/target/release/`.

---

## What gets bundled

The release binary embeds:

- The Vite-built frontend (`dist/`) — HTML, CSS, JS bundles, all the chamber JSON libraries
- All deck files (Tarot, I-Ching, Runes, Cosmic) — ~80 KB JSON total
- Constraint libraries — 5 categories × 50 items
- Diary prompts + word list — 206 + 658 strings
- Continent outline (Natural Earth 110m simplified) — 17 KB
- Hand-drawn SVG icons for each chamber

Total frontend bundle: ~88 KB gzipped across 80 lazy-loaded chunks.

The Rust release profile uses:
```toml
[profile.release]
panic = "abort"
codegen-units = 1
lto = true
opt-level = "s"        # optimize for size
strip = true
```

This keeps the binary at ~6 MB.

---

## App icon

Source: `src-tauri/icons/app-icon.png` (1024×1024). Regenerate the full icon set with:

```bash
npx @tauri-apps/cli icon src-tauri/icons/app-icon.png --output src-tauri/icons
```

This produces every size/format Tauri needs (32×32 / 128×128 / 128×128@2x / icon.icns / icon.ico / Square Windows store sizes / iOS / Android variants).

---

## Project structure

```
sortilune/
├── src-tauri/                # Rust backend (Tauri)
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/default.json
│   ├── src/
│   │   ├── main.rs           # Windows-subsystem entry point
│   │   ├── lib.rs            # Tauri Builder, plugin init, command handlers
│   │   └── wallpaper.rs      # Wallpaper-setting command for the Canvas chamber
│   └── icons/
├── src/                      # Frontend
│   ├── index.html
│   ├── main.js               # Entry: builds shell, mounts first chamber
│   ├── lib/
│   │   ├── dom.js            # h() / svg() / clear() helpers
│   │   ├── state.js          # Pub/sub app state
│   │   ├── nav.js            # Chamber loader
│   │   ├── starfield.js      # Background canvas
│   │   ├── format.js         # Date/hash helpers
│   │   ├── hash.js           # SHA-256 via crypto.subtle
│   │   ├── http.js           # Fetch wrapper (Tauri plugin / browser fallback)
│   │   ├── fs.js             # Tauri-plugin-fs wrapper
│   │   └── entropy/          # ← The Entropy Engine
│   │       ├── index.js
│   │       ├── convert.js
│   │       └── sources/
│   ├── chambers/             # One folder per chamber
│   │   ├── manifest.js       # Chamber registry + icons + descriptions
│   │   ├── _placeholder.js   # (Not used — all chambers now real)
│   │   ├── oracle/
│   │   ├── decider/
│   │   ├── diary/
│   │   ├── constraint/
│   │   ├── canvas/
│   │   ├── symphony/
│   │   ├── beacon/
│   │   └── lottery/
│   ├── archive/browser.js
│   ├── settings/index.js
│   └── styles/               # CSS, design tokens, per-chamber CSS
├── screenshots/              # Wiki / README screenshots
├── scripts/
│   ├── simplify-land.mjs     # One-off: simplifies Natural Earth GeoJSON
│   ├── screenshot-wiki.mjs   # Drives the .exe via CDP to capture wiki screenshots
│   └── screenshot-beacon-only.mjs
├── SORTILUNE_APP_SPEC.md     # The 716-line original build spec
├── NOTES.md                  # Implementation notes + v1 scope cuts
├── BUILD.md                  # Build instructions (short version)
├── CREDITS.md                # All credits & sources
└── README.md                 # Top-level overview
```

---

## Adding a new entropy source

1. Create `src/lib/entropy/sources/<id>.js` exporting `id`, `displayName`, `flavor`, `fetchRaw(byteCount)`, `describe(extra)`. See [The Entropy Engine — Source adapter interface](The-Entropy-Engine#source-adapter-interface).
2. Import and register the adapter in `src/lib/entropy/index.js`'s `ADAPTERS` map and `PREFERRED_ORDER` array.
3. Add the source's domain to `src-tauri/capabilities/default.json` under the `http:default` permission's `allow` list.
4. Rebuild.

---

## Adding a new Canvas generator

Each generator is a small ES module in `src/chambers/canvas/generators/`:

```js
import { makeRng, deriveAccent } from '../rng.js';

export const id = 'my-generator';
export const label = 'My Generator';
export const description = 'What it draws.';

export function generate(bytes, { width = 1600, height = 1000 } = {}) {
  const rng = makeRng(bytes);
  const accent = deriveAccent(bytes);
  // ... build inner SVG ...
  return `<svg viewBox="0 0 ${width} ${height}" ...>${inner}</svg>`;
}
```

Then import and register it in `src/chambers/canvas/index.js` (add to `GENERATORS` and `GENERATOR_LIST`). Done.

---

## Capabilities (Tauri 2 permissions)

The Tauri 2 capability model restricts what the WebView can do at the Rust level. Sortilune's `src-tauri/capabilities/default.json` allows:

- `core:default` + various core window/webview/app/event/path permissions
- `http:default` with an `allow` scope for the five entropy source domains
- `fs:default` plus app-data read/write/meta recursive permissions

If you add a chamber that fetches from a new URL, you must add it to the `http:default` scope or the request will be silently rejected at the Rust boundary.

---

## Testing

There is no test suite (yet). The dev test page at `src/test-entropy.html` lets you exercise the entropy engine interactively — visit it via the dev server URL.

---

## Related

- [Installation](Installation) — for users who just want to run the app
- [The Entropy Engine](The-Entropy-Engine) — extending the engine in detail
- [`SORTILUNE_APP_SPEC.md`](https://github.com/aivrar/sortilune/blob/main/SORTILUNE_APP_SPEC.md) — the original 716-line build spec
