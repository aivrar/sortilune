# Phase 2 visual approval checkpoint

Date: 2026-07-13
Status: implementation, visual-correction pass, and pre-approval verification complete; explicit approval required by P2-21 before full chamber rollout.

## Implemented review surface

- Adaptive expanded/compact rail with Home, Consult, Decide, Create, Observe, Verify, Workspace, and Memory groups.
- Persistent automatic, wide, and compact preferences.
- CommandOrControl+K combobox/listbox palette with recent destinations and non-destructive actions.
- Shared result, action, provenance, dialog, menu, toolbar, field, state, skeleton, and toast primitives.
- Source badge plus collapsed full provenance disclosure.
- Refreshed dark, light, and high-contrast themes with chamber-scoped accent and line vocabularies.
- Coded states for Today, Oracle result, Decider receipt, Diary editing, Symphony live, Archive empty, Settings, and the command palette.

The shell breakpoints and single-selection behavior follow the current Microsoft NavigationView guidance. Keyboard behavior follows the WAI-ARIA Authoring Practices combobox, listbox, and modal dialog patterns.

## Approval views

| Review target | Dark | Light | High contrast |
| --- | --- | --- | --- |
| Expanded shell | [image](review/p2-dark-shell-today-expanded-1480x920.png) | [image](review/p2-light-shell-today-expanded-1480x920.png) | [image](review/p2-contrast-shell-today-expanded-1480x920.png) |
| Compact shell | [image](review/p2-dark-shell-today-compact-1480x920.png) | [image](review/p2-light-shell-today-compact-1480x920.png) | [image](review/p2-contrast-shell-today-compact-1480x920.png) |
| Oracle result | [image](review/p2-dark-oracle-result-1480x920.png) | [image](review/p2-light-oracle-result-1480x920.png) | [image](review/p2-contrast-oracle-result-1480x920.png) |
| Decider receipt | [image](review/p2-dark-decider-receipt-1480x920.png) | [image](review/p2-light-decider-receipt-1480x920.png) | [image](review/p2-contrast-decider-receipt-1480x920.png) |
| Diary editor | [image](review/p2-dark-diary-editing-1480x920.png) | [image](review/p2-light-diary-editing-1480x920.png) | [image](review/p2-contrast-diary-editing-1480x920.png) |
| Symphony live | [image](review/p2-dark-symphony-live-1480x920.png) | [image](review/p2-light-symphony-live-1480x920.png) | [image](review/p2-contrast-symphony-live-1480x920.png) |
| Archive empty | [image](review/p2-dark-archive-empty-1480x920.png) | [image](review/p2-light-archive-empty-1480x920.png) | [image](review/p2-contrast-archive-empty-1480x920.png) |

The full 50-capture matrix—including top and bottom states, exact 960 × 620 through 1920 × 1080 viewports, 200% text scaling, forced colors, and reduced-motion/transparency focus—and measured viewport/content/control/rail bounds is recorded in [phase2-review.json](review/phase2-review.json).

## Pre-approval verification

- TypeScript: pass.
- ESLint: pass.
- Node domain/contract suite: pass (48 tests before the checkpoint-specific contract tests were added).
- Renderer E2E: pass (6 scenarios), including persisted compact mode, rail/palette/dialog keyboard behavior, full provenance retention, Archive IPC, and axe scans.
- axe: no serious or critical findings across Today, Oracle, Decider, and Archive in all three themes; forced-colors review is also clean.
- Visual matrix: 50 captures; zero document, chamber, or interactive-control horizontal clipping failures, zero hidden reveal surfaces, and zero raw fixture/source errors.
- Native Windows debug build: pass.
- Embedded WebView2 smoke: pass (3 scenarios), including dialogs and large-text reflow.

## Pixel-audit findings resolved

1. Constrained the Today placeholder symbol instead of allowing the SVG to fill the result stage.
2. Added the missing command-palette visual treatment and bounded scrolling.
3. Moved the Decider’s chosen result above supporting question/options detail.
4. Added explicit dark rail scrollbar colors.
5. Removed test-harness autosave/network artifacts from the review state.
6. Increased faint-text contrast in both dark and light selected-navigation states.
7. Added a large-text mode that compacts navigation, simplifies the header, and stacks Settings at 150–200% text sizes.
8. Removed Oracle action-bar stickiness after it was shown to obscure provenance during keyboard/automated scrolling.
9. Added a valid status role to the named toast live region.
10. Reordered Oracle, Decider, and Diary post-action states so the result or editor is the first focal surface; moved supporting configuration and provenance into secondary or collapsed disclosure.
11. Removed Archive's unused empty detail pane and constrained Symphony's controls to content height.
12. Added short-window automatic rail compaction and reduced inactive rail descriptions at laptop heights so lower destinations remain discoverable.
13. Replaced the ambiguous high-contrast plus glyph and made the large-text command trigger recognizable with a search icon.
14. Replaced raw source exceptions with bounded user-facing status language while retaining normal source-state behavior.
15. Corrected review capture timing, deterministic scroll edges, exact CSS viewport emulation, and top/bottom evidence coverage.

The capture runner replaces system entropy only inside its isolated browser session, normalizes visible timestamps/scroll positions, suppresses the caret, and removes asynchronous browser-mode network rows. Production randomness, timestamps, and live data paths are unchanged.

## Sources

- [Microsoft NavigationView guidance](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/navigationview)
- [WAI-ARIA combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
- [WAI-ARIA listbox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/)
- [WAI-ARIA modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
- [axe-core](https://github.com/dequelabs/axe-core)
