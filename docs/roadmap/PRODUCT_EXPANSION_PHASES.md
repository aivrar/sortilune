# Sortilune Product Expansion Execution Plan

Status: execution paused at a clean boundary; Phases 0–11 are complete and Phase 12 has not started

Prepared: 2026-07-10

Research and decisions: [PRODUCT_EXPANSION_RESEARCH.md](PRODUCT_EXPANSION_RESEARCH.md)

Decision records use [the ADR template](../adr/0000-template.md). Phase evidence begins in [Phase 0 Baseline](../baseline/PHASE_0_BASELINE.md).

The authoritative reduced scope for remaining work is [Proportional completion scope for Phases 7–12](PROPORTIONAL_COMPLETION_SCOPE.md). Original unchecked Phase 7–12 items below are retained as historical research; their short `P*-S*` replacement slices in that document are the completion contract.

## 1. Execution contract

This plan is dependency ordered. A phase is not complete because its UI appears to work; it is complete only when its proportionate exit gate is satisfied. No later phase may bypass an incomplete persistence, reliability, determinism, accessibility, or compatibility gate that applies to the product described below.

Implementation rules:

1. Preserve the current plain-file archive and all legacy records.
2. Keep one source of truth for each domain concept.
3. Put deterministic logic in pure versioned modules with golden vectors.
4. Validate every persistence and import boundary at runtime.
5. Keep Tauri permissions least-privileged and platform-specific.
6. Do not relax CSP.
7. Do not add a framework rewrite to a feature phase.
8. Do not make security, timestamp, fairness, replay, accessibility, or archival claims before their tests pass.
9. Update the research record when evidence changes a decision.
10. Produce a reviewable, green commit or pull request at each phase boundary.

### Product scope and proportionality amendment (2026-07-13)

Sortilune is a polished personal Windows application, not a hosted service or an enterprise security product. It is operated by one trusted local user, calls documented trusted APIs, and reads local files the user intentionally selects. There are no accounts, shared database, untrusted tenants, server endpoints, or expected hostile operators. The primary release artifact is the portable Windows build.

This scope changes implementation depth, not the approved user-facing phase order or feature set. Before coding each remaining phase, its implementation map must classify requirements as **keep**, **simplify**, or **drop**:

- **Keep** work that directly improves usefulness, visual quality, accessibility, predictable behavior, ordinary error recovery, or protection from accidental data loss.
- **Simplify** work whose user-facing outcome is valuable but whose planned architecture, formal proof, version machinery, test matrix, or dependency cost is disproportionate.
- **Drop** attacker-oriented hardening, enterprise policy systems, formal cryptographic claims, and mandatory non-Windows certification unless current evidence shows they are necessary for the feature to work.

The following remain non-negotiable ordinary reliability: API timeouts and unavailable states, expected response-shape validation, malformed or accidentally oversized file handling, atomic replacement of important local data, migration compatibility, cleanup after cancelled writes, safe text rendering, and preservation of Archive history. These safeguards address normal failures, not a presumed attacker.

Scope reviews are evidence-led and happen phase by phase. A core visible feature may not be silently removed: any material user-facing reduction requires explicit user direction. Engineering-only simplifications are recorded with their rationale and may proceed autonomously. Tests must be proportional to realistic local use and the changed code; passing tests are followed by the required independent direct source audit.

## 2. Phase dependency map

| Phase | Depends on | Unlocks |
|---|---|---|
| 0. Baseline and guardrails | current audited tree | safe execution |
| 1. Domain, storage, types, tests | Phase 0 | every new feature |
| 2. Shell and visual system | Phase 1 | scalable navigation and consistent UI |
| 3. Today | Phases 1–2 | daily use and daily-linked projects |
| 4. Archive v2 | Phases 1–3 | rich memory, annotations, relationships |
| 5. Custom packs | Phases 1–4 | user content and portable content references |
| 6. Projects | Phases 1–5 | multi-chamber workflows |
| 7. Ceremony packets | Phases 1–6 | reproducible sharing and scheduled draws |
| 8. Personal practices | Phases 1–4 | safe reproducible schedules |
| 9. Symphony replay/export | Phases 1, 4, 6 | deterministic audio workflows |
| 10. Desktop integration | Phases 2–9 | tray and quick actions |
| 11. Journal export | Phases 4–9 | designed HTML/PDF output |
| 12. Release hardening | all prior phases | 10/10 release candidate |

Phases 8 and 9 may run in either order after their dependencies, but each still receives its own phase gate.

## 3. Definition of 10/10 complete

The finished expansion is rated complete only if all ten dimensions pass:

1. **Functional completeness:** every approved use case has its full happy path, cancellation path, empty state, failure state, recovery path, and documentation.
2. **Correctness and determinism:** all versioned deterministic features reproduce from golden vectors; fallback and non-deterministic states are labeled.
3. **Data durability:** legacy and new files survive migration, interruption, corruption tests, external edits, and index deletion without data loss.
4. **Local reliability and privacy:** intentionally selected imports fail safely when malformed, writes do not accidentally corrupt user data, trusted API failures are clear, network use is disclosed, and no telemetry exists.
5. **Accessibility:** critical workflows are keyboard-complete, labels are meaningful, contrast and focus are readable, and common reduced-motion and text-scaling needs work in the Windows app.
6. **Visual quality:** the shell and all feature states are coherent at supported sizes and themes; each chamber is distinct without sacrificing readability.
7. **Performance:** agreed startup, navigation, Archive, search, generation, replay, and export budgets pass on reference systems.
8. **Windows desktop quality:** the portable Windows build passes and desktop integrations are predictable, opt-in where appropriate, and cleanly recoverable.
9. **Test and operational quality:** proportional unit, integration, renderer, Rust, build, and practical Windows smoke gates are green for the behavior changed in each phase.
10. **Documentation and honesty:** schemas, user docs, developer docs, migration notes, credits, limitations, and screenshots match the release exactly.

## 4. Phase 0 — Baseline, safety net, and measurable targets

Objective: freeze a trustworthy starting point before changing architecture.

### Tasks

- [x] P0-01 Confirm the audited changes are reviewed and intentionally committed on a feature branch; do not mix unrelated user work.
- [x] P0-02 Record exact dependency versions, Rust toolchain, Node version, platform build prerequisites, and license inventory.
- [x] P0-03 Capture fresh screenshots for every current chamber state, all themes, Archive, and Settings from the audited build.
- [x] P0-04 Record cold start, warm start, idle memory, release size, frontend size, and first chamber navigation measurements on the Windows reference machine.
- [x] P0-05 Add representative legacy archive fixtures for every current chamber, including corrupted, truncated, unknown-field, duplicate-ID, paired Canvas, and Diary Markdown cases.
- [x] P0-06 Generate synthetic archive fixtures at 100, 1,000, and 10,000 records without using production user data.
- [x] P0-07 Add a decision-log template under docs/adr and link it from both roadmap documents.
- [x] P0-08 Define supported viewport matrix: minimum window, compact, standard, wide, 100/125/150/200 percent scaling.
- [x] P0-09 Define supported OS CI matrix and which checks are blocking on Windows, macOS, and Linux.
- [x] P0-10 Back up a fixture archive and prove a current release can still read it after restore.

### Verification

- [x] Existing npm tests, lint, build, audit, Rust format/check/clippy/test, release build, and startup smoke remain green.
- [x] Baseline measurements and screenshots are committed as reference artifacts.
- [x] Fixtures contain no secrets or personal journal content.

### Exit gate

Phase 0 is complete only when the baseline can be reproduced by another developer from the repository documentation.

## 5. Phase 1 — Versioned domain, storage, TypeScript, and test foundation

Objective: create the shared contracts every later feature depends on without changing existing user workflows.

### Tasks: type and validation foundation

- [x] P1-01 Add TypeScript with strict settings, bundler module resolution, allowJs for migration, and a separate typecheck script.
- [x] P1-02 Add schema source directories and JSON Schema Draft 2020-12 definitions for Provenance, ArchiveRecord, Relation, AssetReference, and settings v2.
- [x] P1-03 Add build-time Ajv standalone-validator generation; generated validators must run without unsafe-eval.
- [x] P1-04 Add schema linting and valid/invalid fixture tests.
- [x] P1-05 Define stable ID, RFC 3339 timestamp, source reference, pack reference, and algorithm reference types.
- [x] P1-06 Normalize imported text to NFC only at documented boundaries; preserve existing stored user text byte-for-byte.

### Tasks: ArchiveRepository

- [x] P1-07 Introduce ArchiveRepository and remove path construction from chamber UI code.
- [x] P1-08 Implement read adapters for all current JSON record shapes and Diary Markdown.
- [x] P1-09 Add schema/version fields to every new write while leaving legacy files untouched.
- [x] P1-10 Give every normalized record a stable ID, chamber, type, created_at, summary, payload, provenance array, relations array, and asset list.
- [x] P1-11 Make malformed records visible as recoverable Archive errors without mutating or deleting the files.
- [x] P1-12 Replace Oracle’s embedded illustration markup with an asset reference for new records while preserving legacy decoding.
- [x] P1-13 Add a Rust transactional batch-write command for Canvas and other multi-file writes: stage all files, sync, commit all, and clean up on failure.
- [x] P1-14 Add startup cleanup for abandoned application-generated temporary files only.

### Tasks: state and route readiness

- [x] P1-15 Add versioned settings/state migration instead of a fixed unversioned localStorage shape.
- [x] P1-16 Introduce a RouteRegistry capable of chambers, workspaces, Archive, and nested destinations while preserving the current route behavior.
- [x] P1-17 Convert main, state, navigation, filesystem/repository, entropy contracts, and provenance contracts to strict TypeScript.

### Tasks: security and tests

- [x] P1-18 Generate explicit allow/deny permissions for application Rust commands and enable only required commands for the main window.
- [x] P1-19 Add size, path, extension, malformed UTF-8, duplicate-key, depth, and interruption tests for every persistence command.
- [x] P1-20 Add Tauri IPC mocks for renderer integration tests.
- [x] P1-21 Add WebDriverIO renderer mode for fast UI integration tests.
- [x] P1-22 Add the embedded Tauri desktop WebDriver setup behind debug/test-only configuration.
- [x] P1-23 Add dependency license and binary-size reporting to CI.
- [x] P1-24 Benchmark the 10,000-record Archive fixture and record the index decision:
  - choose compact JSON/in-memory indexing if all research-document gates pass;
  - otherwise implement a Rust-owned disposable SQLite FTS5 cache with no generic webview SQL execution permission.

### Verification

- [x] Every legacy fixture normalizes to a valid ArchiveRecord.
- [x] New record round-trips are byte-stable where canonical output is required.
- [x] Canvas batch failure tests never leave one committed sibling without the other.
- [x] Deleting the derived index cannot delete or alter source files.
- [x] Existing screenshots remain visually equivalent except intentional error reporting.
- [x] Typecheck, all test tiers, and release build pass.

### Exit gate

No Phase 2 work starts until all existing chambers save and reload through ArchiveRepository and the legacy fixture suite is green.

## 6. Phase 2 — Adaptive shell, visual system, provenance disclosure, and chamber identity

Objective: deliver the visual and navigational redesign on the new foundation before adding major destinations.

### Tasks: shell and navigation

- [x] P2-01 Implement the adaptive left rail and group model defined in the research record.
- [x] P2-02 Preserve last destination and restore focus correctly after navigation.
- [x] P2-03 Implement compact/wide rail states and persist the user’s explicit preference.
- [x] P2-04 Add the accessible CommandOrControl+K command palette with navigation, common actions, recent destinations, and no hidden destructive actions.
- [x] P2-05 Follow combobox/listbox keyboard behavior, announce result counts, restore focus on close, and close on Escape.
- [x] P2-06 Add a consistent page header, result-stage layout, sticky action bar where appropriate, and content scroll boundaries.
- [x] P2-07 Reorganize Settings into Appearance, Sources, Archive, Packs, Desktop, Accessibility, and About sections.

### Tasks: design system

- [x] P2-08 Refactor tokens into foundation, semantic, theme, and chamber-scoped layers.
- [x] P2-09 Add shared typed UI primitives: ResultStage, ActionBar, SourceBadge, ProvenanceDisclosure, Dialog, MenuButton, Toolbar, FieldGroup, EmptyState, ErrorState, Skeleton, and ToastRegion.
- [x] P2-10 Set 12 px caption and 14 px body minimums and eliminate illegibly faint text.
- [x] P2-11 Define consistent 8/12/16/24/32 spacing relationships and reduce unnecessary nested panels.
- [x] P2-12 Add robust focus styles that remain visible over the starfield and generated artwork.
- [x] P2-13 Support reduced motion, reduced transparency, increased contrast, forced colors, and 200% text scaling.

### Tasks: provenance and chamber treatments

- [x] P2-14 Replace default expanded provenance blocks with SourceBadge plus ProvenanceDisclosure.
- [x] P2-15 The summary badge shows source, important pulse/event identifier, fetched state, verification state, and an accessible details affordance.
- [x] P2-16 Give each chamber scoped accent, motif, result treatment, and motion vocabulary as documented in research.
- [x] P2-17 Make post-action results the primary focal point and visually recede configuration without losing it.
- [x] P2-18 Standardize Save, Export, Repeat, Clear, Back, and Details placement and wording.
- [x] P2-19 Refresh all three themes; chamber identity must not depend on hue alone.

### Review checkpoints

- [x] P2-20 Produce coded review states for Today shell placeholder, Oracle result, Decider receipt, Diary editing, Symphony live state, and Archive.
- [x] P2-21 Obtain explicit visual approval on the shell, one contemplative chamber, one data-heavy chamber, and compact mode before rolling the treatment through every chamber. Approval received 2026-07-13.

### Verification

- [x] Keyboard-only navigation reaches every destination and action.
- [x] Automated accessibility checks report no serious/critical issue.
- [x] Manual focus, screen-reader name/role/value, reduced motion, forced colors, and 200% zoom checks are recorded.
- [x] Screenshot regression matrix covers themes, widths, empty/loading/error/result states.
- [x] No chamber loses functionality or provenance data.
- [x] Frontend size and startup remain within their recorded blocking budgets (frontend budget evolution: ADR 0003).

### Exit gate

Phase 2 is complete only when every existing chamber uses the shared result/action/provenance primitives and no legacy top-tab implementation remains.

## 7. Phase 3 — Today and the daily constellation

Objective: make Today the stable recurring entry point that composes existing capabilities.

### Tasks: deterministic daily domain

- [x] P3-01 Add a NIST pulse-by-time/next adapter with timeout, bounded decoding, supported-version/cipher-suite checks, strict source semantics, and recorded request timestamp.
- [x] P3-02 Implement HKDF-SHA-256 derivation with versioned info labels and RFC 5869 test vectors.
- [x] P3-03 Define DailyRecord schema and algorithm registry.
- [x] P3-04 Derive independent streams for Oracle card, Constraint, Diary prompt/word/number/color/direction, Canvas miniature, and Symphony motif.
- [x] P3-05 Add golden vectors covering multiple dates, time zones, DST transitions, and Unicode locale settings.
- [x] P3-06 Ensure locale formatting never changes deterministic IDs or selections.
- [x] P3-07 Reject a time/next response outside `[requested local midnight, next local midnight)`; expose no-pulse-for-day instead of borrowing a later day's pulse.
- [x] P3-08 Implement versioned NISTIR 8213 output-value, certificate-digest, and pulse-signature verification with official pulse/certificate fixtures; cache public certificates by digest for offline verification.
- [x] P3-09 Model schema validation, output hash, signature, live refetch, and optional adjacent-chain-link checks as independent verification states.

### Tasks: Today experience

- [x] P3-10 Add Today as the default destination for new installations; preserve the current chamber for upgraded installations until the user chooses Today.
- [x] P3-11 Build loading, NIST unavailable, existing day, new day, local fallback, alternate edition, and corrupted-record states.
- [x] P3-12 Present the daily constellation as one composition rather than six unrelated cards.
- [x] P3-13 Add Open in chamber actions that pass explicit derived input and DailyRecord relation through route context.
- [x] P3-14 Archive the DailyRecord once; do not create separate chamber records until the user acts in those chambers.
- [x] P3-15 Link resulting chamber records back to the DailyRecord and project if present.
- [x] P3-16 Add evening reflection entry point without streak pressure or shame language.
- [x] P3-17 Add shareable/exportable Today receipt data, but defer final document export rendering to Phase 11.

### Verification

- [x] The same DailyRecord input reproduces the same outputs across app restarts and supported OSes.
- [x] Reopening a day never consumes new entropy or mutates the first edition.
- [x] Strict NIST failure never silently creates a system-random day.
- [x] Unsupported formats, out-of-day pulses, certificate mismatches, invalid signatures, and changed refetch responses each fail closed with distinct diagnostics.
- [x] A cryptographically verified cached record remains verifiable offline while live-refetch state becomes unknown, never falsely failed or verified.
- [x] Local fallback is visually and structurally distinct.
- [x] A future algorithm version can coexist with and replay v1.
- [x] All Today flows pass keyboard, screen-reader, offline, timeout, and corruption tests.

### Exit gate

Today is complete when a user can generate, close, reopen, navigate into a derived chamber action, and trace every resulting archive relation without ambiguity.

## 8. Phase 4 — Archive v2: memory, search, relationships, and annotations

Objective: turn the Archive into the durable memory of the application while preserving plain files.

### Tasks: index and observation

- [x] P4-01 Implement the Phase 1 index decision and keep it disposable.
- [x] P4-02 Add incremental invalidation through filesystem watch where supported and a manual rebuild command everywhere.
- [x] P4-03 Detect new, changed, removed, malformed, and restored files without a full UI reset.
- [x] P4-04 Expose index health, last rebuild, error count, and rebuild action in Settings.

### Tasks: annotations and relationships

- [x] P4-05 Add atomic AnnotationStore for tags, favorites, collections, hidden status, and user titles.
- [x] P4-06 Never modify a historical source record solely to annotate it.
- [x] P4-07 Render DailyRecord, project, reroll, scheduled ceremony, and source-result relations as navigable linked history.
- [x] P4-08 Handle dangling relations and missing assets explicitly.

### Tasks: views

- [x] P4-09 Add Timeline, Calendar, Gallery, and Collections views.
- [x] P4-10 Add full-text search across summaries, questions, user-authorized Diary body, tags, project names, and safe payload fields.
- [x] P4-11 Add filter chips for chamber, type, source, date, pack, project, favorite, and error state.
- [x] P4-12 Add deterministic thumbnail generation for Oracle, Canvas, Today, Lottery receipts, and other visual records.
- [x] P4-13 Add On this day resurfacing with an explicit disable setting.
- [x] P4-14 Add multi-select and an export-selection handoff for Phase 11.
- [x] P4-15 Retain Open folder, Reload/Rebuild, and raw payload inspection.

### Verification

- [x] 10,000-record cold, warm, query, and incremental-update performance gates pass.
- [x] Search never leaks hidden Diary body when body search is disabled.
- [x] Deleting cache preserves annotations and source records.
- [x] External edits appear without restarting and do not overwrite in-app annotations.
- [x] Gallery works with missing or corrupted thumbnails.
- [x] Calendar and relation navigation are fully keyboard accessible.

### Exit gate

Archive v2 is complete when every legacy/new record is discoverable, inspectable, annotatable, and relation-aware, and a destroyed cache can be rebuilt with no user-data loss.

## 9. Phase 5 — Custom pack format, Pack Manager, and content registry

Objective: let users safely extend content without allowing executable plugins.

### Tasks: format and import boundary

- [x] P5-01 Finalize common Pack and type-specific payload schemas.
- [x] P5-02 Publish valid example packs and invalid fixture packs for every supported kind.
- [x] P5-03 Add a dedicated Rust import command that reads only the dialog-selected file, enforces the 5 MB limit before parsing, rejects duplicate JSON keys, enforces depth, and returns structured validation errors.
- [x] P5-04 Normalize imported strings to NFC, generate storage paths, and compute SHA-256 digest.
- [x] P5-05 Enforce pack ID, SemVer version, attribution, SPDX/custom license declaration, unique item IDs, and type-specific limits.
- [x] P5-06 Add representative malformed, oversized, deeply nested, duplicate-key, Unicode-collision, and unsupported-field fixtures. Existing cheap adversarial regression fixtures may remain, but expanding an attacker-oriented corpus is out of scope.

### Tasks: repository and UI

- [x] P5-07 Implement PackRepository with install, update, side-by-side version, enable, disable, uninstall, and integrity recheck.
- [x] P5-08 Build Pack Manager states for installed, update available from local file, invalid, disabled, missing dependency, and in-use historical version.
- [x] P5-09 Refactor built-in decks/libraries behind the same read-only ContentRegistry contract.
- [x] P5-10 Add custom Oracle decks using safe generated illustrations.
- [x] P5-11 Add custom Constraint libraries, Diary prompts/words, Lottery presets, and Canvas palettes.
- [x] P5-12 Pin pack ID/version/digest and selected content snapshot in every result.
- [x] P5-13 Let users export a starter pack from eligible custom lists/presets without creating an arbitrary pack editor.
- [x] P5-14 Add pack authoring and licensing documentation.

### Verification

- [x] No pack content is inserted with innerHTML or interpreted as HTML/CSS/URL/code.
- [x] Installing, updating, disabling, or uninstalling a pack cannot alter an archived result.
- [x] Broken packs fail before storage and leave no partial registry entry.
- [x] Pack actions work offline and make no network request.
- [x] Every pack kind passes round-trip and representative malformed-file tests.

### Exit gate

Pack support is complete when a clean installation can import each example, use it, archive a pinned result, update/uninstall it, and still reproduce/inspect the archived result.

## 10. Phase 6 — Creative Projects and multi-chamber workflows

Objective: make chamber combinations a coherent, resumable creative tool.

### Tasks: project domain

- [x] P6-01 Define one Project v1 schema with explicit ProjectStep, ProjectTemplate, and ProjectRecordReference definitions and matching domain types.
- [x] P6-02 Implement atomic ProjectRepository under app data projects/.
- [x] P6-03 Add create, rename, duplicate, archive/close, delete, and resume behavior.
- [x] P6-04 Deleting a project must retain archive records and offer a clear summary of what remains.
- [x] P6-05 Add built-in Creative session, Decision reflection, and Daily constellation templates.

### Tasks: chamber integration

- [x] P6-06 Add explicit ProjectContext to application route/context services.
- [x] P6-07 Let compatible chamber controllers accept explicit project/derived route context and return normalized result references without hidden globals.
- [x] P6-08 Complete a project step only after its archive record exists and its project reference commits; preserve and reconcile the Archive result if the second write fails.
- [x] P6-09 Add previous/next step, skip, revisit, notes, and completion summary.
- [x] P6-10 Display project context without obscuring the chamber’s core result.
- [x] P6-11 Add project timeline/relationship rendering to Archive.
- [x] P6-12 Pin a complete template snapshot at creation so template changes do not rewrite active projects; no migration engine is required for v1.

### Verification

- [x] Every template can be interrupted after each step and resumed after restart.
- [x] Write failures cannot mark a step complete without its result reference.
- [x] Project deletion is non-cascading.
- [x] Today-derived project steps preserve both DailyRecord and Project relations.
- [x] Project navigation is keyboard-complete and handles a missing pack or record.

### Exit gate

Projects are complete when all built-in templates can be completed, resumed, inspected in Archive, and exported through the Phase 11 handoff model without hidden state.

## 11. Phase 7 — Reproducible immediate and scheduled ceremony packets

> **Superseded scope:** implement P7-S1 through P7-S4 from the proportional completion scope. Scheduled/adversarial ceremony machinery below is retained for design history and is not an active requirement.

Objective: provide honest, independently verifiable manual sharing without accounts or cloud infrastructure.

### Tasks: canonical packet engine

- [ ] P7-01 Implement or adopt an RFC 8785 canonicalizer and run official vectors plus negative-zero/Unicode edge tests.
- [ ] P7-02 Define CeremonyPacket v1, Invitation v1, Finalization v1, and VerificationResult schemas.
- [ ] P7-03 Add algorithm registry and preserve v1 verifier/replay code.
- [ ] P7-04 Hash canonical packet content excluding the integrity field with SHA-256.
- [ ] P7-05 Include exact source material, normalized inputs, content snapshots, algorithm references, result, relations, and limitations.
- [ ] P7-06 Apply strict file, object, list, string, and depth limits.

### Tasks: immediate packets

- [ ] P7-07 Support Oracle, Decider, Constraint, Lottery, Today, Project summary, and Canvas parameter/result packets where meaningful.
- [ ] P7-08 Export through a native save dialog and import through a dedicated Rust command.
- [ ] P7-09 Build Verify packet UI showing schema validity, packet checksum, source output hash, source signature/certificate, live refetch, optional chain link, replay match, pack match/snapshot use, and caveats separately.

### Tasks: scheduled packets

- [ ] P7-10 Create a future target time and canonical input commitment before the pulse.
- [ ] P7-11 Prevent finalization until the target pulse exists.
- [ ] P7-12 Retrieve the documented next pulse for the committed timestamp and record it exactly.
- [ ] P7-13 Verify retained invitation hash, unchanged inputs, target pulse day/time semantics, NIST output/signature/certificate, and deterministic result.
- [ ] P7-14 Explain that a retained invitation detects input changes but is not an external timestamp or organizer signature.

### Verification

- [ ] Official canonicalization vectors and project packet golden vectors pass on all OSes.
- [ ] A one-byte input mutation fails integrity/replay verification.
- [ ] Unknown future algorithm versions are reported as unsupported, not invalid.
- [ ] Missing packs use embedded safe snapshots or report an explicit dependency.
- [ ] Malformed/oversized packets never partially persist.
- [ ] Verification works offline when all required source data is embedded.

### Exit gate

Ceremony packets are complete when two clean installations can exchange an invitation/finalization, independently reproduce the result, detect a modified input, and see accurate non-authenticity/non-timestamp caveats.

## 12. Phase 8 — Randomized personal practices

> **Superseded scope:** implement P8-S1 through P8-S4 from the proportional completion scope. The original safety-policy and reminder depth below is retained for design history.

Objective: support safe, transparent personal variation without medical claims or coercive habit mechanics.

### Tasks

- [ ] P8-01 Define PracticePlan, PracticeActivity, PracticeAssignment, exclusion, completion, skip, and reflection schemas.
- [ ] P8-02 Add safety categories and hard exclusions for medical, dosage, driving, legal, financial, dangerous, deprivation, or emergency actions.
- [ ] P8-03 Build a plan editor for safe activities, eligible dates/times, rest days, maximum frequency, and optional prompts.
- [ ] P8-04 Generate the schedule from a recorded source/derivation version and keep it reproducible.
- [ ] P8-05 Allow skip, replace, pause, and stop without penalty language.
- [ ] P8-06 Store descriptive completion/reflection history only; do not infer causality, health impact, or treatment effect.
- [ ] P8-07 Integrate assignments into Today and Archive.
- [ ] P8-08 Add optional reminder intent for Phase 10 notification delivery.
- [ ] P8-09 Add starter templates limited to creative practice, observation, route/activity variety, reading/listening, and screen breaks.

### Verification

- [ ] Unsafe category fixtures are rejected.
- [ ] Same plan/source/version produces the same schedule.
- [ ] Editing a plan creates a new version and does not rewrite prior assignments.
- [ ] All skip/stop flows are obvious and do not use streak loss, guilt, or urgency.
- [ ] No screen or documentation makes a scientific/medical efficacy claim.

### Exit gate

Practices are complete when a user can create, generate, pause, complete, reflect, and inspect a safe schedule with reproducible provenance and no coercive behavior.

## 13. Phase 9 — Deterministic Symphony replay, WAV, and MIDI

> **Superseded scope:** implement P9-S1 through P9-S4 from the proportional completion scope. The original cross-platform renderer and long-session certification depth below is retained for design history.

Objective: make the current replay promise true and provide interoperable exports.

### Tasks: score model

- [ ] P9-01 Define SymphonyScore and versioned mapping schemas.
- [ ] P9-02 Extract event-to-musical-parameter mapping into pure functions.
- [ ] P9-03 Remove Math.random and record/derive every detune and modulation value.
- [ ] P9-04 Log source event IDs and complete musical parameters, not only prose.
- [ ] P9-05 Convert legacy session logs into best-effort non-exact scores explicitly labeled legacy.

### Tasks: replay

- [ ] P9-06 Make live Engine consume SymphonyScore events.
- [ ] P9-07 Add replay, pause, seek, speed, event focus, and stop controls.
- [ ] P9-08 Keep map animation synchronized to score-relative time.
- [ ] P9-09 Version synthesis mapping and retain v1 replay support.

### Tasks: export

- [ ] P9-10 Benchmark OfflineAudioContext at one, five, and fifteen minutes on WebView2, WKWebView, and WebKitGTK.
- [ ] P9-11 Select OfflineAudioContext only if the research memory/fidelity threshold passes; otherwise implement the planned streaming Rust PCM renderer.
- [ ] P9-12 Encode standards-compliant PCM WAV with metadata and deterministic segment naming.
- [ ] P9-13 Split long sessions only at documented score boundaries and write an ExportManifest.
- [ ] P9-14 Export Standard MIDI File type 1 with separate tracks and metadata events.
- [ ] P9-15 Add native save dialogs and explicit progress/cancellation/failure cleanup.

### Verification

- [ ] Golden scores reproduce identical event parameters on every platform.
- [ ] WAV headers, duration, channel count, sample rate, clipping ceiling, and PCM digest tests pass.
- [ ] MIDI files open in at least two independent MIDI applications and pass parser tests.
- [ ] Export cancellation leaves no partial final file.
- [ ] A legacy log never displays an exact-replay badge.
- [ ] Audio resources close on stop/unmount and repeated exports do not leak contexts or memory.

### Exit gate

Symphony is complete when a saved current-version session replays in sync with its map, exports valid WAV/MIDI, and reproduces its documented score contract.

## 14. Phase 10 — Tray, quick actions, notifications, shortcuts, and window behavior

> **Superseded scope:** implement P10-S1 and P10-S2 from the proportional completion scope. Background tray/autostart/notification machinery below is intentionally retired for this foreground-only portable app.

Objective: make Sortilune useful throughout the day without surprising background behavior.

### Tasks: desktop foundation

- [ ] P10-01 Add official Tauri tray, single-instance, window-state, global-shortcut, notification, clipboard-manager, dialog, and autostart integrations only as required.
- [ ] P10-02 Put desktop-only code behind platform configuration and least-privilege capabilities.
- [ ] P10-03 Add separate settings for tray, close-to-tray, autostart, global shortcut, and reminders; all default off.
- [ ] P10-04 Single-instance launches focus the current window and safely forward a known command ID only.
- [ ] P10-05 Preserve explicit Quit even when close-to-tray is enabled.

### Tasks: quick actions

- [ ] P10-06 Add tray actions: Open Sortilune, Today, Flip coin, Draw constraint, Pick clipboard lines, and Quit.
- [ ] P10-07 Route tray actions through the same typed domain services as chamber actions.
- [ ] P10-08 Read clipboard text only after Pick clipboard lines and enforce existing list limits.
- [ ] P10-09 Show a compact result window or focus the main window according to the user setting; do not create an over-privileged secondary webview.
- [ ] P10-10 Register CommandOrControl+Shift+L or a user-selected non-conflicting shortcut only after opt-in; handle registration failure visibly.
- [ ] P10-11 Request notification permission only when reminders are enabled.
- [ ] P10-12 Schedule Today/practice reminders with privacy-safe text and no journal content on the lock screen.
- [ ] P10-13 Ensure tray presence alone performs no network polling.

### Verification

- [ ] Default fresh install creates no tray, shortcut, autostart, or notification permission request.
- [ ] Opt-in/out state matches OS state after restart.
- [ ] Quit always terminates Symphony, timers, tray, and background processes.
- [ ] Clipboard denial/empty/oversized states are safe.
- [ ] Shortcut conflicts are recoverable.
- [ ] Windows, macOS, and Linux behavior is documented and smoke-tested.

### Exit gate

Desktop integration is complete when every background capability is explicit, reversible, least-privileged, and has a visible failure/recovery path.

## 15. Phase 11 — Designed Archive, Today, and Project journal export

> **Superseded scope:** implement P11-S1 through P11-S4 from the proportional completion scope. Windows print-to-PDF replaces the original custom PDF renderer.

Objective: create trustworthy, portable, beautiful documents from user-selected records.

### Tasks: neutral document model

- [ ] P11-01 Define JournalDocument, Section, TextRun, ImageBlock, Link, PageBreak, and ExportManifest schemas.
- [ ] P11-02 Convert selected Archive records, Today records, and Projects into JournalDocument through type-specific adapters.
- [ ] P11-03 Add export preview and controls for date range, order, cover, theme, Diary body, provenance summary/full, tags, and private-field exclusion.
- [ ] P11-04 Escape all user and pack content before rendering.

### Tasks: HTML

- [ ] P11-05 Generate one self-contained UTF-8 HTML file with embedded CSS and approved embedded raster/vector assets.
- [ ] P11-06 Add print CSS, semantic headings, landmarks, alt text, source links, and page-break hints.
- [ ] P11-07 Make exported HTML work offline with scripting disabled.

### Tasks: PDF

- [ ] P11-08 Add an explicitly laid-out PDF renderer; do not use experimental HTML-to-PDF conversion.
- [ ] P11-09 Bundle and subset an OFL-compatible Unicode font and mono companion; update credits and binary budget.
- [ ] P11-10 Implement cover, table of contents, headers/footers, page numbers, readable provenance appendix, image captions, links, and sensible orphan/widow handling.
- [ ] P11-11 Do not claim PDF/A unless an external conformance validation gate is later added and passed.

### Tasks: output durability

- [ ] P11-12 Use native save dialogs and atomic writes outside app data through a dedicated one-shot export command.
- [ ] P11-13 Write an ExportManifest containing record IDs, source digests, options, renderer version, and output digest.
- [ ] P11-14 Clean temporary files on cancel/failure.

### Verification

- [ ] HTML passes offline opening, semantic structure, no-network, escaping, print preview, and accessibility checks.
- [ ] PDF passes parser validation, extractable Unicode text, page/link/image/metadata tests, and opens in platform PDF viewers.
- [ ] Private-field exclusions are honored in both formats.
- [ ] Same JournalDocument and renderer version produce stable structural output; timestamps are isolated in manifest metadata.
- [ ] Large export fixtures remain within the memory/time budget and expose progress.

### Exit gate

Export is complete when a user can preview and export the same selection to offline HTML and readable PDF, verify the manifest, and cancel safely without leaking excluded content.

## 16. Phase 12 — Full-system hardening and release candidate

> **Superseded scope:** implement P12-S1 through P12-S5 from the proportional completion scope. Windows portable release evidence replaces the original enterprise/cross-platform matrix.

Objective: remove transitional debt and prove the complete product at release quality.

### Tasks: code completion

- [ ] P12-01 Finish strict TypeScript conversion for all runtime source modules.
- [ ] P12-02 Remove legacy UI components, duplicate provenance rendering, direct chamber archive writes, dead CSS, unused schemas, and temporary feature flags.
- [ ] P12-03 Run architecture-boundary checks so UI cannot import Rust path details or untrusted parsers directly.
- [ ] P12-04 Review every dependency for current version, license, maintenance, advisories, platform support, size, and necessity.
- [ ] P12-05 Re-run threat modeling for imports, packets, exports, tray/clipboard, Tauri IPC, filesystem watchers, and generated documents.

### Tasks: complete QA

- [ ] P12-06 Run all deterministic golden vectors on Windows, macOS, and Linux.
- [ ] P12-07 Run all legacy migration, interrupted write, corrupt cache, corrupt settings, corrupt pack, corrupt packet, and export cancellation suites.
- [ ] P12-08 Run full keyboard and screen-reader workflows for Today, each chamber, Archive, Packs, Projects, packet verification, practices, Symphony, and exports.
- [ ] P12-09 Run WCAG contrast/focus/target-size audits in all themes, forced colors, reduced motion, reduced transparency, and 200% scaling.
- [ ] P12-10 Run screenshot regression at compact, standard, and wide dimensions for empty/loading/error/result states.
- [ ] P12-11 Run 10,000-record Archive and large export performance suites.
- [ ] P12-12 Compare startup, memory, frontend size, executable size, and release build time to Phase 0.
- [ ] P12-13 Fix every unexplained regression over 15% or record an explicit approved decision.
- [ ] P12-14 Run optimized portable build and installer builds on all target platforms.
- [ ] P12-15 Perform clean-install, in-place-upgrade, and uninstall/reinstall-with-archive-preserved tests.

### Tasks: documentation and release integrity

- [ ] P12-16 Update README, BUILD, wiki, credits, security language, privacy/network list, pack authoring, packet verification, project workflows, Archive formats, Symphony export, and troubleshooting.
- [ ] P12-17 Publish all schemas and representative examples.
- [ ] P12-18 Replace stale screenshots and remove every obsolete timestamp/certificate/replay claim.
- [ ] P12-19 Produce release notes with data compatibility, new permissions, opt-in desktop behavior, and known limitations.
- [ ] P12-20 Produce a signed-off quality matrix covering the ten completion dimensions.

### Final release gate

The expansion is 10/10 complete only when:

- [ ] every phase exit gate is green;
- [ ] no blocking or high-severity defect remains;
- [ ] no serious/critical accessibility issue remains;
- [ ] no unreviewed permission, endpoint, dependency, or persistent format remains;
- [ ] all cross-platform CI and optimized smoke builds pass;
- [ ] legacy and new user data survive the full compatibility suite;
- [ ] documentation and screenshots describe the exact release;
- [ ] the final quality matrix is committed beside the release notes.

## 17. Required commands at every phase boundary

The exact scripts may expand in Phase 1, but every phase boundary must run the equivalent of:

    npm ci
    npm test
    npm run typecheck
    npm run lint
    npm run test:renderer
    npm run build
    npm audit
    cargo fmt --all -- --check
    cargo check --all-targets
    cargo clippy --all-targets -- -D warnings
    cargo test --all-targets
    npm run tauri:build:portable

Phases with native functionality additionally run desktop E2E and target-platform smoke jobs.

## 18. Change-control rules during execution

- A phase may be split into smaller pull requests, but its gate remains indivisible.
- Any schema change after Phase 1 requires a migration, compatibility fixture, and decision-log entry.
- Any deterministic algorithm change requires a new algorithm version; never silently alter an existing version.
- Any new network source requires capability/CSP review, privacy documentation, timeout/fallback behavior, and tests.
- Any new imported file type requires a threat-model update and Rust boundary validation.
- Any new Tauri permission requires a documented user benefit and a narrower-alternative review.
- Any visual exception to the shared primitives requires an accessibility and consistency review.
- If research or an implementation spike disproves a recorded choice, update PRODUCT_EXPANSION_RESEARCH.md before coding the replacement.
