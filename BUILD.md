# Building Sortilune

Sortilune is a Tauri 2.x desktop app. The release output is a **single portable .exe** on Windows; .app/.dmg on macOS; .AppImage/.deb on Linux. No installer is required to run the .exe — copy it anywhere.

## Prerequisites

| | Windows | macOS | Linux |
|---|---|---|---|
| Rust | 1.75+ via [rustup](https://rustup.rs) | same | same |
| Node | 18+ | same | same |
| C toolchain | [Microsoft C++ Build Tools](https://aka.ms/vs/17/release/vs_BuildTools.exe) | Xcode CLT (`xcode-select --install`) | `build-essential`, `libwebkit2gtk-4.1-dev`, `librsvg2-dev`, `libssl-dev` |
| WebView | **Microsoft WebView2** (preinstalled on Windows 10 1803+ / Windows 11) | WKWebView (system) | WebKitGTK (provided by libwebkit2gtk-4.1-dev) |

## Install

```bash
cd sortilune     # the project root containing package.json
npm install
```

## Develop

```bash
npm run tauri:dev
```

The dev server boots Vite on `localhost:1420`, then launches the Tauri window. Hot reload works for the JS/CSS frontend; Rust changes require a re-run.

## Build

### Single portable .exe (the goal)

```bash
npm run tauri:build:portable
```

This invokes `tauri build --no-bundle`, which skips the .msi/.nsis bundlers and produces only the raw release binary:

```
src-tauri/target/release/sortilune.exe
```

That .exe is **portable**: copy it to any folder, USB stick, or another Windows machine and double-click. All frontend assets are embedded inside the binary via Tauri's `generate_context!` macro.

### What it depends on at runtime

- **WebView2 Runtime** — preinstalled on Windows 10 1803+ and Windows 11. If a target machine somehow lacks it, double-clicking the .exe will trigger the Tauri bootstrapper which silently fetches it. If you need fully offline distribution, set `bundle.windows.webviewInstallMode.type = "embedBootstrapper"` in `src-tauri/tauri.conf.json` and the bootstrapper will be embedded into the bundle (the standalone .exe itself remains small).

### With installers

```bash
npm run tauri:build
```

This produces, in addition to the portable .exe:

- `src-tauri/target/release/bundle/nsis/Sortilune_0.1.0_x64-setup.exe` — NSIS installer
- (optionally `.msi` if the `wix` target is added back in tauri.conf.json)

### Cross-platform notes

- **macOS**: `npm run tauri:build` produces `src-tauri/target/release/bundle/macos/Sortilune.app` and a `.dmg`. The .app is the portable form.
- **Linux**: `npm run tauri:build` produces `src-tauri/target/release/sortilune` (the portable binary) and a `.AppImage` / `.deb` if configured.

## Verifying the build

```bash
# After tauri:build, confirm the portable artifact exists and runs.
src-tauri\target\release\sortilune.exe
```

The window should open within ~2 seconds, show the **Sortilune** brand at top-left, eight chamber tabs in the center pill, and the theme switcher at the right. Clicking any chamber tab should swap the placeholder content. Switching themes should restyle everything in place.

## Wallpaper-setting (Phase 6)

The Canvas chamber will set the desktop wallpaper through a platform-specific Tauri command. Windows uses `SystemParametersInfo(SPI_SETDESKWALLPAPER, ...)`; macOS uses `osascript` / `NSWorkspace`; Linux uses `gsettings` for GNOME or `feh` etc. Details when Phase 6 lands.

## App icon

Source: `src-tauri/icons/app-icon.png` (1024×1024). Generate the full icon set with:

```bash
npx @tauri-apps/cli icon src-tauri/icons/app-icon.png --output src-tauri/icons
```
