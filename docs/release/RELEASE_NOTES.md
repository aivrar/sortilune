# Sortilune 0.1.0 release notes

Sortilune 0.1.0 is the completed personal Windows portable release: a local-first creative ritual workspace built around Today, eight distinct chambers, Projects, Practices, Archive, and printable Journal export.

## Highlights

- Today composes a repeatable daily edition from a verified NIST public pulse, with visible provenance and locally stored replay evidence.
- The adaptive shell provides expanded and compact navigation, three themes, keyboard operation, and a command palette across all 13 destinations.
- Archive adds search, filters, calendar, favorites, tags, collections, linked histories, annotations, retained Projects, and resurfacing.
- Declarative content packs extend supported chamber content without executable code.
- Projects organize multi-step creative workflows while keeping completed Archive history independent.
- Portable receipts can be exported and checked in Beacon for internal consistency without making identity or authenticity claims.
- Practices offer optional scheduled creative prompts with rest, skip, pause, stop, reflection, Today, and Archive integration.
- Symphony saves bounded event scores for exact current-session replay plus WAV and MIDI export. Older prose-only sessions remain approximate.
- Journal Export turns selected Archive/Today/Project material into self-contained accessible HTML; Windows Print to PDF provides the PDF path.

## Compatibility and data behavior

Existing supported JSON records and Diary Markdown remain readable. The expansion uses versioned files and compatible normalizers rather than a destructive bulk migration. Source Archive records remain authoritative; annotations and derived cache are separate, and the cache can be rebuilt. Replacing the portable executable does not delete `%APPDATA%\com.sortilune.desktop` data.

## Privacy and desktop behavior

There is no account, telemetry, cloud sync, update check, autostart, tray process, background service, global shortcut, or clipboard monitor. Network access is limited to the five documented public-data hosts. The app does not send prompts, notes, reflections, records, packs, or journal content to those services.

## Known limits

- Windows 10 version 1803 or newer and Windows 11 are the certified platforms for this release.
- Distribution is a portable executable, not an installer; WebView2 must be available.
- HTML is the durable journal format. PDF output uses the Windows print dialog and does not claim PDF/A or identical pagination across viewers.
- There is no cloud synchronization, automatic update mechanism, or multi-device merge.
- Live network-backed actions depend on their public providers; saved local material remains available offline.

## Post-audit corrections

The final real-world pass corrected the native Today certificate-cache filename, removed an inappropriate network-style rate limit from on-device randomness, made source auto-save and scope explicit, restored Canvas configuration layout after generation errors, made randomness sources visible on every result surface, added a guaranteed Symphony opening phrase, and requested Open-Meteo wind values in the displayed unit.

The Canvas follow-up strengthens Constellation, Spectrum, and Wave interference so their generated structure remains legible at application scale. Once a Canvas result exists, visualization, source, and palette changes regenerate it immediately; Decider and Lottery retain explicit action buttons but no longer describe them as settings-application steps.

See `PRIVACY_AND_NETWORK.md`, `DATA_AND_EXPORT_FORMATS.md`, and `TROUBLESHOOTING.md` for the exact release contract.
