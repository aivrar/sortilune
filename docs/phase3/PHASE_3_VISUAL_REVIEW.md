# Phase 3 visual review: Today

Date: 2026-07-13

Status: passed after post-smoke correction

## Matrix

The pinned-content renderer fixture captures 15 viewport images under `docs/phase3/review/`:

- new-day and explicit NIST-unavailable states at 1480 x 920;
- local fallback result in cosmic dark, cosmic light, and high contrast;
- each result theme at 1480 x 920 and 390 x 844;
- top and bottom scroll edges for every result theme/width combination;
- corrupted immutable-record recovery at 1480 x 920.

Every capture asserts that the document and chamber have no horizontal overflow. The Today E2E gate separately checks 820 x 900 and 390 x 844 reflow, essential action visibility, keyboard receipt opening/closing, and zero serious or critical Axe violations.

The fixture pins its local entropy root and freezes CSS animation, transitions, scroll behavior, and caret painting. Content and geometry are therefore repeatable. Exact PNG hashes are not used as a gate because Chrome/GPU font and surface rasterization can vary between otherwise identical Windows sessions; measured bounds and original-resolution review are the blocking evidence.

## Direct pixel inspection

Representative dark/light/high-contrast, standard/compact, top/bottom, unavailable, and corrupt images were opened at original resolution after capture. The inspection checked:

- source label, date, time zone, and edition hierarchy;
- Oracle and Canvas artwork containment;
- Constraint, Diary, and Symphony text/action visibility;
- verification and receipt action placement;
- selected rail item, compact icons, header controls, scroll boundaries, and focus-safe spacing;
- error recovery actions and absence of a misleading Compose action for a corrupt immutable day.

The first compact review exposed a persisted expanded rail consuming 248 of 390 pixels and clipping Today content. The shell now forces its 72-pixel compact presentation at 640 pixels and below while retaining the stored expanded preference. A renderer regression proves the preference returns at 1480 pixels. The recaptured compact images show readable cards and complete lower actions in all three themes.

## Result

No open Phase 3 clipping, bunching, hidden-action, overflow, theme, or hierarchy defect remains in the supported matrix. These pixels supplement rather than replace the native WebView2, keyboard, accessibility, and code-level gates.
