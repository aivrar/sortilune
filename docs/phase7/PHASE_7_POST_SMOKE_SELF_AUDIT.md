# Phase 7 independent post-smoke source audit

- Audited: 2026-07-13
- Result: pass; no unresolved finding

## Direct connection trace

1. Archive detail exports the normalized versioned record snapshot; Project detail exports the existing pure ordered handoff model.
2. Receipt creation clones content, bounds metadata, canonicalizes JSON recursively, computes SHA-256, validates the final envelope, and only then starts the download.
3. Canonicalization preserves array order and string bytes, sorts object keys using JavaScript UTF-16 ordering, and rejects non-finite, non-JSON, cyclic, excessive, or invalid-surrogate content.
4. Beacon accepts pasted JSON or a bounded selected file. Version detection happens before schema validation so future versions report unsupported rather than corrupted.
5. Verification removes only the integrity field, recomputes the same canonical bytes, and distinguishes intact from changed content without a network call.
6. Existing Beacon-entry verification still follows its original NIST re-fetch path; receipt handling does not alter that behavior.
7. Exported data is rendered only as text and JSON. No receipt field is inserted as HTML or executed.

## Findings fixed during the audit

- Verification output appeared above the current scroll anchor. Beacon now focuses and scrolls the result into view after the operation.
- Asset references are not embedded in JSON. Every receipt now states that limitation, and Beacon displays all receipt limitations.

The source trace found no hidden storage, source-record mutation, new permission, or unsupported authenticity claim.
