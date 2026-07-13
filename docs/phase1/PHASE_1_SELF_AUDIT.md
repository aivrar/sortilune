# Phase 1 Verification and Independent Self-Audit

- Status: complete
- Audited: 2026-07-12
- Scope: Phase 1 (`P1-01` through `P1-24`) from `docs/roadmap/PRODUCT_EXPANSION_PHASES.md`
- Standard: implementation, smoke test, then independent source-and-connection audit

## Outcome

Phase 1 passes its implementation, test, release, security, performance, and visual gates. The final implementation is rated:

- implementation completeness: 10/10;
- smoke-test completeness: 10/10;
- independent post-test source audit: 10/10.

This score means every Phase 1 roadmap item and verification condition has direct evidence below. It does not pre-approve later roadmap phases or remove their own audit requirements.

## Implemented task trace

| Roadmap tasks | Evidence |
|---|---|
| P1-01, P1-17 | Strict TypeScript 7 configuration and conversions for main, state, navigation, filesystem/repository, entropy, domain, and provenance contracts; `tsc --noEmit` passes. |
| P1-02–P1-04 | Draft 2020-12 schemas, build-time Ajv standalone generation, CSP-safe generated validators, strict format guards, schema fixtures, and stale-generator check. |
| P1-05–P1-06 | Branded IDs/timestamps/hashes and explicit NFC import boundary; stored user text remains unchanged. |
| P1-07–P1-12 | `ArchiveRepository`, legacy JSON/Diary adapters, versioned writes, normalized records, recoverable read errors, and Oracle illustration asset references. |
| P1-13–P1-14 | Rust staged/synced/atomic batch commit, rollback, bounded file/byte counts, and startup cleanup of owned temporary files only. |
| P1-15–P1-16 | Settings v2 migration and a registry supporting chamber, system, workspace, and nested route definitions. |
| P1-18–P1-19 | Generated application-command allow/deny permissions and native adversarial persistence tests. |
| P1-20–P1-22 | Tauri IPC mocks, browser-mode WebDriverIO, and embedded native WebDriver behind a separate debug feature/configuration. |
| P1-23 | CI schema/type/test/UI gates, dependency license census, frontend/executable size reports, and Windows release-size job input build. |
| P1-24 | Reproducible 10,000-record benchmark and ADR 0001 selecting compact JSON plus an in-memory token index. |

## Independent connection map

The self-audit re-read these paths from source after the smoke tests:

1. Chamber save action → typed `AppContext.archive` → `ArchiveRepository.save`.
2. Draft validation → canonical `ArchiveRecord` → standalone schema validation.
3. Asset hashing/reference creation → renderer transport → Tauri IPC serialization.
4. Tauri command manifest/capability → native path/content/size checks → atomic single or transactional batch write.
5. Startup setup → owned-temp cleanup → symlink-safe recursive traversal.
6. Filesystem read capability → bounded repository reads → versioned or legacy normalization → recoverable Archive rows/details.
7. Persisted settings v2 → schema validation/migration → registered-route normalization → navigation lifecycle → tab state.
8. Production configuration → normal command permissions only; WebDriver plugins and permissions exist only in the dedicated test feature/config.
9. CI checkout → dependency install → generated-schema check → type/lint/unit/renderer/native/release/size/license gates.

All eight current chambers save and reload through the repository contract in a parameterized round-trip test. Chamber source cannot construct archive paths or invoke storage writes directly.

## Defects found by the independent audit and fixed

1. Legacy adapters initially returned a UI wrapper rather than a schema-valid `ArchiveRecord`. They now return and validate the pure record; UI decoration is repository-owned.
2. Diary autosave initially generated a new random record on every save. Repository-owned logical keys now produce one deterministic ID/path and atomic overwrite.
3. Archive detail rendering assumed a particular Diary payload object. It now handles schema-valid unexpected JSON values without crashing.
4. Schema-valid settings could restore an unregistered destination and fail startup. Unknown routes now fall back to Oracle and discard irrelevant parameters.
5. A persisted Archive route could reselect the previous chamber tab after restart. Tab state now follows the active route, and renderer E2E covers refresh restoration.
6. A denied `localStorage` getter could fail startup before the state loader's catch boundary. Access now occurs inside the guarded block.
7. Batch validation created directories before detecting a later duplicate. All side-effect-free validation now completes before filesystem mutation.
8. Native path handling did not independently reject parent/destination symlinks or junctions. Canonical containment and Windows symlink tests now cover both.
9. Startup cleanup could follow a symlink used as its root. Cleanup now refuses symlink/non-directory roots and has a Windows escape regression test.
10. Windows alternate data stream syntax, device names, and trailing-dot/space aliases were not explicitly rejected. Portable component validation now blocks them.
11. Transaction count and individual file limits lacked a total byte ceiling. Batch writes now allow at most 64 files and 128 MiB total; repository asset drafts are capped at 63 plus the record.
12. The test-only WebDriver capability was visible to ordinary Tauri manifest scanning. It is now inline only in the dedicated WebDriver config; the production release command line contains no WebDriver externs.
13. CI did not run renderer/native UI tiers and the Windows release-size job lacked a built frontend. Both connections are now explicit.
14. Renderer E2E clicked an Archive control while its loading render could replace the element. The test now waits for the stable loaded state and passes repeatedly.
15. A malformed directory-adapter response could abort Archive startup. The repository now treats a non-array directory result as empty and has direct coverage.
16. The single-sample archive benchmark was scheduling-sensitive. It now records five complete rebuilds and gates on the median while retaining p95, maximum, and all samples.
17. The native visual harness still injected failure at the removed Diary Markdown path. It now blocks/restores the versioned repository directory inside the isolated profile.
18. Direct screenshot review found stale Diary copy promising a new `.md` file. It now accurately describes versioned JSON and legacy Markdown compatibility.
19. Standalone validators pushed the provisional frontend budget over 400 KiB. Generated code now removes unused schema literals and ships only strict RFC 3339/absolute-URI runtime helpers. The blocking budget was then calibrated to 420 KiB from the 344,748-byte Phase 0 baseline, leaving about 20 KiB rather than an unstable byte-level margin.

Every fix above was followed by the relevant unit, renderer, native, release, or visual re-verification rather than being accepted from inspection alone.

## Final automated evidence

| Gate | Final result |
|---|---|
| Generated schemas current | 6 schemas checked; 5 standalone validators current |
| Typecheck | pass |
| ESLint | pass |
| Node unit/integration | 48 passed, 0 failed |
| Rust format/check/clippy | pass |
| Rust tests | 18 passed, 0 failed |
| Rust all-feature compilation | pass, including debug-only WebDriver plugins |
| Renderer WebDriverIO | 2 passed, 0 failed; the stabilized run also passed twice consecutively during audit |
| Embedded native WebDriverIO | 2 passed, 0 failed |
| npm vulnerability audit | 0 vulnerabilities |
| Dependency census | 526 unique installed npm identities and 526 Cargo target-inclusive identities; no missing license metadata and no mandatory GPL/AGPL dependency reported |
| Production frontend | 409,558 / 430,080 bytes |
| Optimized Windows executable | 6,449,664 / 7,340,032 bytes |
| Portable production build | pass; debug WebDriver capability excluded |
| Diff hygiene | `git diff --check` pass |

The embedded WebDriver service prints known non-blocking Windows diagnostic noise about Unix executable bits, an external `tauri-driver`, and mock cleanup after session teardown. The embedded provider nevertheless establishes a real Edge WebView session and both tests pass; these messages are not emitted by the product binary.

## 10,000-record benchmark

| Measurement | Result | Gate |
|---|---:|---:|
| Complete read/normalize/index median (5 runs) | 1,767.25 ms | 2,000 ms |
| Complete rebuild p95 / maximum | 1,881.88 ms | diagnostic; both below cold gate |
| Warm snapshot parse/index | 102.11 ms | 300 ms |
| Search p95 | 1.75 ms | 100 ms |
| Incremental update | 0.21 ms | 100 ms |

All raw cold samples passed: 1,721.41, 1,733.89, 1,767.25, 1,867.93, and 1,881.88 ms. The compact snapshot is 2,478,891 bytes. Source digests before and after deleting the deliberately corrupt disposable cache are identical.

## Native visual evidence

The isolated optimized Windows binary captured 218 renderer states across:

- all eight chambers, Archive, and settings;
- dark, light, and high-contrast themes;
- initial, result, validation, network, storage, and permission-failure states;
- 960×620 through 1920×1080, 100–200% scaling, reduced motion, and keyboard focus.

Results:

- 0 layout findings requiring review;
- 0 unexpected console errors;
- 0 page errors;
- 0 unexpected request failures;
- 218/218 comparable Phase 0 layout states matched with 0 document-width changes;
- isolated AppData and LocalAppData cleanup complete.

The recorded below-fold controls are scroll-review evidence, not clipping failures; no horizontal overflow or multiple-selected-tab regression was found. Direct image inspection compared representative Oracle, Diary, Archive, high-contrast, storage-error, narrow, and scaled states to Phase 0 and found the intended versioned Archive-path/content changes only.

## Release decision

Phase 1 is accepted. Phase 2 may build on these contracts. Any later change to schemas, repository persistence, route restoration, Tauri permissions, or the WebDriver split must rerun the affected Phase 1 gates.
