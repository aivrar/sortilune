# Phase 7 implementation map — portable result receipts

- Status: complete and verified
- Scope: P7-S1 through P7-S4 in the proportional completion scope
- Format: `sortilune.receipt/v1`

## User flow

An Archive detail or Project detail can export its complete local snapshot as readable JSON. The receipt carries a deterministic SHA-256 value and explicit limitations. The Beacon verifier accepts a pasted receipt or a selected JSON file and reports intact, changed, unsupported-version, or malformed states.

## Proportional design

- One receipt schema covers normalized Archive results and pure Project handoff summaries.
- Sortilune canonical JSON v1 recursively sorts object keys, preserves array order and string bytes, rejects non-JSON/non-finite/cyclic/deep content, and uses UTF-8 SHA-256.
- The checksum is change detection only. It is not a signature, proof of authorship, or trusted timestamp.
- Existing browser file selection and download behavior is reused; no new native permission or production dependency is added.
- Scheduled future-pulse ceremonies are retired because they serve adversarial organizer fairness, outside this trusted personal application's use case.

## Verification and audit

Focused tests cover canonical stability, intact and changed receipts, unsupported and malformed input, and the complete Beacon UI transition. The independent audit traces Archive/Project snapshot creation through export and Beacon parse/schema/integrity display without relying on the tests.
