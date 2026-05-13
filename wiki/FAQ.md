# FAQ

---

## What is Sortilune?

A 6 MB portable desktop application with eight chambers, each using real physical randomness (from public scientific services) for a different purpose: card draws, decisions, journaling, generative artwork, cryptographic timestamps, live planetary soundscapes, coin flips, and constraint discipline. The randomness is always traceable to its real-world source, and that provenance is shown to you and archived alongside every result.

The name *Sortilune* = sortilege + lune = "moon-cast lots."

---

## Why physical randomness instead of `Math.random()`?

Three answers, in increasing depth.

**Practical**: software pseudo-random generators are seeded by clocks or process state. Their outputs are not really anchored to anything outside the machine. If the app's whole proposition is "the universe chose," using `Math.random()` would be a lie.

**Aesthetic**: there's a meaningful difference between a tarot card "drawn" by your computer's startup time and a tarot card drawn against a SHA-256 hash of every earthquake recorded worldwide in the past hour. The second one *means* something specifically; the first one means whatever you decide it means. Both are equally "random" mathematically; only one carries provenance.

**Philosophical**: the universe is the most legitimately random thing around. Atmospheric noise, quantum vacuum fluctuations, seismic activity, weather — these are unambiguously *outside* the human decision-loop. When you ask the universe to choose, you should ask something that has nothing to do with you.

---

## Why these sources?

| Source | Why |
|--------|-----|
| **NIST Randomness Beacon** | Cryptographically signed by a national-level institution; pulses archived publicly forever. The gold standard for provenance. |
| **USGS earthquakes** | Always available globally; quakes happen continuously and unpredictably. Deriving entropy from them is poetic — *the earth has thoughts about your tarot draw.* |
| **Open-Meteo weather** | Same logic; global atmospheric state, free, no API key, weatherproof. |
| **random.org** | Long-running, well-respected radio-noise service from Dublin. Pre-dates most of the others. Free for personal use. |
| **ANU Quantum** | Quantum vacuum fluctuations — the most exotic source available. Unreliable endpoint, included for completeness and demoted gracefully. |

See [The Entropy Engine](The-Entropy-Engine) for the priority order and fallback behavior.

---

## Why not just use the system's `crypto.getRandomValues`?

Sortilune *does* — as the last fallback in its chain, honestly labeled. If you see "Local system randomness (no external source reachable)" in a provenance panel, it means *every external source failed* and Sortilune fell back to your local CSPRNG to give you a value.

That is the only situation where Sortilune uses system randomness. It is never silently primary, because then the whole premise collapses.

---

## Privacy

### Does Sortilune track me?

**No.** Zero telemetry. Zero analytics. Zero crash reporting. Zero auto-update phone-home. The app makes no outbound HTTP requests other than to the five entropy source URLs (each of which is listed in [the README](https://github.com/aivrar/sortilune#credits) and in the Settings → About panel).

### Does Sortilune phone home?

No, not even once. There is no Sortilune server. There is no aivrar server. There is no Anthropic server (Sortilune was built with Claude Code, but Claude Code is a development tool, not a runtime dependency).

### Does the entropy engine leak my data to NIST/USGS/etc.?

It does send HTTP requests to those public services with no user-identifying payload — just basic HTTP requests like a browser would make to a public website. The services see your IP address (as they would for any web request) and a `User-Agent: Sortilune/1.0` header. **They do not see what you're drawing or asking.** They only see "someone made a request." The bytes they return are public data, the same bytes every other Sortilune user (and anyone with `curl`) would receive at that moment.

### Is my archive private?

Your archive is **on your local disk only**. It's plain JSON and Markdown files. Sortilune does not read it back to anyone. Whether it's private depends on your local disk's security (use OS-level encryption if you need it).

### What about NIST tracking me?

NIST publishes their beacon pulses publicly. Fetching one is like fetching a webpage. They log requests for service-health purposes (as any public service does); they don't have any way to correlate a request with what you're using the pulse for.

If you're truly paranoid about NIST seeing your IP, route the .exe through Tor or a VPN. The cryptography still works — the pulse value is public.

---

## Does it work offline?

Partially. The Symphony, Beacon, and the Diary's prompt-draw all require live network access (Symphony for USGS/Open-Meteo polling; Beacon mandatorily requires NIST; Diary's prompt-draw needs NIST). Everything else falls through to the system fallback gracefully.

Concretely:

| Chamber | Offline behavior |
|---------|------------------|
| **Oracle** | Works (falls through to system) — provenance labels honestly |
| **Decider** | Works in *Casual* mode (falls through); *High stakes* fails honestly |
| **Diary** | Cannot draw new prompts offline (NIST required); existing entries are still readable/editable |
| **Constraint** | Works (falls through to system) |
| **Canvas** | Works (falls through to system) |
| **Symphony** | Cannot play — needs USGS/Open-Meteo/NIST feeds |
| **Beacon** | Cannot seal — NIST required (no fallback by design) |
| **Lottery** | Works (falls through to system) |

You can always *open* the archive while offline.

---

## Do I need a NVIDIA GPU?

**No.** Sortilune is text + SVG + Web Audio synthesis. No machine learning. No image generation models. No CUDA. No nothing. It runs on any computer that runs a modern web browser.

---

## How much disk space does it take?

The .exe is 6.1 MB.

Your archive grows over time — but slowly. A typical year of moderate use (a draw or two per day, a diary entry most days, occasional saved decisions/canvas/symphony sessions) ends up around 5–20 MB of plain text. Canvas saves are the heaviest (each SVG is 5–30 KB; the JSON shares the size with an embedded illustration in Oracle saves too).

Even ten years of daily use should stay well under 1 GB.

---

## How much CPU/RAM does it use?

- **Idle**: ≈1% CPU, ≈30 MB RAM.
- **During Symphony playback**: ≈2–4% CPU, ≈45 MB RAM.
- **Canvas generation**: brief spike to ~10% CPU for 1 second per generate.

The starfield background renders at ~3 FPS, paused when the window isn't focused. <1% CPU at idle was the design target.

---

## Why is the Beacon so slow sometimes?

NIST's `/pulse/last` endpoint occasionally takes several seconds to respond under load. The Beacon chamber by design does not fall back to any other source (the whole cryptographic anchor proposition would break), so if NIST is slow, sealing is slow.

If NIST is *down*, sealing fails honestly with an error message. Try again in a few seconds.

---

## Can I customize the decks / prompts / constraints?

In v1: **not from the GUI.** The decks (Tarot, I-Ching, Runes, Cosmic), the constraint libraries (5 categories), the diary prompts (206), and the diary word list (658) are all baked into the .exe as JSON files.

In a future version: yes, this is a planned feature.

In the meantime: all the libraries are MIT-licensed plain JSON in the repository at [`src/chambers/`](https://github.com/aivrar/sortilune/tree/main/src/chambers). Fork the repo, edit the JSON, rebuild — see [Building from Source](Building-from-Source).

---

## Can I add my own entropy source?

Yes — see [Building from Source — Adding a new entropy source](Building-from-Source#adding-a-new-entropy-source). It's three small steps: write a new source adapter (one file, ~50 lines), register it, add its URL to the Tauri HTTP scope.

---

## Why not a web version?

Tauri lets us:
- Bypass CORS on the entropy source requests (browsers would block several of these).
- Write to plain files on disk (browser apps would have to use IndexedDB or similar).
- Ship as one .exe (browser apps require a deployment, an account, an ongoing service).
- Stay entirely offline (browser apps depend on a server).

The whole point of Sortilune — "live forever in plain readable files," "the universe and your machine, nothing else" — depends on it being a native app.

---

## Is it open source?

Yes — [MIT-licensed](https://github.com/aivrar/sortilune/blob/main/LICENSE). The card libraries, prompt lists, and constraint sets are also MIT and explicitly remix-friendly.

The *data* served by NIST, USGS, NOAA/Open-Meteo, random.org, and ANU is governed by each provider's terms — Sortilune fetches and reports their data, but does not relicense it. (Most are public-domain or CC BY 4.0.)

---

## How was Sortilune built?

Primarily with [Claude Code](https://claude.ai/claude-code) — Anthropic's coding agent. The 8-phase build, the entropy engine, the content libraries, this very wiki — drafted, iterated, and polished in conversation with the agent. See [CREDITS.md](https://github.com/aivrar/sortilune/blob/main/CREDITS.md).

---

## Why "moon-cast lots"?

*Sortilune* = the Latin *sortilegium* (divination by drawing lots) + *luna* (moon).

In the classical sense, *sortilege* is divination by drawing or throwing objects — lots, dice, stones, bones — and reading the result. Sortilune extends the practice: the lots are still drawn, but they're drawn by the universe itself. The moon is the visible cosmic constant, the original wall-clock, the named patron of contemplative night work.

---

## Related

- [Home](Home)
- [Installation](Installation)
- [The Entropy Engine](The-Entropy-Engine)
- [CREDITS.md](https://github.com/aivrar/sortilune/blob/main/CREDITS.md)
