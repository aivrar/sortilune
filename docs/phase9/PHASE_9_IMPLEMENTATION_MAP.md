# Phase 9 implementation map — deterministic Symphony

- Status: complete (2026-07-13)
- Scope: P9-S1 through P9-S4

Symphony now records `sortilune.symphony-score/v1`. Each source event carries score-relative time, source ID, label, mapping version, complete oscillator voices, modulation, and map location where relevant. Live playback, replay, Archive saving, WAV rendering, and MIDI export all consume that score.

Replay is local to the Symphony page and provides play/resume, pause, seek, 0.5×–2× speed, stop, synchronized text focus, and quake-map pings. WAV is deterministic mono 16-bit PCM at 22.05 kHz and intentionally bounded to five minutes; MIDI is a compact Standard MIDI File. Older prose-only session payloads convert only to silent approximate markers and never claim exact replay.

No Rust audio engine, long-session segmentation, native dialog dependency, background service, or cross-WebView bit-identity claim was added.
