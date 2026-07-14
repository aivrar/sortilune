# Installation

Sortilune’s supported release is a portable Windows executable. There is no installer step and no account.

## Download and run

1. Download `Sortilune-0.2.0-windows-x64.exe` from the [latest release](https://github.com/aivrar/sortilune/releases/latest).
2. Place it in any folder you control.
3. Double-click it.

Requirements:

- Windows 10 version 1803 or newer, or Windows 11;
- Microsoft WebView2 Runtime, normally already installed on supported Windows versions;
- internet access only for public entropy and live-data features.

No administrator rights, Python, Node, Docker, GPU, account, or background service is required to run the built app.

## First use

Sortilune opens on **Today**. Use **New constellation** for the day’s verified NIST-based record, or choose another destination from the left navigation rail. `Ctrl+K` opens the command palette. Settings contains theme, source preference, content-pack, Archive, and About controls.

Most tools can fall back to labeled on-device cryptographic randomness when external sources are unavailable. Today, Beacon, strict Decider, and live Symphony behavior report their live-source requirements instead of disguising a fallback.

## User data

Data is stored under:

```text
%APPDATA%\com.sortilune.desktop\
```

The `archive\` folder holds readable JSON, Markdown, and artwork files. Other versioned local files hold Projects, Practices, content packs, annotations, and rebuildable cache data. Replacing or deleting the executable does not remove this directory.

## Update

Sortilune has no auto-updater. Close the app, download the new versioned executable, and replace the old one. The local app-data directory remains in place.

## Remove

Delete the downloaded Sortilune executable. To remove saved data as a separate deliberate step, delete `%APPDATA%\com.sortilune.desktop\` after backing up anything you want to keep.

There are no services, scheduled tasks, autostart entries, or registry-based uninstall records created by the portable build.

## Other operating systems

This release is certified only for Windows. Tauri supports other targets, but this project does not currently publish or claim tested macOS or Linux artifacts.
