# ADR 0005: Phase 5 frontend size budget

- Status: accepted
- Date: 2026-07-13
- Decision owners: Sortilune maintainers
- Related plan: Phase 5 custom packs

## Context

The 536 KiB production-frontend limit was set at the end of Phase 3. Phase 4 then added the complete Archive v2 workspace, annotations, search, thumbnails, calendar/gallery/collections views, and filesystem observation without recording a successor size decision. Phase 5 adds the local Pack Manager, five content adapters, chamber integrations, public validation contracts, and authoring/export support.

The first Phase 5 build measured 710,569 bytes. Inspection showed that a generated pack-schema validator was coupled to the application's shared validator module even though imported packs already require compact runtime validation. Splitting the published standalone pack validator into a test/tooling-only artifact reduced the final production build to 660,047 bytes while retaining schema-equivalence tests. The main startup chunk is approximately 248.03 kB (59.56 kB gzip); chamber implementations remain lazy chunks.

## Decision

Set the Phase 5 complete production-frontend budget to 672 KiB (688,128 bytes).

- The measured build must remain at or below 688,128 bytes.
- The standalone Draft 2020-12 pack validator remains generated and tested, but is not shipped through the runtime validator barrel.
- A compact validator enforces the equivalent pack shape in the application and has direct parity tests against the standalone validator.
- The 7 MiB Windows executable budget remains unchanged.
- Later feature phases must record a new measured decision before raising this limit.

## Consequences

The limit now accounts honestly for two completed product phases instead of making their approved functionality fail an obsolete Phase 3 threshold. It leaves 28,081 bytes (4.1 percent) of headroom and still blocks accidental inclusion of the 52 KiB generated pack validator or another similarly large dependency.

## Evidence

- Pre-split Phase 5 production frontend: 710,569 bytes.
- Post-split production frontend: 660,047 bytes.
- Main production JavaScript: approximately 248.03 kB, 59.56 kB gzip.
- Pack schema/runtime parity: committed examples and invalid fixtures.
- Optimized Windows portable executable: 6,838,272 bytes, still under the unchanged binary limit.
