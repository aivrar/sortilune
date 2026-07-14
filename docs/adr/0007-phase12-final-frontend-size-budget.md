# ADR 0007: Phase 12 final frontend size budget

- Status: accepted
- Date: 2026-07-13
- Decision owners: Sortilune maintainers
- Related plan: Phase 12 Windows release completion

## Context

Phase 6 closed at 743,646 production frontend bytes under the 752 KiB budget recorded in ADR 0006. The completed expansion plus real-world follow-up corrections now measures 850,357 bytes, an increase of 106,711 bytes (14.4 percent) from Phase 6.

The intervening product scope is visible and intentional: portable result receipts and verification, local Practice plans and Archive outcomes, complete deterministic Symphony scores with replay/WAV/MIDI export, and the Journal model/workspace/self-contained HTML renderer. The final production build has no source maps. Practices and Journal remain lazy route chunks; Symphony contains its local score/audio encoders. No new production npm dependency was added by Phases 7–12.

The optimized Windows executable is 6,907,392 bytes and remains within the unchanged 7 MiB binary ceiling. `npm audit` reports zero known vulnerabilities. Direct dependency review found every production package has an active runtime use.

Removing model validation, offline export encoders, privacy controls, or route implementations would reduce delivered correctness or capability rather than eliminate accidental weight. The release scan found no duplicated framework, bitmap bundle, source map, or obsolete route implementation to remove.

## Decision

Set the completed expansion’s production frontend budget to 864 KiB (884,736 bytes).

- The measured release must remain at or below 884,736 bytes.
- The gate continues to count every file under `dist` and rejects production source maps.
- The ceiling leaves 39,431 bytes (4.7 percent) above the audited candidate.
- The Windows executable budget remains 7 MiB (7,340,032 bytes).
- A future increase requires another measured decision; the release documentation must not advertise a hard-coded binary size that can silently become stale.

## Evidence

- Phase 0 frontend: 344,748 bytes.
- Phase 6 frontend: 743,646 bytes.
- Phase 12 frontend after follow-up: 850,357 bytes.
- Phase 6 → final increase: 101,659 bytes (13.7 percent).
- Phase 12 optimized Windows executable: 6,907,392 bytes.
- Largest production CSS asset: 104,199 bytes.
- Largest renderer chunk: 351,644 bytes; route features remain split into lazy chunks.
- Production source maps: none.
- npm vulnerabilities: zero.
