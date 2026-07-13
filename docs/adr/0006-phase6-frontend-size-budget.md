# ADR 0006: Phase 6 frontend size budget

- Status: accepted
- Date: 2026-07-13
- Decision owners: Sortilune maintainers
- Related plan: Phase 6 creative Projects

## Context

Phase 5 completed at 660,047 bytes under a 672 KiB ceiling. Phase 6 adds the complete Projects workspace: three pinned workflow templates, validated and atomic project persistence, restart/resume behavior, ordered multi-chamber coordination, Archive-first recovery, compact chamber context, Archive project timelines, responsive styling, and a Phase 11 handoff model.

The first complete Phase 6 production build measures 743,646 bytes. That is an 83,599-byte (12.7 percent) increase over Phase 5. The increase contains no new runtime dependency or bitmap asset. Projects remains a separate 15,869-byte lazy UI chunk; the remainder is the shared project repository/service, generated schema contract, chamber/Archive integration, and styling required by the feature.

An attempted compact handwritten replacement for the generated Project schema validator increased the measured build to 746,014 bytes because the existing standalone validators already share runtime helpers. The duplicate validator was removed. Removing Project recovery, responsive UI, Archive integration, or validation would reduce the feature's correctness or visible quality rather than eliminate accidental weight.

## Decision

Set the Phase 6 complete production-frontend budget to 752 KiB (770,048 bytes).

- The measured build must remain at or below 770,048 bytes.
- The gate continues to count every production file in `dist` and rejects source maps.
- This leaves 26,402 bytes (3.4 percent of the ceiling) above the audited Phase 6 candidate.
- The 7 MiB Windows executable budget remains unchanged and independently blocking.
- Later feature phases must record another measured decision before raising this limit.

## Consequences

The budget accounts honestly for the complete user-visible Projects workflow without retaining a second validator or weakening data preservation, accessibility, or layout behavior. It still catches an accidental new dependency, duplicated generated validator, source map, or comparable asset regression.

## Evidence

- Phase 5 production frontend: 660,047 bytes.
- Phase 6 production frontend: 743,646 bytes.
- Phase 6 increase: 83,599 bytes (12.7 percent).
- Project UI lazy chunk: 15,869 bytes (4,833 bytes gzip).
- Rejected compact-validator experiment: 746,014 bytes.
- Dependency audit: zero known vulnerabilities.
- Windows executable before the final Phase 6 rebuild: 6,838,272 bytes, below the unchanged 7 MiB ceiling.
