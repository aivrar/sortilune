# FAQ

## What is Sortilune?

A personal Windows desktop app for daily reflection, decisions, writing, generative art, planetary sound, recurring practices, guided projects, and local memory. Random choices use public scientific signals when available and record where their bytes came from.

## Does it track me or upload my work?

No. There is no account, telemetry, analytics, crash reporting, cloud storage, Sortilune server, auto-update request, or background service. Prompts, decisions, diary text, project notes, practice reflections, and Archive content stay on the local machine.

The app contacts only NIST Beacon, USGS Earthquake, Open-Meteo, random.org, and ANU Quantum. Those services can see a normal network request and its source IP, but Sortilune does not send user-created content in those requests. See the exact [privacy and network contract](https://github.com/aivrar/sortilune/blob/main/docs/release/PRIVACY_AND_NETWORK.md).

## Where is my data?

Under `%APPDATA%\com.sortilune.desktop\`. The `archive\` subtree contains readable JSON, Markdown, and artwork. Projects, Practices, packs, annotations, and cache data use separate versioned local files. Replacing the executable leaves the data directory untouched.

Sortilune does not encrypt local files. Use Windows device encryption or BitLocker when encryption at rest matters.

## Does it work offline?

The app and all saved local material open offline. Oracle, casual Decider, Constraint, Canvas, Lottery, Projects, Practices, Archive, Packs, receipts, and Journal Export continue to work where they do not need fresh public data; entropy-driven actions can use clearly labeled on-device cryptographic randomness.

Today and Beacon require NIST for new verified output. High-stakes Decider fails without NIST. Symphony needs live USGS/Open-Meteo/NIST data to create a new live score, but saved exact scores can be replayed and exported offline.

## What does a matching Beacon checksum prove?

It proves that the saved text, recipe, and referenced public pulse reproduce the stored checksum. Because public historical pulses are available to everyone, it does not prove authorship or when the text was created. Use an actual timestamp authority for adversarial or legal proof-of-existence.

## Can I customize the content?

Yes. Content packs can add validated local Oracle decks, Diary prompts, Constraint items, Canvas palettes, and Lottery presets. They are data-only and cannot execute code. See [Content Packs](Content-Packs) and the [authoring guide](https://github.com/aivrar/sortilune/blob/main/docs/packs/AUTHORING.md).

## Is Journal PDF a special archival format?

No. Sortilune generates a self-contained HTML document. The PDF action opens the Windows print dialog so you can choose Microsoft Print to PDF. No PDF/A or external conformance claim is made.

## Does Symphony replay the same score?

New Symphony sessions save a complete versioned score. Replay, pause, seek, speed, WAV export, and MIDI export use that score. Older prose-only session records remain readable and are labeled approximate; they cannot reconstruct audio that was never recorded.

## Does it run in the background?

No. Sortilune has one normal window and exits when it closes. A Symphony session may continue while you navigate inside that open window, but there is no tray, close-to-tray, autostart, global shortcut, notification service, or clipboard monitor.

## How do I update or uninstall it?

Close the app and replace the downloaded Sortilune executable to update. Delete that executable to remove the app. Delete `%APPDATA%\com.sortilune.desktop\` separately only if you also want to remove your saved data.

## Is macOS or Linux supported?

Not as a certified release target. The code uses Tauri and may be buildable elsewhere, but the maintained artifact and final release evidence cover the Windows portable executable.

## What hardware does it need?

No dedicated GPU or machine-learning runtime. It uses HTML/CSS/SVG, Web Audio, WebView2, and a small Rust/Tauri shell. Practical resource usage depends on the machine and active view; Symphony and animated visuals naturally use more than a static Archive screen.

## Where do I start when something fails?

See [Troubleshooting](https://github.com/aivrar/sortilune/blob/main/docs/release/TROUBLESHOOTING.md). Source failures are normally temporary or network-specific; malformed local records and packs are preserved and reported instead of silently rewritten.
