# Phase 0 Independent Post-Smoke Self-Audit

Status: passed after post-render repairs and full re-verification

Audited: 2026-07-10

This audit was performed after the Phase 0 candidate passed frontend tests, lint, production build, dependency audit, Rust format/check/clippy/tests, portable release build, fixture generation/restore, launch measurement, and live source smoke. It deliberately re-read connections from source rather than inferring correctness from those green commands.

## 1. Connection map checked

### Application lifecycle

`main.js` builds the shell and typed-in-practice context → `nav.js` serializes route transitions → each of the eight manifest chambers and Archive exposes matching `id`, `mount`, and `unmount` contracts → state accepts exactly the eight persistent chamber IDs.

Contract test: `tests/route-contract.test.js` dynamically imports every route and checks ID and lifecycle agreement.

### Entropy lifecycle

Chamber request → `entropy/index.js` validates kind/count/range/choices and resolves enabled/fallback semantics → source adapter uses the abortable HTTP wrapper or system Web Crypto → raw bytes are length-checked → unbiased conversion runs → provenance records the actual serving source and consumed raw bytes.

Live smoke reached all six adapters. Timeout and malformed-input regressions are covered by `tests/http.test.js` and `tests/entropy.test.js`.

### Archive lifecycle

Chamber path under `archive/<chamber>` → `fs.js` encodes and invokes only `write_archive` → Rust rejects absolute/traversal/unsupported/oversized paths → temporary file is exclusively created, synced, and atomically replaced → renderer filesystem capability can read only the Archive tree → Archive uses shared legacy JSON/Diary codecs and reports unreadable files without deleting them.

All current chamber write extensions are in the Rust allowlist. The restored fixture tree is decoded through the same legacy codecs used by the release, producing ten readable records, two expected malformed-record errors, and one ignored Canvas SVG asset.

Known baseline limitation: Canvas JSON/SVG is still two independent atomic writes. Phase 1's transactional batch command is the required fix; Phase 0 does not misrepresent the pair as transactional.

### Native command lifecycle

The only renderer invokes are `write_archive`, `reveal_archive`, and `set_wallpaper`; all three are registered in `src-tauri/src/lib.rs`. `tests/security-map.test.js` enforces that mapping.

The wallpaper command bounds payload size, requires PNG signature and IHDR, and bounds non-zero dimensions before writing into the application wallpaper directory.

### Network and capability lifecycle

All runtime network hosts map exactly to the five scoped Tauri HTTP hosts: NIST, ANU, random.org, USGS, and Open-Meteo. No generic renderer network or filesystem write permission was found. `tests/security-map.test.js` checks the host set, read-only filesystem command set, and Archive-only scope.

### Timer/listener lifecycle

Settings removes its document key handler and restores focus; Lottery removes its save listener and invalidates stale picker loads; Diary flushes and cancels autosave on switch/unmount; Symphony clears poll intervals and invalidates late responses by session ID; starfield exposes full listener/timer cleanup; Oracle now cancels its delayed reveal scroll on unmount.

## 2. Findings the smoke tests alone missed

| Finding | Risk | Repair | Regression evidence |
|---|---|---|---|
| Oracle requested a fresh 72-byte block per card; a repeated NIST pulse could reproduce the same block and card | duplicate multi-card spread and misleading independence | one complete spread block, permutation-based selection without replacement, separate illustration windows | `tests/selection.test.js` |
| Weighted Decider expanded up to 99,900 array entries | avoidable memory and latency | cumulative weight ticket mapping | weighted boundary tests |
| Failed second Decider draw left prior record labeled rerolled | false archive history | `reroll-pending`, success link, and failure restoration | direct branch review plus pure weight tests; repository integration moves to Phase 1 |
| Rapid Lottery picker changes could mount a stale dynamic import | wrong picker UI/lifecycle leak | monotonic request token and stale cleanup | direct lifecycle audit; renderer E2E gate in Phase 1 |
| Entropy accepted malformed range/choice/permutation shapes indirectly | unpredictable TypeErrors | explicit kind-specific validation and bounds | `tests/entropy.test.js` |
| ANU adapter silently capped requests at 1,024 and returned short data | preferred source unexpectedly failed for larger valid draws | bounded multi-request collection with byte validation | live source smoke; adapter mocking expands in Phase 1 |
| Archive Rust command had no payload ceiling | IPC/memory/disk denial risk | 10 MB text/SVG/JSON and 25 MB PNG limits | native boundary tests |
| Wallpaper accepted the eight-byte PNG signature alone | corrupt payload mislabeled as validated PNG | IHDR and dimension validation | native malformed-header tests |
| Archive search rerender dropped keyboard focus after one character | broken search typing | restore search focus and caret after filtered rerender | renderer E2E gate in Phase 1 |
| Archive reload retained stale selected data after external deletion/edit | misleading detail view | reconcile selected path against freshly loaded items | direct code audit |
| Archive failure left all chamber tabs outside the tab order | keyboard recovery failure | restore selected tab state on navigation failure | renderer E2E gate in Phase 1 |
| Settings focus trap could escape when focus was on the dialog container | modal keyboard leak | redirect unrecognized focus to first/last control | renderer E2E gate in Phase 1 |
| Active Symphony copy claimed exact deterministic replay despite unseeded synthesis | inaccurate product promise | current UI/wiki now explicitly says exact replay is not implemented | claim search and roadmap Phase 9 |
| Fixture tests shared one output directory | concurrent test deletion race | per-process bounded output directory | concurrent failure reproduced, then suite passed |

## 3. Independent post-render delta audit

The frozen screenshot matrix was then executed from an optimized binary under the isolated
`com.sortilune.desktop.baseline` identity. The audit did not treat 227 green screenshots as proof by
themselves: it re-read the capture harness, app-data boundaries, route/error contracts, HTTP
initialization, transient-state setup, generated report, and representative pixels.

| Finding missed by the first command gate | Repair | Re-verification |
|---|---|---|
| Theme changes made inside Settings did not refresh the header’s pressed indicator | theme subscription now refreshes both document theme and switch state | 227 layout records contain zero theme mismatches |
| Concurrent first HTTP calls could observe initialization-in-progress as failure and fall back to CSP-blocked browser fetch | one shared initialization promise serializes the Tauri HTTP import | native offline Symphony probe and final capture contain zero unexpected console errors |
| A transport that ignored `AbortSignal` could hang forever | timeout now rejects through `Promise.race` as well as aborting the transport | dedicated non-cooperative transport regression test; 27/27 tests |
| Beacon’s checksum button stayed disabled after typing because module state changed without rerendering the existing button | input handler updates the identified action’s disabled state | native live NIST checksum creation captured in all themes |
| Settings error toasts rendered behind the modal | toast layer raised above the Settings overlay | archive-open failure is visibly present in all three theme captures |
| Archive’s malformed-file warning ignored the bounded content container | dedicated bounded warning style | standard, minimum, and 200% screenshots reviewed |
| Symphony request errors forced horizontal scrolling and clipped essential URLs | horizontal overflow removed and message text wraps anywhere | failure screenshot reviewed; zero document/chamber horizontal overflow records |
| Constraint source errors were unlabeled and below the screenshot viewport | persistent `role="alert"` panel with stable class; harness scrolls it into view | alert visible in dark/light/high-contrast evidence |
| Transient failure captures could accidentally reuse a previous chamber’s toast or lose it before later themes | each transient failure is newly triggered and uniquely detected per theme; persistent errors use their actual panel contract | Oracle, Decider, Diary, Canvas, and Settings failure pixels reviewed in all themes |
| Diary and Beacon happy states initially survived on stale WebView2 localStorage | baseline now cleans WebView2 local data; Diary uses an explicitly labeled deterministic visual fixture; Beacon success is a separate clean live-NIST adjunct | clean bootstrap starts on Oracle; report records offline and live runs separately |
| Cleanup covered `%APPDATA%` but not WebView2 `%LOCALAPPDATA%` | exact-path validation and before/after cleanup for both roots | both report fields are `complete` and both directories are absent after exit |
| The live NIST adjunct was a brittle one-shot dependency | bounded three-attempt checksum/verification retries with hard failure and diagnostic text | final one-command reproduction completed both passes and exited zero |
| Legacy screenshot scripts launched a stale root executable and could pollute the normal app identity | obsolete scripts removed; the isolated harness is the sole screenshot path | no tracked script references the root executable or hard-coded workspace path |
| `simplify-land.mjs` hard-coded this workstation and scripts were only selectively linted | repository-relative paths and lint coverage for the entire scripts directory | full lint passes and the repository search has no hard-coded workspace path |
| The Diary autosave-failure fixture temporarily replaced an existing isolated record | fixture backs up and restores the record before later Archive captures | responsive Archive evidence contains the restored Diary detail |
| Raw expected failures were indistinguishable from regressions | report retains raw errors and separately classifies expected/unexpected console and request failures | four expected console errors, one expected blocked-chunk request, zero unexpected errors |

## 4. Closure evidence and verdict

- Clean frontend gate: `npm ci`, 27/27 tests, lint, production build, zero audit vulnerabilities,
  fixture generation/restore, and regenerated dependency census.
- Native gate: Rust format, locked check, clippy with warnings denied, 7/7 tests, and optimized portable
  production build.
- Renderer gate: one-command offline plus live-NIST capture, 227 PNGs/227 layout records, all theme
  and scaling profiles, eight route timing series, zero layout-gate findings, and zero unexpected
  console/page/request errors.
- Isolation gate: baseline roaming and local data cleanup complete; both directories absent; normal
  production archive unchanged at two pre-existing files.
- Native accessibility evidence: Computer Use exposed named tabs, theme toggles, Archive/Settings,
  headings, form controls, and chamber actions. Windows 10 native screenshot capture remained
  unavailable, so pixel evidence is from the same embedded native WebView2 renderer through CDP.

No Phase 0 code, integration, evidence, or reproduction finding remains open or waived. Planned
visual-system, architecture, and test-foundation work remains explicitly assigned to later roadmap
phases and is not misrepresented as already complete.
