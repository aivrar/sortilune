# Sortilune

> *Moon-cast lots: divination by physical randomness.*

Welcome to the Sortilune wiki. Sortilune is a single 6 MB portable .exe — eight chambers, one entropy engine, real-world randomness sourced from public scientific services. Every result is traceable to where it came from.

This wiki is the long-form reference. The short version is the [README](https://github.com/aivrar/sortilune#readme).

---

## Start here

- **[Installation](Installation)** — download and run it. Less than a minute.
- **[FAQ](FAQ)** — privacy, sources, offline behavior, the meaning of "physical randomness"
- **[The Entropy Engine](The-Entropy-Engine)** — the heart of the app; how six independent sources feed every chamber

## The eight chambers

| Chamber | One line |
|---------|----------|
| [The Oracle](The-Oracle) | Daily card-style draw from four decks |
| [The Decider](The-Decider) | Make a decision, optionally cryptographically anchored |
| [The Diary](The-Diary) | A daily journal whose prompt comes from a NIST pulse |
| [The Constraint](The-Constraint) | A small discipline drawn at random |
| [The Canvas](The-Canvas) | Generative scientific artwork from real entropy |
| [The Symphony](The-Symphony) | Live ambient sound from planetary activity |
| [The Beacon](The-Beacon) | Reproducible checksums bound to public NIST pulses; not a trusted timestamp |
| [The Lottery](The-Lottery) | Coins, dice, wheels, name pickers |

## Reference

- **[The Archive](The-Archive)** — the file format for everything Sortilune saves to disk
- **[Building from source](Building-from-Source)** — Rust + Node + Tauri 2

---

## The premise, briefly

Most apps that involve "randomness" use a software pseudo-random number generator. Sortilune treats randomness as raw material, not as an implementation detail. The bytes that determine your tarot card came from a specific NIST beacon pulse, or from the radio noise picked up by an antenna in Dublin, or from a hash of the magnitudes and locations of every earthquake recorded in the last hour. **The provenance is part of the result.** It shows in the chamber, it goes into the archive, and it can be verified later from the source.

This wiki documents each chamber, each source, the file format of the archive, and how to build from source.

---

## Want to contribute?

The card libraries, prompt lists, constraint sets, and word lists are all MIT-licensed JSON files in [`src/chambers/`](https://github.com/aivrar/sortilune/tree/main/src/chambers). Pull requests welcome. The build spec is at [`SORTILUNE_APP_SPEC.md`](https://github.com/aivrar/sortilune/blob/main/SORTILUNE_APP_SPEC.md) — read it before suggesting architectural changes.
