# ADR 0002: Bound and accept the Phase 2 parent-process private-memory step

- Status: accepted
- Date: 2026-07-13
- Owners: Sortilune maintainers
- Roadmap task: Phase 2 performance verification

## Context

The expansion research requires optimized executable, startup, and memory measurements not to regress more than 15% from Phase 0 without a recorded decision. The exact Phase 2 portable release remains below its binary and frontend budgets, and its warm process-to-window average remains within the 15% startup limit. The Windows parent process's private-memory average is 5,763,072 bytes, however, versus the Phase 0 record's 4,830,822 bytes: a 19.3% relative increase and a 932,250-byte absolute increase.

This metric covers the Tauri parent process only. It is not total application memory and excludes WebView2 child processes. The working-set average increased 4.5%, from 21,413,069 to 22,383,002 bytes. The retained app is still small in absolute terms, but the percentage exception must not be hidden behind passing startup or size checks.

The current measurement is committed at `docs/phase2/metrics/windows-startup-2026-07-13.json`; the Phase 0 comparison is `docs/baseline/metrics/windows-startup-2026-07-10.json`.

## Decision drivers

- Preserve Phase 1's native archive transaction, rollback, confinement, and startup cleanup guarantees.
- Keep startup, binary size, and working set bounded on the Windows reference machine.
- Treat a low-denominator percentage exception explicitly rather than weakening or deleting the metric.
- Keep the exception reversible and force later phases to remeasure it.

## Considered options

### Option A: Block Phase 2 until parent private memory is below the original 15% line

This keeps one relative threshold mechanically uniform, but no isolated defect or unbounded allocation was found. Removing required archive safety work or changing allocators solely to recover less than 1 MiB would create more correctness and portability risk than the measured benefit.

### Option B: Accept one bounded exception and retain a hard watch line

This preserves the safety foundation, records the miss, and prevents it from becoming an open-ended waiver. Startup, working set, frontend size, and executable size remain independently blocking.

### Option C: Drop private memory from phase evidence

This would make the green report easier but would contradict the research record and remove useful regression evidence.

## Decision

Choose Option B. Accept the Phase 2 Windows parent-process private-memory average of 5,763,072 bytes as a bounded checkpoint exception.

Until ADR 0002 is revisited, the optimized parent-process private-memory average must remain at or below 6 MiB (6,291,456 bytes) on the reference workflow. Any later increase above that line, or more than 5% above this accepted checkpoint in two comparable runs, reopens the decision. The original Phase 0 comparison remains visible through Phase 12; this decision does not redefine the historical baseline.

This ADR makes no claim about total WebView2 process-tree memory. Phase 12 must add and record a process-tree measurement before release hardening is complete.

## Consequences

### Positive

- Required native archive safety behavior remains intact.
- The exception is explicit, small in absolute terms, and capped.
- Warm startup, parent working set, frontend size, and executable size remain blocking independent gates.

### Negative

- Parent private memory exceeds the original relative target by 4.3 percentage points.
- The current script cannot yet report the complete WebView2 process tree.

### Follow-up

- Rerun the five-sample Windows measurement after each phase that changes native dependencies or startup work.
- Add parent-plus-WebView2 process-tree memory measurement in P12-12.
- Reopen this ADR if the 6 MiB or 5% watch line is crossed.

## Verification

- Optimized frontend: 426,904 / 430,080 bytes.
- Optimized executable: 6,457,856 / 7,340,032 bytes.
- Warm process-to-window average: 106.96 ms versus 100.22 ms at Phase 0, a 6.7% increase and within the 15% limit.
- Warm maximum: 126.26 ms versus 155.76 ms at Phase 0.
- Parent working-set average: 22,383,002 bytes, 4.5% above Phase 0.
- Parent private-memory average: 5,763,072 bytes, below the new 6 MiB watch line.
- `npm run tauri:build:portable`, the native WebView2 suite, and all Rust gates pass for the measured candidate.

### Post-approval final candidate remeasurement

- Optimized frontend: 438,263 / 450,560 bytes under the bounded budget in ADR 0003.
- Optimized executable: 6,461,952 / 7,340,032 bytes.
- Warm process-to-window average: 93.76 ms, 6.4% faster than the 100.22 ms Phase 0 baseline.
- Warm maximum: 107.02 ms versus 155.76 ms at Phase 0.
- Parent working-set average: 22,394,470 bytes, 4.6% above Phase 0 and within the existing gate.
- Parent private-memory average: 5,787,648 bytes, below the 6 MiB watch line.
- The final five-sample record is `docs/phase2/metrics/windows-startup-2026-07-13.json`.

### Phase 3 checkpoint remeasurement

- Optimized frontend: 536,907 / 548,864 bytes under ADR 0004.
- Optimized executable: 6,486,528 / 7,340,032 bytes.
- Warm process-to-window average: 110.51 ms, 10.27% above the 100.22 ms Phase 0 baseline and within the 15% gate.
- Warm maximum: 138.79 ms versus 155.76 ms at Phase 0.
- Parent working-set average: 22,396,109 bytes, effectively unchanged from the completed Phase 2 checkpoint.
- Parent private-memory average: 5,920,358 bytes, 2.29% above the Phase 2 checkpoint and below the 6 MiB watch line.
- The five-sample record is `docs/phase3/windows-startup-2026-07-13.json`.

## Reversal plan

No data format depends on this decision. If later profiling identifies a safe reduction, remove it, rerun the same measurement, and supersede this ADR with the restored relative threshold. Native archive records remain unchanged.
