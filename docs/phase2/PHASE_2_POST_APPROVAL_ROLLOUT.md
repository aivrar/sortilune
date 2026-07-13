# Phase 2 post-approval rollout map

Date: 2026-07-13

Status: prepared, not started. P2-21 requires explicit visual approval before this treatment is applied to the remaining chambers.

## Purpose

This map fixes the exact boundary of P2-17, P2-18, and the Phase 2 exit gate. It is based on a direct code-level inventory of every current chamber and does not authorize or record visual approval.

## Current primitive coverage

| Chamber | ResultStage | ActionBar | ProvenanceDisclosure | Approval-checkpoint status |
| --- | --- | --- | --- | --- |
| Oracle | Yes | Yes | Yes | Reviewed pilot |
| Decider | Yes | Yes | Yes | Reviewed pilot |
| Diary | Yes | Yes | Yes for its entropy-derived prompt | Reviewed pilot |
| Symphony | Yes | Yes | Not yet applicable to the current prose-only session log | Reviewed pilot |
| Constraint | No | No | Yes through the legacy shared helper | Awaiting rollout |
| Canvas | No | No | Yes through the legacy shared helper | Awaiting rollout |
| Beacon | No | No | No on its sealed result | Awaiting rollout |
| Lottery | No across its six tools | No across its six tools | Yes through its shared helper | Awaiting rollout |

The remaining Lottery tools are Coin, Dice, Wheel, Name Picker, Number, and Shuffle. The Lottery family is one rollout unit because its result composition, receipt export, archive save, and provenance rendering are shared behavior.

Symphony's current Phase 2 surface has no structured per-result provenance object to disclose. Phase 9 explicitly owns capture of source event IDs and complete musical parameters. The Phase 2 rollout must not invent partial provenance or imply deterministic replay before that work is complete.

## Required conversions

### Constraint

- Wrap successful draws and draw errors in `ResultStage` with truthful `result` and `error` states.
- Use `ActionBar` for the disposition controls while preserving the honesty invariant that Pass is archived before another draw occurs.
- Keep the drawn constraint as the visual focal point and recede category configuration only after a result exists.
- Use canonical action words without hiding the domain consequence: `Accept & save`, `Pass & repeat`, and `Clear`.
- Lock all disposition actions while an archive write or repeated draw is in flight.

### Canvas

- Wrap generated artwork, metadata, provenance, and errors in `ResultStage`.
- Move `Save`, `Export`, `Set as wallpaper`, and `Repeat` into `ActionBar`; use the same primary/secondary ordering as the approved pilots.
- Preserve the full SVG asset and entropy provenance in archive writes.
- Make the artwork the focal point after generation while keeping visualization and source configuration reachable.
- Keep the desktop-only wallpaper action visibly unavailable or safely explained outside a Tauri runtime.

### Beacon

- Render a created checksum as a result stage instead of nesting it inside the compose configuration panel.
- Add a `ProvenanceDisclosure` derived from the exact NIST pulse that participates in the checksum.
- Use `ActionBar` for `Save` and `Clear` on a created checksum.
- Render verification progress, success, and failure with truthful `loading`, `result`, and `error` result-stage states.
- Preserve the existing product claim: checksum verification checks internal consistency and does not prove creation time.
- Prevent compose, save, clear, and verify actions from racing their own asynchronous transactions.

### Lottery family

- Introduce one shared Lottery result-shell helper built from `ResultStage`, `ActionBar`, and `ProvenanceDisclosure` rather than duplicating six wrappers.
- Preserve tool-specific focal content and receipt summaries while standardizing `Save`, `Export`, and `Repeat` placement and wording.
- Recede each tool's configuration after a result without removing keyboard access to it.
- Keep ceremony timing and winner selection bound to the already-resolved entropy result.
- Lock result and repeat actions for the complete reroll transaction.
- Preserve each tool's current archive payload and receipt provenance exactly.

## Action contract

| Action | Canonical label | Placement | Rule |
| --- | --- | --- | --- |
| Save current artifact | `Save` | Primary group | Never implies success until the archive write resolves |
| Export a portable artifact | `Export` | Secondary group | Include format detail in accessible description when useful |
| Run the same operation again | `Repeat` | Secondary group | Repeat the committed result inputs, not partially edited draft state |
| Remove the displayed result | `Clear` | Secondary group | Must not silently delete an archived record |
| Return from a result-only view | `Back` | Secondary group | Restores focus to the control that opened the result view |
| Reveal provenance | `Details` through the disclosure name | Adjacent to result metadata | Preserve source, identifiers, fetched state, verification state, and raw details |

Domain-specific verbs may add context, but the canonical word remains present and the consequence must be explicit. Destructive actions remain outside the shared result bar unless they have a separate confirmation path.

## Rollout order

1. Extend renderer fixtures so every remaining chamber can be exercised deterministically without network dependence.
2. Convert Constraint and verify its archive-before-repeat behavior.
3. Convert Canvas and verify asset, export, wallpaper, and provenance behavior.
4. Convert Beacon and verify compose, checksum, save, clear, and verification states.
5. Add the shared Lottery result shell and migrate all six tools.
6. Run the full Phase 2 functional, accessibility, visual, native desktop, release-size, and startup gates.
7. Conduct a separate direct post-smoke code audit of every chamber-to-primitive-to-archive connection, fix all findings, and rerun affected gates.

## Required verification evidence

- Keyboard-only access reaches configuration, primary result, provenance disclosure, and every result action in all eight chambers.
- Automated accessibility checks cover empty, loading, error, and result states and report no serious or critical findings.
- Recorded focus, name/role/value, reduced-motion, forced-colors, increased-contrast, reduced-transparency, and 200% text checks remain valid after rollout.
- Renderer coverage proves each standardized action invokes the correct chamber operation exactly once and is locked during asynchronous work.
- Archive round trips prove no result payload, provenance, or asset is lost.
- Screenshot captures cover every migrated chamber in all three themes at compact and wide widths, with no overflow, clipped control, hidden modal action, or invalid rail selection.
- Native WebView2 smoke tests cover navigation, one archive-producing action, and restoration from Archive.
- Frontend size, optimized executable size, startup, and the bounded memory decision in ADR 0002 are remeasured on the final candidate.
- The final direct audit confirms every existing chamber uses the shared result/action/provenance primitives where applicable and no legacy result-action wrapper remains.

## Approval boundary

No conversion listed in this document begins until the user explicitly approves the Phase 2 visual direction. Approval closes P2-21 only; P2-17, P2-18, verification, the exit gate, and the final Phase 2 audit close only after implementation and evidence prove them complete.
