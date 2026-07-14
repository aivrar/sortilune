# Troubleshooting

## The executable does not open

- Confirm Windows 10 version 1803+ or Windows 11.
- Install or repair Microsoft WebView2 Runtime.
- Move the executable to a normal user-controlled folder and try again.
- If Windows reputation protection prompts, verify that the file came from the project’s release page and review the publisher/hash information available for that release before choosing what to do.

The portable app does not install a service or background helper. A process that immediately exits should be treated as a startup failure, not as tray behavior.

## A randomness source fails

Open Settings and use **Test all sources**. Firewalls, DNS filters, captive portals, service downtime, and public rate limits can affect individual hosts. Disable a repeatedly failing optional source or select System when local fallback is acceptable.

Today, Beacon, and high-stakes Decider deliberately show an error when their required NIST behavior is unavailable. New Symphony sessions need its live feeds. Do not expect these strict/live workflows to disguise an outage as a verified result.

## My saved item is not in Archive

- Open Archive and choose **Rebuild**.
- Clear the rebuildable Archive cache from Settings if needed.
- Check `%APPDATA%\com.sortilune.desktop\archive\` for the source file.
- Read any malformed-file warning shown by Archive; Sortilune leaves damaged files in place for manual recovery.

Annotations and Project/Practice state live outside the raw Archive subtree. Back up the entire `%APPDATA%\com.sortilune.desktop\` directory for a complete restore.

## A content pack will not import

The import dialog accepts a bounded `.sortilune-pack.json` document. The error should identify invalid JSON, schema shape, semantic bounds, license expression, dependency, version/digest conflict, or unsupported content kind. Fix the source file; do not edit the installed registry manually.

Use the examples and authoring guide under `docs/packs`. Packs are data-only, so JavaScript modules, HTML behavior, new URLs, and custom entropy adapters are intentionally rejected.

## Symphony is silent or export is unavailable

Browsers require a direct user gesture before starting audio; press Play in the Symphony screen. Check the in-app volume and Windows output device/mixer. A new live session also requires USGS/Open-Meteo/NIST responses.

Exact replay/WAV/MIDI requires a new versioned score. Older prose-only Archive sessions are labeled approximate and intentionally cannot synthesize missing events.

## Journal print/PDF does not save

**Download HTML** is the direct durable export. **Print / Save as PDF** opens the Windows print dialog; choose Microsoft Print to PDF and a destination there. Sortilune does not silently write a PDF or bundle a second PDF renderer.

Private Diary bodies, Practice reflections, and Project notes are excluded until **Include private writing** is checked. Source-note detail is controlled separately.

## Wallpaper application fails

Canvas can still download/export its image. Wallpaper application depends on Windows accepting the generated local PNG and the current desktop policy. Managed-device policy or an unsupported image operation may block only the wallpaper step.

## A layout looks clipped

The supported minimum window is 960×620. Navigation and document panels may scroll vertically; this is expected. At high Windows text scaling, keep the window at or above the minimum and use the rail’s own scrollbar to reach lower destinations.

If a primary action cannot be reached by scrolling or keyboard focus at the supported minimum, capture the route, theme, Windows scaling percentage, and screenshot when reporting the bug.

## Build or test fails

Start from a clean dependency install with `npm ci`. Use the Node/Rust/MSVC versions described in `BUILD.md`. Run content/schema checks before tests, and do not run the production generator/build concurrently with a Vite WebDriver test because Vite correctly reloads when generated validators change.

The native WebDriver build uses test-only Tauri capabilities and a separate application identifier. It is not the production executable.
