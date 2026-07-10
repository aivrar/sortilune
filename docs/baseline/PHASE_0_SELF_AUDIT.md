# Phase 0 Independent Post-Smoke Self-Audit

Status: code/integration audit passed after repairs; Phase 0 visual gate remains open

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

## 3. Remaining Phase 0 gate

No unresolved code finding from this audit is being waived. Phase 0 nevertheless remains incomplete because the in-app browser surface was unavailable, preventing fresh screenshots, visual-ready timing, first-navigation timing, and direct keyboard/theme/viewport smoke evidence. Historical screenshots are not substituted.

When the browser is available, the remaining sequence is:

1. capture every required initial/result/theme/viewport state;
2. record visual-ready and first-navigation timings;
3. run keyboard, focus, theme, Archive, Settings, and chamber smoke paths;
4. review screenshots for clipping, contrast, state mismatch, and stale claims;
5. repair any findings and rerun all affected checks;
6. rebuild the final portable candidate;
7. repeat this post-smoke audit delta before marking Phase 0 complete and committing its boundary.
