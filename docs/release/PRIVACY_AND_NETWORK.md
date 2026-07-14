# Privacy and network behavior

Status: release contract for Sortilune 0.1.0 on Windows

## Local-first behavior

Sortilune has no account, hosted backend, telemetry, analytics, advertising, crash upload, cloud sync, automatic update check, background service, autostart entry, tray process, global shortcut, notification service, or clipboard monitor.

The app runs in one foreground window. Normal window close exits it. A user-started Symphony session may keep playing while the user navigates within that open window; Stop clears its polling timers.

## Local data

Persistent data is scoped below `%APPDATA%\com.sortilune.desktop\`:

- `archive\`: saved results, Today records, Diary Markdown, Practice records, Symphony scores, receipts, and artwork;
- `projects\`: project state;
- `practices\`: practice-plan state;
- pack registry/content storage;
- Archive annotations and rebuildable derived cache;
- WebView local settings for theme, selected route, and source preferences.

The portable executable is not the data store. Replacing or deleting it leaves app data intact. Sortilune does not add application-level encryption; Windows disk/account protection governs confidentiality at rest.

## Allowlisted network destinations

The production Tauri capability permits HTTPS requests only to:

| Host | Purpose | User content sent |
|---|---|---|
| `beacon.nist.gov` | current/historical NIST Beacon pulses and public certificates | none |
| `earthquake.usgs.gov` | recent earthquake feed and Symphony events | none |
| `api.open-meteo.com` | current weather for fixed/rotating coordinates | none |
| `www.random.org` | atmospheric-noise integers | none |
| `qrng.anu.edu.au` | quantum random bytes | none |

The services receive ordinary request metadata such as IP address and headers. Sortilune never places prompts, option text, Diary bodies, Project notes, Practice reflections, Archive records, pack content, or exported documents in source requests.

There is no wildcard host permission. Renderer HTTP goes through the single HTTP bridge and the native allowlist is checked by the architecture test.

## Offline and failure behavior

- Oracle, casual Decider, Constraint, Canvas, and Lottery may use `crypto.getRandomValues()` as a clearly labeled local fallback.
- Today and Beacon require compatible NIST data for new verified output.
- high-stakes Decider requires NIST and fails visibly without it.
- new live Symphony sessions require public feeds; already saved exact scores replay/export locally.
- Projects, Practices, Archive, installed Packs, receipts, and Journal Export are local workflows except when they explicitly launch a chamber action requiring entropy.

Source errors, timeouts, disabled sources, and fallback provenance remain visible. Network availability is never presented as permanent or guaranteed.

## Imports and exports

Content-pack import reads a user-selected bounded JSON file, validates it as data, and stores it locally. It cannot run scripts or add network hosts.

Receipt, WAV, MIDI, PNG, pack, and Journal HTML exports happen only after an explicit user action. Journal HTML contains no script or remote asset. Print / Save as PDF uses the Windows print dialog.

Sortilune does not automatically publish, share, or upload an export. Once a file is copied outside app data, the destination and any later sharing are controlled by the user and operating system.
