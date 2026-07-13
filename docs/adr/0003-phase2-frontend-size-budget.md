# ADR 0003: Bound the completed Phase 2 frontend at 440 KiB

Date: 2026-07-13

Status: accepted

## Context

The pre-approval Phase 2 candidate used 426,904 of the 430,080-byte frontend budget. The approved post-action rollout then converted Constraint, Canvas, Beacon, and all six Lottery tools to the shared result, action, and provenance architecture. The final implementation adds transactional action locks, committed Repeat inputs, stale-navigation cancellation, truthful loading/error/result states, deterministic renderer coverage, and result-first layouts.

After factoring the repeated Lottery Save/Export lifecycle into one shared controller and completing the independent audit fixes, the production `dist` is 438,263 bytes without source maps. That is 11,359 bytes (2.66%) above the pre-rollout candidate and 8,183 bytes above the former 420 KiB ceiling. The optimized Windows executable remains below its separate 7 MiB limit.

The expansion research requires a blocking size budget at every phase; it does not require one unchangeable number for the entire expansion. Any change must be explicit, bounded, measured, and must not conceal a dependency or asset regression.

## Decision

Set the Phase 2 raw production frontend budget to 440 KiB (450,560 bytes).

- The gate continues to count every production file in `dist` and rejects source maps.
- The 440 KiB number leaves 12,297 bytes (2.73%) of headroom above the audited candidate.
- The Windows executable budget remains 7 MiB and independently blocking.
- Startup and memory measurements remain independent gates; this decision does not waive them.
- Later phases inherit 440 KiB as the blocking ceiling unless another measured ADR explicitly changes it.

## Alternatives considered

### Remove result-state safety and accessibility behavior

Rejected. The excess is distributed across the four converted chamber families and their styling, not an accidental runtime dependency. Removing transaction locks, cancellation guards, error states, provenance, or accessible result actions would trade a small bounded size increase for correctness regressions.

### Replace Vite's Oxc minifier with Terser

Rejected after measurement. Terser 5.49.0 produced a larger production frontend for this codebase and was removed; no dependency was retained.

### Merge all chamber chunks

Rejected after measurement. Aggressive manual chunking still missed the former ceiling and would make opening one chamber load unrelated chamber code, weakening the established lazy-loading boundary.

### Keep 420 KiB and silently exclude files

Rejected. The gate must continue measuring the complete production frontend.

## Consequences

- The completed rollout can retain its tested safety and accessibility behavior.
- The budget change is visible in code, this decision record, and Phase 2 evidence.
- A future increase cannot cite this ADR as an open-ended waiver.
- The final Phase 2 candidate must still pass the 450,560-byte frontend gate, the 7 MiB executable gate, startup measurement, native smoke tests, and the independent post-smoke audit.

## Evidence

- Pre-rollout candidate: 426,904 / 430,080 bytes.
- Final post-audit candidate: 438,263 / 450,560 bytes.
- Increase from pre-rollout candidate: 11,359 bytes (2.66%).
