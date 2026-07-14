# Sortilune Product Expansion Research and Architecture Record

Status: historical approved planning baseline; implementation completed through Phase 12

Prepared: 2026-07-10

Repository baseline: Sortilune 0.1.0, Tauri 2, Vite 8, framework-free JavaScript

Companion tasklist: [PRODUCT_EXPANSION_PHASES.md](PRODUCT_EXPANSION_PHASES.md)

Decision records use [the ADR template](../adr/0000-template.md). The current execution baseline is recorded in [Phase 0 Baseline](../baseline/PHASE_0_BASELINE.md).

## 1. Purpose and scope

This document records the research, present-code findings, product decisions, technical architecture, security boundaries, and quality targets for the next Sortilune expansion. It is intentionally written before implementation so later phases do not make incompatible local decisions.

The approved product scope is:

- a Today experience that unifies the existing chambers into one repeatable daily ritual;
- stronger chamber-specific visual identities and result-focused layouts;
- progressive provenance disclosure;
- adaptive navigation and an accessible command palette;
- a richer Archive with thumbnails, calendar, tags, favorites, collections, linked histories, resurfacing, and journal export;
- custom data packs;
- creative Projects that orchestrate multiple chambers;
- reproducible immediate and scheduled ceremony packets;
- randomized personal-practice schedules, explicitly excluding medical or safety-critical advice;
- deterministic Symphony replay plus WAV and MIDI export;
- opt-in tray, global shortcut, notification, and quick-action support.

No accounts, telemetry, advertising, hosted Sortilune cloud, executable third-party plugins, or social feed are part of this scope.

## 2. Current repository baseline

The audited working tree currently contains:

- 51 JavaScript files and approximately 6,346 JavaScript lines;
- 13 CSS files and approximately 1,869 CSS lines;
- 11 bundled JSON data files;
- four frontend test files containing 11 passing tests;
- five passing Rust tests;
- a 0.32 MB production frontend asset set;
- a 6.12 MB optimized Windows executable;
- eight lazy-loaded chambers plus a separately loaded Archive route;
- plain JSON, Markdown, SVG, and PNG-compatible archive storage under the app-data archive directory.

Important current implementation facts:

1. **Rendering is framework-free.** UI is composed with src/lib/dom.js and chamber-local render functions.
2. **Navigation is flat.** src/main.js and src/lib/nav.js assume eight top-level chamber tabs and special-case Archive.
3. **State is a fixed localStorage object.** src/lib/state.js rejects unknown routes and has no schema migration mechanism.
4. **Archive records are heterogeneous.** Chambers write their own shapes with no common schema version or envelope. Diary uses hand-built YAML-like Markdown frontmatter.
5. **The Archive is a full directory scan.** src/archive/browser.js reparses every supported file whenever mounted.
6. **Archive writes are path-confined and atomic.** The Rust write_archive command confines writes to archive, accepts only approved extensions, syncs a temporary file, and uses replace-existing semantics.
7. **Canvas saves a paired SVG and JSON non-transactionally.** A failure between the two writes can leave an orphan.
8. **Oracle stores generated SVG illustration markup inside its JSON record.** This inflates records and complicates indexing.
9. **Provenance is visually repeated.** Most chambers use the same fully expanded buildProvenance block.
10. **Symphony is not yet exactly replayable.** Its event log omits complete synthesis parameters, and playQuake still uses Math.random for detune even though the manifest describes replay as deterministic.
11. **The security posture is intentionally narrow.** CSP blocks arbitrary scripts and direct webview filesystem mutation is limited. New import, export, tray, and notification features must not widen permissions globally.

These facts require a domain and storage foundation before visible feature work.

## 3. Product thesis

The expansion should turn Sortilune from a collection of eight related tools into a coherent local-first ritual system:

    Today -> Consult / Decide / Create / Observe -> Reflect -> Archive

The Today record is the connective tissue. Projects provide deliberate multi-step use. The Archive provides memory. Ceremony packets provide manual, transparent portability without accounts or a cloud service.

The design must preserve the current character: nocturnal, restrained, scientific, slightly occult, provenance-aware, and calm. It must not become a generic dashboard or a gamified streak application.

## 4. Research findings and decisions

### 4.1 Navigation and visual hierarchy

Microsoft currently recommends top navigation primarily when there are five or fewer equally important categories. Sortilune already has eight chambers and will add Today and Projects. A wider top tab strip would therefore become less usable, not more usable. See [Microsoft NavigationView guidance](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/navigationview).

Decision:

- Replace the chamber pill with an adaptive left navigation rail.
- Use these shallow groups:
  - Today
  - Consult: Oracle, Constraint
  - Decide: Decider, Lottery
  - Create: Diary, Canvas
  - Observe: Symphony
  - Verify: Beacon
  - Archive
- Projects is a first-class workspace accessible from Today and the rail.
- At wide widths the rail shows icons and labels; at compact widths it collapses to icons with accessible names.
- Add CommandOrControl+K for a searchable command palette.
- Preserve only two navigation levels. Microsoft describes two levels as ideal for usability and comprehension.

The visual system will use elevation and layering only to express hierarchy, consistent with [Windows design principles](https://learn.microsoft.com/en-us/windows/apps/design/design-principles). It will not add glass, glow, or shadows indiscriminately.

### 4.2 Typography, spacing, and responsive behavior

Current screenshots show many 11–12 px labels, low-contrast secondary text, repeated full-width dark panels, and large unused regions. Microsoft’s current type guidance uses 12 px for captions, 14 px for body text, and semibold hierarchy; it also recommends readable line lengths around 50–60 characters. See [Windows typography guidance](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography) and [content spacing guidance](https://learn.microsoft.com/en-us/windows/apps/design/basics/content-basics).

Decision:

- Set 12 px as the absolute caption floor and 14 px as the default body floor.
- Use semibold for hierarchy; reserve low-weight display type for large chamber titles.
- Test 100%, 125%, 150%, and 200% scaling.
- Introduce shared ResultStage, ActionBar, EmptyState, SourceBadge, ProvenanceDisclosure, and FieldGroup primitives.
- Give each chamber scoped identity tokens while retaining amber as the application-level accent.
- Treat the result as the primary visual subject after an action; configuration recedes but remains recoverable.

### 4.3 Accessibility

The release target is WCAG 2.2 AA for all renderer UI. The standard requires at least 4.5:1 contrast for normal text and introduces minimum target-size and focus-obscuration requirements. See [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [target size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), and [focus appearance guidance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance).

Decision:

- Every interactive target is at least 24 by 24 CSS pixels; primary controls target 40 by 40 or larger.
- All focus indicators remain visible over decorative backgrounds.
- Navigation, toolbars, dialogs, menus, tabs, and command-palette combobox behavior follow the relevant [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/).
- Motion, transparency, and contrast respond to operating-system preferences. Media Queries Level 5 explicitly defines reduced motion, reduced transparency, and increased contrast preferences: [Media Queries Level 5](https://www.w3.org/TR/mediaqueries-5/).
- No meaning is communicated only through color, motion, sound, or position.
- Symphony has textual event equivalents and never auto-plays.

### 4.4 Common domain contracts

JSON Schema Draft 2020-12 is the current JSON Schema specification and supplies strict composition and unevaluated-property controls. See [JSON Schema 2020-12](https://json-schema.org/draft/2020-12).

Decision:

- Introduce versioned schemas for ArchiveRecord, Provenance, Relation, DailyRecord, Project, Pack, CeremonyPacket, SymphonyScore, AnnotationStore, and ExportManifest.
- Generate standalone validators at build time. Ajv’s documentation notes that runtime schema compilation requires unsafe-eval under CSP; standalone validators preserve the existing CSP. See [Ajv security guidance](https://ajv.js.org/security.html) and [standalone validation](https://ajv.js.org/standalone.html).
- Schemas are trusted, bundled source. Imported packs and packets are untrusted data validated against those schemas.
- Every array, string, object, and file has an explicit size/depth bound.
- Use UTF-8 JSON, reject duplicate object keys at the Rust import boundary, reject non-finite numbers and negative zero in canonicalized payloads, and normalize user-facing imported text to Unicode NFC. References: [RFC 8259](https://www.rfc-editor.org/info/rfc8259/) and [Unicode UAX 15](https://unicode.org/reports/tr15/).

The new ArchiveRecord envelope will contain:

- schema and schema_version;
- id, chamber, type, created_at, and summary;
- payload;
- zero or more provenance entries;
- relations such as project, daily record, rerolled_from, rerolled_to, and source record;
- optional pack reference and algorithm reference;
- optional asset references.

Legacy files remain untouched. Read adapters normalize every current record type into ArchiveRecord in memory. All new writes use the envelope. Migration is additive and reversible.

### 4.5 Type safety without a framework rewrite

Vite transpiles TypeScript but does not type-check it, so a separate tsc --noEmit gate is required. See [Vite TypeScript behavior](https://vite.dev/guide/features.html). TypeScript supports incremental JavaScript migration with allowJs, and strict mode supplies the desired correctness guarantees. See [TypeScript migration guidance](https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html) and [strict mode](https://www.typescriptlang.org/tsconfig/strict.html).

Decision:

- Do not introduce React, Vue, or another rendering framework. A wholesale renderer rewrite adds risk without solving a demonstrated product problem.
- Add strict TypeScript for all new domain, repository, deterministic-generation, packet, pack, project, and export modules.
- Convert shared infrastructure first, then each chamber as it is materially modified.
- Require the final expansion branch to have no unchecked JavaScript under src except static generated assets.
- Retain the small DOM helper approach, but separate pure domain functions, controllers, and view rendering.

### 4.6 Daily root and Today derivation

NIST documents an endpoint that returns the pulse at, or the next pulse after, a supplied Unix time. Pulses are 512-bit, indexed, UTC timestamped, signed, public, and hash chained. NIST's API page still describes Beacon 2.0 as beta/work in progress, so Sortilune must treat availability and compatible-format checks as runtime conditions rather than assumptions. References: [NIST Beacon 2.0 API](https://csrc.nist.gov/projects/interoperable-randomness-beacons/beacon-20), [NIST beacon overview](https://csrc.nist.gov/projects/interoperable-randomness-beacons/), and [NISTIR 8213 draft](https://nvlpubs.nist.gov/nistpubs/ir/2019/NIST.IR.8213-draft.pdf).

Decision:

1. Determine the user’s local date and IANA time-zone identifier.
2. Convert local midnight for that date to an epoch-millisecond instant.
3. Request the first NIST pulse at or after that instant through pulse/time/next.
4. Accept it for the shared day only when its timestamp is greater than or equal to that local midnight and strictly less than the next local midnight. A later response is not silently borrowed from another day.
5. Validate the supported pulse format and field bounds; recompute its output value; retrieve the referenced certificate; confirm the certificate digest; and verify the pulse signature using the serialization and cipher-suite rules in NISTIR 8213. Cache the public certificate by digest so old records remain locally verifiable.
6. Persist the exact chain index, pulse index, timestamp, output value, signature, certificate ID, requested timestamp, local date, time zone, UTC offset, validation result, and verifier version.
7. Use the pulse output as public input keying material for HKDF-SHA-256.
8. Derive independent streams using fixed versioned info labels such as sortilune/today/v1/oracle and sortilune/today/v1/canvas.

Implementation profile note (researched 2026-07-13): the live NIST Beacon 2.0 service follows the serialization documented by NIST's published `beacon-2.0.xsd`, which differs from the byte-length examples in the 2019 initial-public-draft PDF. The service uses four-byte big-endian length prefixes, a four-byte external status code, and hashes the serialized signing fields followed directly by the signature bytes. Its `certificateId` is the SHA-512 digest of the X.509 DER bytes decoded from the returned PEM certificate. The draft PDF instead illustrates eight-byte length prefixes and a length-prefixed signature. Sortilune therefore treats the deployed service rules as a named, immutable verifier profile rather than silently mixing the two documents. The profile was checked against NIST's fixed chain 1, pulse 220394: the recomputed output value and RSA PKCS#1 v1.5/SHA-512 signature both match. References: [official Beacon 2.0 schema](https://csrc.nist.gov/csrc/media/Projects/interoperable-randomness-beacons/documents/certificate/beacon-2.0.xsd), [fixed NIST pulse](https://beacon.nist.gov/beacon/2.0/chain/1/pulse/220394), and [its certificate](https://beacon.nist.gov/beacon/2.0/certificate/5501e3d72bc42f3b96e16de4dcadcb16768e109662bd16d667d5fd9aee585af31bbdc5dd4f53592276064b53dddd76c8f3604b2a41db6e09f78f82bb5d6569e7).

HKDF is an extract-and-expand construction suited to deriving multiple independent outputs from input material. Its info input provides protocol/application context. See [RFC 5869](https://www.rfc-editor.org/info/rfc5869/) and the [Web Cryptography specification](https://www.w3.org/TR/WebCryptoAPI/).

Important security semantics:

- The daily root is public and is not a secret key.
- It makes results reproducible; it does not prove interpretation, authorship, or when a local file was created.
- Today fails closed when strict NIST generation is requested and NIST is unavailable, returns no pulse inside the requested local day, exposes an unsupported format/cipher suite, or fails cryptographic validation.
- A user may explicitly create a local fallback day; it is permanently labeled local and is not called the shared daily sky.
- Reopening a date returns the existing DailyRecord. Regeneration creates a separately identified edition and never silently replaces the first record.

Verification is reported as separate facts, not a single vague badge:

- schema/field validation;
- recomputed output-value match;
- certificate-digest and pulse-signature validation;
- live refetch match, when online;
- adjacent-chain-link validation, only when the required neighbor pulse was retrieved.

An offline record with its cached certificate can retain cryptographic verification, while live refetch status is explicitly unknown. Structural validity or a matching refetch alone must never be labeled “signature verified.”

### 4.7 Reproducible ceremony packets

RFC 8785 defines a deterministic JSON representation suitable for repeatable hashing. See [JSON Canonicalization Scheme](https://www.rfc-editor.org/info/rfc8785/).

Decision:

- Define sortilune.ceremony/v1 as a self-contained, bounded JSON packet.
- Canonicalize the packet excluding its integrity field and hash it with SHA-256.
- Record schema version, algorithm ID/version, normalized inputs, source/pulse data, derived stream labels, exact content snapshots needed to interpret the result, result, and verification instructions.
- Maintain versioned replay implementations; current algorithm changes do not alter old packet verification.
- Immediate packets reproduce completed results.
- Scheduled packets commit to normalized inputs and a future NIST target time before that pulse exists, then finalize after the pulse is published.
- Scheduled fairness is only as strong as distribution of the pre-pulse commitment. Sortilune must say that recipients can detect changed inputs if they retained the invitation; it must not claim third-party timestamping or organizer identity.
- Packets are not digitally signed in v1. Integrity is not authenticity.

### 4.8 Custom packs

Imported content is an untrusted boundary. OWASP recommends allowlisted extensions, file-signature/content validation, generated storage names, size limits, and storage outside the web root. See [OWASP File Upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) and [Input Validation guidance](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html).

Decision:

- Version 1 packs are a single JSON file with the extension .sortilune-pack.json.
- Packs contain data only: no JavaScript, HTML, CSS, inline SVG, remote URLs, templates that become HTML, or arbitrary filesystem paths.
- Supported initial pack kinds are oracle-deck, constraints, diary-prompts, lottery-presets, and canvas-palettes.
- Custom Oracle decks use Sortilune’s safe generative illustration system unless a later reviewed raster-asset format is introduced.
- Enforce a 5 MB file limit, 32-level JSON depth limit, 10,000-item absolute limit, per-string limits, unique IDs, and semantic constraints per pack kind.
- Store normalized packs under app data using generated path components, not the imported filename.
- Pack identity includes pack_id, version, SHA-256 digest, author, attribution, and license expression.
- Use Semantic Versioning for content revisions and SPDX license expressions where possible. References: [Semantic Versioning 2.0](https://semver.org/) and the [SPDX License List](https://spdx.org/licenses/index.html).
- Archived results pin pack ID, version, digest, and the selected content snapshot. Updating or uninstalling a pack cannot change history.

SVG is excluded from imported packs because SVG can contain script, event handlers, animation, and external references depending on processing mode. See [SVG 2 conformance and secure processing modes](https://www.w3.org/TR/SVG2/conform.html).

### 4.9 Archive architecture

Plain user-readable files remain the source of truth. A database or index may never become the only copy of user content.

Decision:

- Add an ArchiveRepository interface that owns decoding, validation, normalization, writing, relations, and queries.
- Preserve existing files and add legacy adapters.
- Store user annotations separately in archive/_sortilune/annotations.json so tagging/favoriting does not mutate historical receipts.
- Store disposable thumbnails and indexes under archive/_sortilune/cache. The non-dot directory avoids filesystem glob and capability edge cases around hidden path components.
- Add a Rust transactional batch-write command for paired/multi-file saves such as Canvas and exports.
- Add a file watcher so external edits invalidate only affected entries.
- Generate a deterministic fixture of 10,000 mixed records and benchmark indexing/search.
- Default to a rebuildable compact JSON index and in-memory token index.
- Escalate to a Rust-owned SQLite/FTS5 disposable cache only if the 10,000-record fixture misses the phase performance gates. SQLite FTS5 is designed for full-text search, and Tauri supports SQLite migrations, but a webview-wide SQL execute permission is unnecessary for this application. References: [SQLite FTS5](https://www.sqlite.org/fts5.html) and [Tauri SQL plugin documentation](https://v2.tauri.app/plugin/sql/).

Performance gates:

- first indexed Archive view of 10,000 records in no more than 2 seconds on the CI reference runner;
- warm opening in no more than 300 ms;
- search/filter p95 below 100 ms;
- incremental update below 100 ms for one changed record;
- no loss or mutation of source files when an index is corrupt.

### 4.10 Projects

Projects are mutable workspaces, not archive receipts.

Decision:

- Store active project documents under app data projects/, still as readable versioned JSON.
- A project contains metadata, a workflow template, ordered steps, notes, and references to immutable archive records.
- Initial templates:
  - Creative session: Oracle -> Constraint -> Canvas -> Diary
  - Decision reflection: Decider -> Diary
  - Daily constellation: Today -> selected chamber -> Diary
- Chamber controllers accept an optional ProjectContext and deterministic input rather than reading hidden globals.
- Completing a step archives its result and appends the resulting record reference atomically to the project.
- Deleting a project never deletes archive records.

### 4.11 Randomized personal practices

This feature is a practice scheduler, not a medical experiment engine.

Decision:

- Users define safe activities, eligible days/times, exclusions, and an optional reflection prompt.
- Sortilune generates a reproducible schedule with recorded provenance and lets the user skip safely.
- No medical, treatment, dosage, driving, financial, legal, dangerous, or deprivation tasks.
- No inferential health claims, streak pressure, shame language, or dark patterns.
- Completion is optional and editable; the app presents descriptive history only.

NIST lists transparent assignment and sampling among beacon applications, but public randomness must not be mistaken for domain expertise. See the [NIST beacon project applications](https://csrc.nist.gov/projects/interoperable-randomness-beacons/).

### 4.12 Symphony replay and export

The Web Audio specification provides OfflineAudioContext for rendering an audio graph to an AudioBuffer. It also warns that audio contexts are expensive and describes in-memory buffers as generally appropriate for shorter material. See [Web Audio API 1.1](https://www.w3.org/TR/webaudio-1.1/).

Decision:

- Introduce a versioned SymphonyScore independent of live UI and AudioContext.
- A score records every event’s effective musical parameters: event source ID, score time, pitch, duration, amplitude, pan, filter automation, detune, voice type, and mapping version.
- Remove all unseeded randomness.
- Live playback and offline export consume the same score.
- Replay uses score-relative time, not wall-clock polling time.
- WAV export initially uses OfflineAudioContext only after a WebView2, WKWebView, and WebKitGTK memory benchmark.
- If five-minute stereo rendering exceeds 256 MB peak additional memory or fails on any target, implement a streaming Rust PCM renderer instead of silently limiting fidelity.
- Sessions longer than the accepted offline segment size export as numbered WAV segments plus an ExportManifest.
- MIDI export writes Standard MIDI File type 1 with separate quake, beacon, and atmosphere tracks and embeds source metadata in text events. Standard MIDI Files are intended for interchange of timestamped MIDI data: [MIDI Association specification overview](https://midi.org/standard-midi-files).
- Golden score fixtures must reproduce the same event parameters and PCM digest within the defined renderer/version contract.

### 4.13 HTML and PDF journal export

Decision:

- Create a neutral JournalDocument model containing pages/sections, styled text runs, images, captions, links, and metadata.
- Build separate HTML and PDF renderers from that model.
- HTML export is self-contained, UTF-8, uses no remote assets, has print CSS, and escapes all user content.
- PDF generation uses explicit page layout and embedded licensed fonts. Do not depend on printpdf’s experimental HTML-to-PDF path; its own current documentation calls that path incomplete. See [printpdf documentation](https://docs.rs/crate/printpdf/latest/source/README.md).
- Exports include a manifest listing selected archive record IDs and SHA-256 digests.
- PDF tests verify page count, extractable text, metadata, links, Unicode samples, and image presence.
- PDF/A conformance is not claimed unless validated by a dedicated conformance tool. PDF/A is an ISO archival profile, not a label to apply casually: [PDF/A overview](https://pdfa.org/pdf-a-basics/).

### 4.14 Tray, shortcuts, notifications, and quick actions

Tauri 2 provides official tray, global shortcut, native notification, single-instance, dialog, opener, and window-state facilities. References:

- [System tray](https://v2.tauri.app/learn/system-tray/)
- [Global shortcut API](https://v2.tauri.app/reference/javascript/global-shortcut/)
- [Notifications](https://v2.tauri.app/plugin/notification/)
- [Native dialogs](https://v2.tauri.app/plugin/dialog/)
- [Single instance](https://v2.tauri.app/plugin/single-instance/)
- [Window state](https://v2.tauri.app/reference/javascript/window-state/)

Decision:

- Tray behavior is desktop-only and opt-in.
- Closing to tray, autostart, notifications, and global shortcuts are separate settings, all default off.
- The tray exposes Open Sortilune, Today, Flip coin, Draw constraint, Pick clipboard lines, and Quit.
- Quick actions use the same domain services and archive contracts as the full chambers.
- Single-instance handling focuses the existing window and forwards an optional requested command.
- Clipboard reading occurs only after the explicit Pick clipboard lines action.
- Notification permission is requested only when the user enables reminders.
- No background entropy polling occurs merely because the tray exists.

### 4.15 Tauri security boundary

Tauri capabilities minimize the impact of renderer compromise but do not repair unsafe Rust commands or lax path validation. See [Tauri capabilities](https://v2.tauri.app/security/capabilities/) and [Tauri security model](https://v2.tauri.app/security/).

Decision:

- Keep imported file parsing and path decisions in dedicated Rust commands.
- Define application command permissions instead of leaving every registered custom command globally callable.
- Split capabilities by purpose and platform.
- Never grant generic home-directory read/write or shell execution.
- Dialog-selected paths are read once through a dedicated import command, not retained as broad scope.
- Pack, packet, project, export, and archive paths each have explicit roots, allowed extensions, size limits, and traversal tests.
- Preserve the existing CSP; no unsafe-eval.
- Every new dependency receives license, maintenance, vulnerability, and binary-size review.

### 4.16 Testing strategy

Tauri’s current guidance supports unit/integration tests with a mock runtime and end-to-end tests through WebDriverIO, including a renderer-only browser mode and an embedded desktop driver across Windows, Linux, and macOS. See [Tauri testing](https://v2.tauri.app/develop/tests/) and [Tauri WebDriver](https://v2.tauri.app/develop/tests/webdriver/).

Decision:

- Keep node:test for pure deterministic/domain tests.
- Add strict TypeScript checking.
- Add renderer integration tests with mocked Tauri IPC.
- Add WebDriverIO renderer tests for every critical keyboard and visual flow.
- Add Tauri desktop E2E tests for archive writes, imports, exports, dialogs, tray command routing where automatable, and startup.
- Add Rust unit/property tests for path confinement, parser limits, canonicalization, batch atomicity, and corrupted input.
- Add deterministic golden vectors for HKDF streams, Today outputs, packets, packs, projects, Archive adapters, and Symphony scores.
- Add screenshot regression baselines for every chamber at wide/compact widths and all three themes.
- CI runs frontend tests, typecheck, lint, production build, dependency audit, Rust format/check/clippy/test, renderer E2E, and platform desktop smoke builds.

## 5. Proposed module boundaries

The target organization is:

    src/
      app/                 shell, route registry, commands, settings
      domain/              versioned types and pure rules
      schemas/             JSON Schema sources and generated validators
      services/
        archive/
        entropy/
        derivation/
        packs/
        packets/
        projects/
        export/
        notifications/
      features/
        today/
        oracle/
        decider/
        diary/
        constraint/
        canvas/
        symphony/
        beacon/
        lottery/
        archive/
        projects/
      ui/                  accessible shared primitives
      styles/
        foundations/
        themes/
        chambers/
    src-tauri/src/
      commands/
        archive.rs
        import.rs
        export.rs
        projects.rs
      security/
        paths.rs
        limits.rs
      desktop/
        tray.rs
        single_instance.rs

Core interfaces:

- EntropySource obtains public or system source material.
- DerivationService converts a recorded root into versioned labeled streams.
- ArchiveRepository owns archive codecs, normalized records, annotations, relations, and queries.
- PackRepository validates and stores content packs.
- ProjectRepository owns mutable project workspaces.
- CeremonyService creates, finalizes, imports, and verifies ceremony packets.
- ExportService renders JournalDocument and SymphonyScore outputs.
- RouteRegistry describes destinations, groups, commands, and lazy loaders.

UI code may call these interfaces through the application context. It may not construct archive paths, perform canonical hashing, or interpret imported files directly.

## 6. Storage layout

The planned app-data layout is:

    archive/                         user-readable source of truth
      <chamber>/...
      today/...
      _sortilune/
        annotations.json
        cache/
          index.json
          thumbnails/
    packs/
      registry.json
      <generated-pack-id>/
        <version>.json
    projects/
      <project-id>.json
    exports/
      manifests/
    settings/
      settings-v2.json

Disposable cache files are always rebuildable. Removing archive/_sortilune/cache must never remove tags, favorites, projects, packs, or source records.

## 7. Quality targets

The expansion is complete only when all of these are true:

- Existing archive files remain readable and unchanged.
- Every new persistent format is versioned, validated, documented, bounded, and migration-tested.
- All deterministic features have published golden vectors and algorithm IDs.
- All user-visible source fallback is explicit.
- Every critical flow works without a mouse.
- WCAG 2.2 AA automated checks pass and manual keyboard/screen-reader checks are recorded.
- All themes meet contrast gates, including forced-colors and increased-contrast modes.
- Every new Rust command has path, size, malformed-input, and permission tests.
- No CSP relaxation, generic shell permission, generic filesystem permission, or hidden network endpoint is introduced.
- The 10,000-record Archive benchmark meets its gates.
- The optimized executable and startup/memory measurements do not regress more than 15% without a recorded decision.
- Windows, macOS, and Linux CI build/smoke gates pass for release candidates.
- User documentation, schemas, examples, migration notes, privacy wording, and security caveats match the shipped behavior.

## 8. Explicit non-claims and non-goals

- Divination results are reflective/creative tools, not factual predictions.
- Decider is not suitable for safety-critical, medical, legal, or financial delegation.
- Beacon checksums and ceremony packet hashes do not prove authorship or trusted time.
- Public beacon output is never a secret key.
- Scheduled ceremony fairness depends on recipients retaining the pre-pulse commitment.
- Practice schedules are not treatment plans or scientific inference.
- No third-party pack may execute code.
- No PDF/A, cryptographic signature, or deterministic audio claim is made without its corresponding validation gate.

## 9. Risk register

| Risk | Consequence | Control |
|---|---|---|
| Data contracts added too late | incompatible Today, Pack, Project, and Archive records | Phase 1 blocks all feature phases |
| Legacy archive breakage | loss of trust/user history | read adapters, immutable fixtures, no bulk rewrite |
| Imported active content | XSS or capability abuse | JSON-only packs, CSP, Rust parsing, strict schemas and limits |
| False reproducibility claims | misleading receipts | algorithm IDs, self-contained snapshots, golden vectors, explicit caveats |
| Daily output changes after updates | broken Today continuity | versioned HKDF labels and generator registry |
| Archive index becomes source of truth | data loss/corruption | disposable index, rebuild tests |
| Audio replay differs from live playback | false deterministic claim | one score model, remove Math.random, renderer contract tests |
| Offline audio exhausts memory | crashes on long sessions | benchmark gate and Rust streaming fallback |
| PDF library produces malformed/inaccessible output | unusable journal exports | neutral document model, embedded fonts, parser and manual validation |
| Navigation redesign harms power users | slower access | command palette, keyboard shortcuts, usage testing |
| Visual identity reduces readability | accessibility regression | contrast/focus gates and reduced-transparency mode |
| Tray surprises users | background/privacy distrust | opt-in settings, explicit Quit, no background polling |
| Expansion bloats binary/startup | loss of core advantage | per-phase size/performance budgets and dependency review |

## 10. Evidence catalog

Primary and authoritative references consulted on 2026-07-10:

- [NIST Interoperable Randomness Beacons](https://csrc.nist.gov/projects/interoperable-randomness-beacons/)
- [NIST Beacon 2.0 API](https://csrc.nist.gov/projects/interoperable-randomness-beacons/beacon-20)
- [NISTIR 8213 draft](https://nvlpubs.nist.gov/nistpubs/ir/2019/NIST.IR.8213-draft.pdf)
- [RFC 5869: HKDF](https://www.rfc-editor.org/info/rfc5869/)
- [RFC 8785: JSON Canonicalization Scheme](https://www.rfc-editor.org/info/rfc8785/)
- [RFC 8259: JSON](https://www.rfc-editor.org/info/rfc8259/)
- [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12)
- [Web Cryptography](https://www.w3.org/TR/WebCryptoAPI/)
- [Web Audio API 1.1](https://www.w3.org/TR/webaudio-1.1/)
- [MIDI Association: Standard MIDI Files](https://midi.org/standard-midi-files)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/)
- [Media Queries Level 5](https://www.w3.org/TR/mediaqueries-5/)
- [Microsoft NavigationView](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/navigationview)
- [Microsoft typography](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography)
- [Microsoft design principles](https://learn.microsoft.com/en-us/windows/apps/design/design-principles)
- [Tauri tests](https://v2.tauri.app/develop/tests/)
- [Tauri WebDriver](https://v2.tauri.app/develop/tests/webdriver/)
- [Tauri capabilities](https://v2.tauri.app/security/capabilities/)
- [Tauri file system and watching](https://v2.tauri.app/plugin/file-system/)
- [Tauri system tray](https://v2.tauri.app/learn/system-tray/)
- [Tauri global shortcuts](https://v2.tauri.app/reference/javascript/global-shortcut/)
- [Tauri notifications](https://v2.tauri.app/plugin/notification/)
- [Tauri dialogs](https://v2.tauri.app/plugin/dialog/)
- [Tauri clipboard manager](https://v2.tauri.app/plugin/clipboard/)
- [Tauri autostart](https://v2.tauri.app/plugin/autostart/)
- [Tauri single instance](https://v2.tauri.app/plugin/single-instance/)
- [Tauri window state](https://v2.tauri.app/plugin/window-state/)
- [Tauri opener](https://v2.tauri.app/plugin/opener/)
- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [OWASP Input Validation Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html)
- [SVG 2 secure processing modes](https://www.w3.org/TR/SVG2/conform.html)
- [Unicode Normalization Forms](https://unicode.org/reports/tr15/)
- [Semantic Versioning](https://semver.org/)
- [SPDX License List](https://spdx.org/licenses/index.html)
- [Ajv security considerations](https://ajv.js.org/security.html)
- [Ajv standalone validation](https://ajv.js.org/standalone.html)
- [Vite TypeScript behavior](https://vite.dev/guide/features.html)
- [TypeScript JavaScript migration](https://www.typescriptlang.org/docs/handbook/migrating-from-javascript.html)
- [SQLite FTS5](https://www.sqlite.org/fts5.html)
- [printpdf current limitations](https://docs.rs/crate/printpdf/latest/source/README.md)

## 11. Decision status

The architecture is sufficiently resolved to execute the companion phase plan. Two deliberately measured branch decisions remain:

1. JSON/in-memory Archive index versus a Rust-owned SQLite FTS5 disposable cache, decided by the 10,000-record benchmark.
2. OfflineAudioContext versus a streaming Rust PCM renderer, decided by cross-WebView memory and fidelity benchmarks.

These are not unspecified product behavior. They are explicit engineering gates with thresholds, fallbacks, and tests in the execution plan.
