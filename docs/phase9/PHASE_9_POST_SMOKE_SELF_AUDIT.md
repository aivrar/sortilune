# Phase 9 independent post-smoke source audit

- Audited: 2026-07-13
- Result: pass; no unresolved finding

## Direct connection trace

1. Pure v1 mappers turn each accepted source event into bounded, fully specified voices; deterministic source hashing replaces the former random quake detune.
2. Live polling creates the score event first, then gives that same event to the audio engine, timeline, Archive payload, replay, and exporters.
3. Engine playback accepts only score voices and modulation; the old parallel quake/chime/motif synthesis entry points were removed.
4. Replay advances on score-relative time, re-creates audio resources after seek, focuses the matching text row, pings quake locations, and closes its timer/context on pause, stop, completion, or unmount.
5. WAV and MIDI encoders operate on bounded score voices. WAV normalizes peaks and writes a checked PCM header; MIDI orders note-off before note-on at equal ticks and closes its track.
6. Archive save validates the complete v1 score before writing. Legacy prose-only payload conversion is silent and marked `legacy-approximate`.

## Findings fixed during the audit

- The original Engine retained callable synthesis paths outside SymphonyScore; they were removed so the score is the one live/replay source.
- Re-rendering replay controls restarted the chamber's 900 ms entrance fade and temporarily hid the page; the reveal now runs only on page entry.
- Numeric timestamps in old logs and out-of-range magnitude values are now normalized before approximate conversion/schema validation.

The source trace found no remaining `Math.random`, orphan replay timer, exact legacy claim, or second synthesis mapping path.
