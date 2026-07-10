# Installation

There is no installer. There is one file.

---

## Windows

### Download

Grab `sortilune.exe` from the [Releases page](https://github.com/aivrar/sortilune/releases/latest). It is 6.1 MB.

### Run

Double-click `sortilune.exe`. That's the whole installation procedure.

### What it needs at runtime

- **Windows 10 (version 1803, April 2018) or newer**, or **Windows 11**.
- **Microsoft WebView2 runtime** — preinstalled on those versions of Windows. The portable `.exe` requires it to already be present; use an installer bundle when WebView2 bootstrap installation is needed.
- **No admin rights.** No Python. No Docker. No Node. No GPU. No `.NET`. No installer.
- An internet connection is *recommended* (so the entropy engine can reach NIST, USGS, etc.). Chambers using the preferred chain may fall back to labeled system randomness; chambers that explicitly require NIST, such as Beacon and high-stakes Decider, fail closed while offline.

### Where the archive lives

`%APPDATA%\com.sortilune.desktop\archive\`

Open this folder any time in Explorer to see everything Sortilune has saved. Files are plain JSON and Markdown.

---

## macOS

Build from source (see [Building from Source](Building-from-Source)). A pre-built `.app` bundle is on the roadmap.

When built, the archive lives at:
`~/Library/Application Support/com.sortilune.desktop/archive/`

---

## Linux

Build from source (see [Building from Source](Building-from-Source)). Pre-built `.AppImage` and `.deb` are on the roadmap.

Required dev packages on Debian/Ubuntu: `build-essential`, `libwebkit2gtk-4.1-dev`, `librsvg2-dev`, `libssl-dev`.

When built, the archive lives at:
`~/.local/share/com.sortilune.desktop/archive/`

---

## First-time setup

There isn't any. The app opens at **The Oracle** with the Cosmic deck selected. Click **Draw**. That's it.

If you want to make sure the entropy sources can be reached from your network:

1. Click the gear icon in the top-right.
2. Scroll to "Entropy sources".
3. Click **Test all sources**.
4. You'll see one row per source with OK / latency / error message. Each row also has an `enable` toggle if you want to opt any source out of the fallback chain.

If everything returns OK in under a few seconds, you're good. If some show ERR (CORS, DNS, firewall), Sortilune will route around them automatically — but you can also explicitly disable them so the engine doesn't waste 3 seconds trying.

---

## Updating

This release of Sortilune is `0.1.0`. There is no auto-update. To update: download the new `.exe`, replace the old one. Your archive in `%APPDATA%\com.sortilune.desktop\archive\` is untouched.

---

## Uninstalling

Delete `sortilune.exe`.

If you also want to delete the archive: delete `%APPDATA%\com.sortilune.desktop\` (the whole folder).

There is nothing else. No registry entries. No services. No background processes.
