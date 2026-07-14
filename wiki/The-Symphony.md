# The Symphony

> *Live sound from a living planet.*

Symphony polls USGS earthquakes, Open-Meteo weather, and NIST Beacon pulses while a user-started session is playing. Earthquake depth/magnitude/longitude shape pitch, level, and pan; wind shapes the background pad; beacon pulses become chimes. Synthesis uses Web Audio and no downloaded samples.

## Live session

Press **Play** to fetch current planetary data and begin a score. The planet display shows recent quakes, monitored cities, and live events; the text timeline remains synchronized with the audio. Stop clears polling timers. A running session can continue while navigating elsewhere inside the still-open Sortilune window, but it does not survive window close or run as a background process.

## Exact score and replay

New sessions record a versioned `SymphonyScore` containing the synthesis parameters and ordered events needed for deterministic reconstruction. Saved exact sessions support:

- replay and pause;
- seeking on the score timeline;
- playback speed control;
- stop and synchronized textual event focus;
- WAV export for listening;
- MIDI export for use in music software.

The replay/export controls use the saved score and do not refetch live network data. Older legacy records that contain only prose event markers remain readable and are labeled approximate; they are intentionally silent because missing synthesis details cannot be recovered honestly.

## Export notes

WAV is rendered locally from the bounded score. MIDI stores the representable note/time/control structure and may sound different in another synthesizer. Neither format contains a live link back to the public services.

Normal personal sessions are bounded to keep rendering responsive and memory use predictable. Export reports invalid or unsupported score data instead of guessing.

## Archive and Journal

Stopping and saving a session creates a Symphony Archive record with its exact score. Archive can inspect it and Journal Export can include a readable summary. Audio files are explicit user downloads rather than hidden Archive side effects.
