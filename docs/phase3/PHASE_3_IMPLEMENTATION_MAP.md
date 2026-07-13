# Phase 3 implementation map: Today and the daily constellation

Date: 2026-07-13

Status: execution map; no Phase 3 gate is complete until the post-smoke independent audit is closed

## 1. Protocol facts fixed before implementation

- NIST Beacon 2.0 is still identified by NIST as beta/work in progress. Network availability and profile compatibility are runtime conditions.
- `/beacon/2.0/pulse/time/next/<epoch-ms>` returns the next pulse after the supplied POSIX millisecond value; a missing pulse is a 404.
- A shared day accepts a response only inside `[local day start, next local day start)`. A later pulse is not borrowed.
- The deployed NIST v2 API profile uses SHA-512, RSA PKCS#1 v1.5, four-byte big-endian field-length prefixes, four-byte external status, direct signature-byte concatenation for `outputValue`, and SHA-512 of certificate DER bytes for `certificateId`.
- The profile is locked by NIST chain 1, pulse 220394 and its certificate. Both output recomputation and signature verification must pass that fixture.
- HKDF follows RFC 5869 exactly. The RFC SHA-256 vectors are blocking tests. Daily stream labels are immutable `sortilune/today/v1/<stream>` values.
- Beacon output is public reproducibility material, never a secret key.

Primary references:

- [NIST Beacon 2.0 API](https://csrc.nist.gov/projects/interoperable-randomness-beacons/beacon-20)
- [NIST Beacon 2.0 schema](https://csrc.nist.gov/csrc/media/Projects/interoperable-randomness-beacons/documents/certificate/beacon-2.0.xsd)
- [Draft NISTIR 8213](https://nvlpubs.nist.gov/nistpubs/ir/2019/NIST.IR.8213-draft.pdf)
- [RFC 5869](https://www.rfc-editor.org/rfc/rfc5869)

## 2. Immutable contracts

The implementation adds these versioned boundaries:

1. `nist-beacon-v2-api-2019/v1`: bounded pulse decoding, exact deployed serialization, output recomputation, certificate digest, and signature verification.
2. `sortilune.today/v1`: date/time-zone/edition normalization and independent HKDF streams.
3. `sortilune.daily-record/v1`: replayable source snapshot, content snapshots, derivation labels, outputs, and independent verification facts.
4. An algorithm registry that rejects unknown versions as unsupported and retains v1 replay.
5. Route context containing only bounded explicit values plus DailyRecord/project relation identifiers.

Locale formatting is presentation-only. IDs, local date keys, time-zone bounds, HKDF context, selections, and archive logical keys never consume locale-formatted text.

## 3. Execution slices

### Slice A: strict source and cryptography

- Add bounded NIST response decoding and local-day request semantics.
- Add exact deployed-profile serialization and SHA-512/RSA verification.
- Add bounded PEM/DER/SPKI decoding and certificate cache-by-digest.
- Add independent verification fact states and live-refetch comparison.
- Lock with official fixture mutations for every failure mode.

### Slice B: deterministic daily domain

- Add RFC 5869 HKDF-SHA-256 and vectors.
- Add robust IANA time-zone day bounds, including 23-hour and 25-hour days.
- Add DailyRecord schema/types and algorithm registry.
- Derive independent Oracle, Constraint, Diary, Canvas, and Symphony streams.
- Add golden records for multiple zones, DST boundaries, and Unicode locales.

### Slice C: durable lifecycle

- Add `today` to archive repositories without changing legacy records.
- Save one immutable DailyRecord per date/time-zone/edition/source logical key.
- Reopen without entropy or mutation; represent corrupt records as a recoverable state.
- Preserve the old route on upgraded settings while setting Today only for genuinely new installations.

### Slice D: Today experience

- Replace the placeholder with loading, strict unavailable, new, existing, local fallback, alternate edition, and corrupt states.
- Render one responsive constellation composition with a visual hierarchy, not six equal cards.
- Expose source/verification facts, a receipt copy action, and an evening reflection entry point without streak language.

### Slice E: chamber handoff and relations

- Route explicit derived inputs into Oracle, Constraint, Diary, Canvas, and Symphony.
- Do not archive a chamber record merely by opening it.
- When the user acts/saves, add `daily-record` and optional `project` relations.
- Test the complete Today -> chamber action -> Archive relation chain.

### Slice F: gate and independent audit

- Run schema/content/type/lint/unit/build/dependency/Rust checks.
- Run renderer accessibility, keyboard, offline, timeout, corruption, reflow, theme, and screenshot matrices.
- Run the portable Windows build through native WebView2 automation and Computer Use visual inspection.
- Re-measure frontend, executable, startup, working set, and private bytes; document any bounded budget change in an ADR.
- After all smoke tests pass, map every source -> domain -> repository -> view -> chamber -> archive connection directly in code. Fix and rerun every affected gate before checking Phase 3 tasks.

## 4. Blocking evidence matrix

| Risk | Required evidence |
|---|---|
| Wrong NIST serialization | Official pulse output and RSA signature match; one-field mutations fail independently |
| Certificate substitution | DER digest mismatch fails before signature status can become verified |
| Cross-day borrowing | Boundary tests for exact start, exact end, no pulse, 23-hour day, and 25-hour day |
| Stream coupling | Changing one stream label changes only that output; every label is unique |
| Locale instability | Golden record is identical under at least Latin, Arabic, and Japanese presentation locales |
| Silent fallback | Strict failure shows an explicit choice; no archive write or random generation occurs first |
| Duplicate daily records | Reopen returns the existing first edition; alternate edition has a distinct immutable identity |
| False verification badge | Schema, output, certificate, signature, refetch, and adjacent links render as separate facts |
| Lost provenance | Receipt and Archive preserve pulse, request time, day bounds, time zone, algorithm, labels, content snapshots, and verification |
| Broken relation | Native test opens a Today-derived chamber, performs its action, and resolves the stored `daily-record` target |

## 5. Completion rule

Phase 3 is not complete because unit or smoke tests pass. It is complete only after the separate direct-code audit finds no open integration gap and the roadmap's P3-01 through P3-17 tasks, verification bullets, and exit gate all have concrete recorded evidence.
