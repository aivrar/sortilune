# Proportional completion scope for Phases 7–12

- Decided: 2026-07-13
- Product: trusted, single-user, portable Windows application
- Authority: the roadmap proportionality amendment plus the user's direction to finish without enterprise-grade security or unnecessary machinery

The original Phase 7–12 task lists remain useful design research, but they are not the implementation contract after this decision. The replacement slices below preserve useful visible outcomes while removing work aimed at adversarial organizers, hosted systems, enterprise deployment, or formal multi-platform certification.

## Phase 7 — portable result receipts

**Keep:** export an Archive result or Project summary as readable JSON; include its complete local snapshot, source notes, limitations, and a deterministic integrity value; import or paste a receipt into Beacon and show valid, changed, unsupported, and malformed states.

**Simplify:** use one small receipt schema and Sortilune canonical JSON v1; support all normalized Archive records generically rather than building a replay engine for every chamber; use the existing WebView file picker/download behavior and clipboard fallback.

**Drop:** future-pulse invitations/finalization, organizer fairness claims, external timestamp claims, signature/certificate matrices, hostile import campaigns, and cross-platform canonicalization certification. These address adversarial sharing, which is outside this personal app's use case.

Authoritative checklist:

- [x] P7-S1 Receipt model and canonical integrity.
- [x] P7-S2 Archive and Project export.
- [x] P7-S3 Beacon file/paste verification.
- [x] P7-S4 Proportional tests and independent direct audit.

## Phase 8 — gentle creative practices

**Keep:** a local Practices workspace; a few safe creative/observation starter plans; custom activity text; eligible days, rest/skip/pause/stop controls; Today card; descriptive completion/reflection history in Archive.

**Simplify:** one readable plan document format, a deterministic day selection derived from the plan/date, and ordinary validation. Editing a plan preserves completed Archive history but does not require a generic version graph.

**Drop:** a medical/legal/financial rule engine, scientific-effect language, coercive streaks, reminder infrastructure, and exhaustive unsafe-phrase policing. The UI will clearly describe practices as optional creative prompts.

Authoritative checklist:

- [ ] P8-S1 Plan model and repository.
- [ ] P8-S2 Practices UI and starters.
- [ ] P8-S3 Today and Archive integration.
- [ ] P8-S4 Proportional tests and independent direct audit.

## Phase 9 — deterministic Symphony replay and export

**Keep:** remove unrecorded randomness; record complete score events; replay/pause/seek/speed/stop; synchronized textual focus; practical WAV and MIDI export for normal personal sessions.

**Simplify:** render bounded sessions in the WebView using pure score functions and browser-side encoders; clearly label older logs as approximate; use the existing download pattern.

**Drop:** a Rust streaming audio engine, fifteen-minute multi-platform memory certification, bit-identical PCM across every WebView, and large-session segmentation infrastructure.

Authoritative checklist:

- [ ] P9-S1 SymphonyScore and deterministic mapping.
- [ ] P9-S2 Replay controls.
- [ ] P9-S3 Bounded WAV and MIDI export.
- [ ] P9-S4 Proportional tests and independent direct audit.

## Phase 10 — desktop integration review

**Keep:** the portable Windows executable, explicit Quit through normal window behavior, command palette quick access, and predictable foreground-only operation.

**Simplify:** document command-palette actions as the application's quick-action surface.

**Drop:** tray residency, close-to-tray, autostart, global shortcuts, notifications, clipboard monitoring, secondary result windows, and macOS/Linux desktop certification. They add background behavior and dependencies without improving the core personal workflow enough to justify them.

Authoritative checklist:

- [ ] P10-S1 Confirm foreground-only Windows behavior.
- [ ] P10-S2 Document the decision and audit that no background integration was introduced.

## Phase 11 — printable journal export

**Keep:** a neutral journal model; Archive, Today, and Project adapters; selection/options preview; private-field controls; self-contained accessible UTF-8 HTML; print styling; native/browser save; Print or Save as PDF through the Windows print dialog.

**Simplify:** HTML is the durable export. PDF uses the installed Windows print-to-PDF path instead of a second renderer. A lightweight manifest records selected IDs and options without promising archival conformance.

**Drop:** a custom PDF layout engine, bundled/subset fonts, PDF/A claims, orphan/widow pagination machinery, and external conformance certification.

Authoritative checklist:

- [ ] P11-S1 Journal model and adapters.
- [ ] P11-S2 Preview and privacy options.
- [ ] P11-S3 Self-contained HTML and print/PDF path.
- [ ] P11-S4 Proportional tests and independent direct audit.

## Phase 12 — Windows release completion

**Keep:** remove dead or duplicate code touched by the expansion; validate architecture boundaries; review dependency necessity; run the proportional app-wide suite; optimized portable build and startup smoke; update README/build/privacy/network/feature/format/troubleshooting documentation; release notes and final quality matrix.

**Simplify:** one supported Windows portable artifact and one representative UI/accessibility matrix. Reuse phase evidence rather than repeating every passing test combination.

**Drop:** mandatory macOS/Linux builds, installer/uninstaller certification, full threat-model reruns, exhaustive hostile-corruption matrices, and screenshot permutations that do not exercise a distinct layout or state.

Authoritative checklist:

- [ ] P12-S1 Cleanup and architecture review.
- [ ] P12-S2 One app-wide quality gate.
- [ ] P12-S3 Windows portable build and startup.
- [ ] P12-S4 Exact documentation, release notes, and quality matrix.
- [ ] P12-S5 Final independent completion audit.

## Research basis

- [RFC 8785](https://www.rfc-editor.org/info/rfc8785/) explains canonical JSON for repeatable cryptographic operations and is informational rather than an Internet Standards Track specification. Sortilune uses a small versioned canonical form for its own local receipts and makes no signature/authenticity claim.
- [Tauri dialog documentation](https://v2.tauri.app/plugin/dialog/) confirms native open/save dialogs are available, but the existing WebView file and download pathways are sufficient for the bounded personal export flows retained here.
- The existing research record remains the source for Web Audio, MIDI, accessibility, and Tauri desktop options; this decision changes proportional implementation scope, not those references.
