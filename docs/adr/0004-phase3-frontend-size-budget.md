# ADR 0004: Bound the completed Phase 3 frontend at 536 KiB

Date: 2026-07-13

Status: accepted

## Context

Phase 2 closed at 438,263 bytes under the 450,560-byte limit in ADR 0003. Phase 3 adds a real recurring workspace rather than another chamber skin: strict NIST pulse decoding and cryptographic verification, certificate caching, exact IANA local-day boundaries, RFC 5869 HKDF, a versioned DailyRecord schema and replay registry, nine independent derivation streams, immutable repository behavior, a responsive Today composition, receipt and verification states, and five route-aware chamber handoffs.

The final post-audit production build is 536,907 bytes without source maps, an increase of 98,644 bytes (22.51%) from completed Phase 2. The new lazy `today` chunk is 41,125 bytes. The remaining increase is distributed across the DailyRecord validator/domain shared with the archive boundary, Today and Symphony styling, and small integrations in Oracle, Constraint, Diary, Canvas, Symphony, navigation, and repository code. No runtime dependency was added. The complete optimized Windows executable is 6,486,528 bytes, below its independent 7 MiB ceiling.

The previous 440 KiB ceiling therefore fails for intended Phase 3 capability, not because of source maps, stale build output, a new framework, embedded media, or an accidental dependency.

## Decision

Set the Phase 3 raw production frontend budget to 536 KiB (548,864 bytes).

- The gate continues to count every production file under `dist` and rejects source maps.
- The limit leaves 11,957 bytes (2.23%) of bounded headroom above the audited candidate.
- Today remains lazy-loaded; opening an existing chamber does not load its 41,125-byte workspace chunk.
- The Windows executable budget remains 7 MiB and independently blocking.
- Startup and memory measurements remain independent gates.
- Later phases inherit 536 KiB unless another measured ADR explicitly changes it.

## Alternatives considered

### Remove strict verification or replay evidence

Rejected. Dropping independent verification facts, the supported deployed NIST profile, golden vectors, derivation labels, schema validation, or archived content snapshots would make the daily result smaller but no longer reproducible or auditable.

### Reuse the Phase 2 placeholder or load Today eagerly

Rejected. The placeholder does not satisfy Phase 3, while eager loading would harm startup and make every chamber pay for the Today domain. The implemented workspace is isolated in a lazy route chunk.

### Exclude generated validators or selected chunks from measurement

Rejected. Every shipped byte remains inside the gate. The size report continues to inspect the complete production directory.

### Add a compression-only or minifier dependency

Rejected. The raw-size gate intentionally detects shipped complexity independently of transfer compression, and no new runtime/build dependency is warranted for a bounded, measured feature increase.

## Consequences

- Phase 3 keeps its deterministic and fail-closed behavior without concealing its cost.
- The 22.51% phase increase is explicit and reviewable rather than silently absorbed.
- Future phases receive only 11,957 bytes of headroom and must profile or record another bounded decision.
- The final Phase 3 candidate must still pass renderer, native WebView2, portable build, startup, accessibility, corruption, offline, and independent self-audit gates.

## Evidence

- Completed Phase 2 frontend: 438,263 / 450,560 bytes.
- Phase 3 audited frontend: 536,907 / 548,864 bytes.
- Increase from completed Phase 2: 98,644 bytes (22.51%).
- Phase 3 lazy Today chunk: 41,125 bytes.
- Optimized Windows executable: 6,486,528 / 7,340,032 bytes.
