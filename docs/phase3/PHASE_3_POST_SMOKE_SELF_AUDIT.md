# Phase 3 post-smoke independent self-audit

Date: 2026-07-13

Status: complete; no open Phase 3 integration finding

## Method

This audit began only after the original Today domain, renderer, and native smoke suites passed. It re-read the implementation directly and traced each connection from acquisition to final archive relation. Passing tests were treated as evidence, not as proof that the connections were complete.

## Connection map

| Boundary | Directly audited implementation | Closure evidence |
|---|---|---|
| Local date -> half-open UTC day | `time.ts` calendar validation, IANA lookup, binary first-instant search, DST offset | 23/25-hour and exact start/end tests |
| Day -> NIST request | `NistBeaconClient.fetchDay`, bounded decoder, exact `time/next` URL, timeout, 404/no-pulse and out-of-day rejection | official fixture, no-pulse, unsupported, oversized, out-of-day tests |
| Pulse -> verified root | deployed-profile serializer, SHA-512 output, certificate DER digest, RSA PKCS#1 v1.5/SHA-512 signature | official NIST pulse/certificate plus independent mutations |
| Root -> daily streams | RFC 5869 extract/expand, immutable v1 info labels, unbiased selection | RFC vectors, unique stream assertions, golden vectors |
| Streams -> DailyRecord | algorithm registry, schema, source snapshot, content snapshots, verification facts | schema checks, locale/DST/zone vectors, future v2 coexistence test |
| DailyRecord -> durable archive | deterministic logical identity, immutable batch write, concurrent-winner recovery, replay-on-read | one-write race, reopen, identity/output/duplicate corruption tests |
| Archive -> Today states | loading/new/unavailable/local/existing/alternate/corrupt render branches | full Today E2E and 15-image review matrix |
| Today -> chamber route | bounded persisted route params plus DailyRecord/project IDs | route-context tests and every chamber E2E handoff |
| Chamber action -> archive | explicit derived payload/provenance and `daily-record`/`project` relations | Oracle, Constraint, Diary, Canvas, Symphony saved-record assertions |
| Today -> receipt/reflection | public reproducibility JSON, manual-copy fallback, Diary entry point | keyboard dialog, receipt ID, Diary save and relation assertions |

## Findings discovered after green smoke tests

1. The application context wrapper discarded route parameters. It now forwards every bounded parameter to navigation; all five derived handoffs retain their inputs and relations.
2. Initial relation schema labels were not valid schema identifiers. They now use stable `sortilune.daily-record.v1` and `sortilune.project.v1` identifiers.
3. Today scanned the entire Archive. `ArchiveRepository.listChamber('today')` now confines lookup to the daily directory.
4. A schema-valid edited output could reopen as trusted. Repository lookup now replays day bounds, NIST/root linkage, context, salt, stream IDs/info/bytes, and outputs before returning a record.
5. Lookup returned the first valid match before seeing a later duplicate/corrupt candidate. It now scans the complete Today directory and fails closed on ambiguity.
6. The DailyRecord creation boundary trusted a caller-supplied verified NIST wrapper. It now independently requires the exact request URL/epoch, an in-day pulse, and four strict verified facts.
7. A concurrent immutable writer could win while the UI displayed the losing candidate. The UI now renders the archived winner returned by the repository.
8. A local alternate edition drew an unrelated fresh root. It now reuses the archived daily root and changes only the explicit edition derivation context.
9. Diary accepted regex-shaped impossible dates from route context. It now calls the shared calendar validator.
10. A sticky Today action surface overlaid lower chamber buttons. The redundant sticky behavior was removed and every lower action is directly clickable.
11. Live reverification could update a stale unmounted view. Lifecycle and prior-state guards now discard stale completion and report fetch errors without corrupting archived facts.
12. At 390 pixels, an explicitly expanded rail squeezed Today to an unusable column. The shell now forces compact presentation at 640 pixels and below without changing the stored preference.
13. One renderer assertion conflated below-fold placement with non-rendering. It now waits for existence, scrolls the result into view, and then verifies visibility.

Every finding was fixed before the final gates below were rerun.

## Final gate evidence

- Unit/integration: 81/81 pass.
- Today renderer E2E: 2/2 pass; strict offline failure, explicit fallback, one daily write, reopen without entropy, alternate edition, all five handoffs/relations, corruption fail-closed.
- Full renderer E2E: 13/13 pass; includes narrow forced-compact regression and automated accessibility.
- Native WebView2 E2E: 4/4 pass against the final debug desktop build.
- Rust: format/check/clippy clean; 18/18 tests pass.
- TypeScript, ESLint, seven schema checks, and built-in content checks: pass.
- Dependency audit: zero vulnerabilities.
- Portable release: pass at `src-tauri/target/release/sortilune.exe`.
- Production frontend: 536,907 / 548,864 bytes; no source maps.
- Windows executable: 6,486,528 / 7,340,032 bytes.
- Warm startup: 110.51 ms average, inside the Phase 0 +15% gate.
- Parent private memory: 5,920,358-byte average, below the 6 MiB watch line.
- Visual review: 15 captures, all three themes, standard/compact edges, unavailable and corrupt states; direct pixel review complete.

The native driver emits Windows-inapplicable executable-bit/`tauri-driver` diagnostics and a post-session mock cleanup warning after the passing session. These do not describe runtime failures: the Windows binary launches through the bundled driver and all four assertions finish. The installed Computer Use plugin was also attempted, but this chat host did not expose its native pipe. Native WebView2 automation plus original-resolution pixel inspection therefore provide the Phase 3 desktop evidence; no capability claim is made for unavailable manual automation.

## Conclusion

P3-01 through P3-17, every Phase 3 verification bullet, and the exit gate have concrete implementation and test evidence. No source/domain/repository/view/route/chamber/archive connection remains open or ambiguous.
