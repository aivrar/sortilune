# Phase 2 post-approval implementation and independent audit

Date: 2026-07-13

Status: complete; implementation, exhaustive smoke testing, and the separate direct code audit all passed.

## Scope and method

This audit was performed after the approved visual treatment was rolled through every existing chamber. It was intentionally separate from the smoke run. The audit traced each result from its committed request through rendering, provenance, actions, archive/export serialization, asynchronous locks, and unmount behavior, then reran every affected gate after fixes.

## Chamber connection map

| Chamber | Result and actions | Provenance | Persistence/export connection | Audit result |
| --- | --- | --- | --- | --- |
| Oracle | `ResultStage` + `ActionBar` | Full entropy disclosure | Versioned Archive record and illustration asset | Connected |
| Decider | `ResultStage` + `ActionBar` | Full decision provenance | Versioned decision receipt; Repeat uses committed question/options/weights | Connected |
| Diary | `ResultStage` + `ActionBar` | Prompt provenance | Logical-key versioned Archive save | Connected |
| Constraint | `ResultStage` + `ActionBar` | Draw provenance | Accept and Pass produce versioned records; Pass archives before repeating the committed request | Connected |
| Canvas | `ResultStage` + `ActionBar` | Seed provenance | Transactional JSON + SVG archive batch; PNG export and desktop wallpaper; Repeat uses committed generator/source | Connected |
| Symphony | `ResultStage` + `ActionBar` | Not yet applicable to the current prose-only log | Session save retained; complete replay provenance belongs to Phase 9 | Connected within Phase 2 scope |
| Beacon | `ResultStage` + `ActionBar` | Exact NIST pulse disclosure | Versioned checksum record; verifier re-fetches and recomputes without claiming a timestamp | Connected |
| Lottery: Coin | Shared Lottery result/action shell | Draw provenance | Versioned `lottery-coin` record and optional receipt export | Connected |
| Lottery: Dice | Shared Lottery result/action shell | Draw provenance | Versioned `lottery-dice` record; Repeat uses committed count/sides | Connected |
| Lottery: Wheel | Shared Lottery result/action shell | Draw provenance | Versioned `lottery-wheel` record; Repeat uses committed options | Connected |
| Lottery: Name Picker | Shared Lottery result/action shell | Draw provenance | Versioned `lottery-name-picker` record; Repeat uses committed names/count | Connected |
| Lottery: Number | Shared Lottery result/action shell | Draw provenance | Versioned `lottery-number` record; Repeat uses committed range/count | Connected |
| Lottery: Shuffle | Shared Lottery result/action shell | Draw provenance | Versioned `lottery-shuffle` record; Repeat uses committed items | Connected |

Static enforcement in `tests/phase2-shell.test.js` fails if a current chamber bypasses the shared result/action architecture, a configurable Lottery tool stops binding Repeat to `r.request`, a legacy receipt label returns, or stale Lottery host cleanup can unmount a newer picker instance.

## Independent audit findings fixed

1. **Lottery stale module cleanup:** a completed older load could call a module-global `unmount()` after ownership changed. The redundant post-mount cleanup was removed and a static lifecycle regression guard was added.
2. **Constraint Repeat request drift:** `Pass & repeat` archived the displayed result but drew with the editable draft category state. Draw errors and successful results now retain the request snapshot; Retry and Pass repeat that committed snapshot.
3. **Beacon Verify enablement:** the Verify action was not enabled when a user first entered JSON. Its input handler now updates the action state immediately.
4. **Beacon cross-mode result styling:** a result retained in the inactive tab could reorder the active tab as though it also had a result. Result-first state is now scoped to the active compose/verify mode.
5. **Beacon input-reset styling:** editing a completed verification removed the result node but left the outer result-first class. Both workflow and frame state now clear together.
6. **Hidden post-action controls:** Constraint introduction/configuration, Canvas artwork height, and Beacon introduction order could push the result action bar outside the intended first result viewport. Result-first ordering and bounded artwork height were corrected and all migrated action bars gained required-visibility assertions.
7. **Lottery history keyboard access:** the fuller six-tool state caused the Recent list to overflow without a keyboard-focusable scroll region. The list now has a name and tab stop; inactive rows no longer pretend to be clickable, while the optional interactive path has complete Enter/Space semantics.
8. **Archive payload evidence:** earlier renderer smoke covered result labels but did not prove every important serialization connection. The final suite decodes written JSON batches, checks Constraint disposition/request data, Canvas SVG assets and provenance, Beacon pulse payload/provenance, all six Lottery record types, and Dice committed parameters.
9. **Native archive evidence:** the earlier WebView2 smoke navigated to Archive without creating a record. The final native test selects System randomness through Settings, writes a real Constraint record, reloads Archive, and opens the exact restored payload under the isolated `com.sortilune.desktop.wdio` identifier.
10. **Review determinism:** Beacon HTTP was replaced only inside the isolated review session, Shuffle used an unambiguous primary-action selector, and top-state captures assert zero scroll plus visible action bars.
11. **Frontend size:** direct profiling and shared Lottery action factoring reduced duplication. The remaining bounded Phase 2 increase is documented in ADR 0003; the final frontend remains below 440 KiB.

All findings were fixed before Phase 2 was marked complete. No finding was waived.

## Final gate evidence

| Gate | Final result |
| --- | --- |
| Clean dependency install | 588 packages installed from the lockfile; success |
| Node unit/integration/contract tests | 61/61 pass |
| Built-in content and generated schemas | Current and reproducible |
| TypeScript and ESLint | Pass |
| Dependency audit | 0 vulnerabilities |
| Production frontend build | Pass |
| Renderer WebDriverIO | 12/12 pass |
| Renderer accessibility | No serious or critical axe findings in covered shell, result, dense-history, and theme states |
| Visual capture | 89/89 expected captures; 27/27 required action bars visible; 0 clips, fixture pollution, or selection failures |
| Rust format/check/clippy | Pass with warnings denied |
| Rust tests | 18/18 pass |
| Native debug build | Pass |
| Native WebView2 | 4/4 pass, including real archive write and restoration |
| Portable optimized build | Pass |
| Frontend size | 438,263 / 450,560 bytes |
| Optimized executable size | 6,461,952 / 7,340,032 bytes |
| Warm process-to-window average | 93.76 ms versus 100.22 ms at Phase 0 |
| Warm process-to-window maximum | 107.02 ms versus 155.76 ms at Phase 0 |
| Parent working-set average | 22,394,470 bytes; within the Phase 0 regression gate |
| Parent private-memory average | 5,787,648 bytes; below ADR 0002's 6 MiB cap |

The final startup samples are in `docs/phase2/metrics/windows-startup-2026-07-13.json`. ADR 0002 retains the bounded parent-memory decision and ADR 0003 records the bounded frontend-size decision.

## Direct closeout checks

- Every existing chamber reaches `ResultStage` and `ActionBar` through its direct module or the shared Lottery shell.
- Every entropy-derived Phase 2 result with a structured provenance object reaches `ProvenanceDisclosure`; Symphony's replay-grade provenance remains explicitly owned by Phase 9.
- No legacy top-tab implementation, legacy result-action wrapper, or `Export receipt PNG` label remains.
- Save success is never shown before the archive transaction resolves.
- Repeat is locked for the complete transaction and uses committed inputs where configuration exists.
- Clear removes only the displayed result and never deletes an archived record.
- Async completion paths verify active context/lifecycle before mutating the current view.
- The production Tauri identifier is unchanged; native automation uses a separate test-only identifier.

The optional Computer Use service was installed but its Windows control pipe was unavailable during final closeout. It is not counted as a passing gate. Native UI behavior is instead evidenced by the embedded WebView2 suite and the approved 89-capture review matrix.

## Conclusion

P2-17, P2-18, every Phase 2 verification item, and the Phase 2 exit gate are satisfied. Phase 3 may begin.
