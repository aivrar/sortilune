# Phase 2 pre-approval implementation audit

Date: 2026-07-13
Scope: P2-01 through P2-16, P2-19, P2-20, and the P2-21 pilot surfaces. This is an independent checkpoint audit, not the final Phase 2 post-smoke self-audit.

## Connection map

1. `main.ts` builds the rail and page header from `app/navigation.ts`.
2. Rail selection calls `nav.go`, whose registry owns Today, all eight chambers, Projects, and Archive.
3. Successful navigation persists the bounded route, dispatches `chamber-changed`, updates `aria-current`, updates chamber-scoped tokens, records the palette recent item, and focuses the new page heading.
4. The rail preference flows through `AppState` → Settings v2 schema → local storage → shell data attribute → responsive CSS. Missing pre-Phase-2 data defaults to `auto`.
5. The Settings dialog writes theme, rail, source, motion, and starfield state; the shell subscription applies each runtime effect.
6. Every existing result provenance call flows through `lottery/_shared.js` to the typed `ProvenanceDisclosure`; the legacy unused placeholder renderer was removed.
7. Oracle and Decider pilot results, Diary editing, Symphony live state, Archive empty/loading state, Today, Settings, and the palette use the shared visual system.
8. Toast producers append into one persistent live region.

## Direct-code audit findings and resolutions

| Finding | Severity | Resolution | Reverification |
| --- | --- | --- | --- |
| Root font sizing made rem floors ambiguous | Medium | Fixed root at 16 px and body at 14 px | Type/build plus pixel review |
| Legacy shell CSS still described top tabs | High | Replaced with adaptive rail/workspace CSS; added static absence test | Contract test + renderer E2E |
| Today SVG expanded to fill the stage | Medium | Added a bounded 104 px review mark | Recaptured matrix |
| Command palette lacked component styling | Medium | Added bounded dialog, group, option, active, and responsive styles | Recaptured matrix + keyboard E2E |
| Pointer movement rebuilt the option under an impending click | Medium | Active option now updates in place | Type/lint + renderer E2E |
| Dialog focus trap included buttons inside a hidden menu | High accessibility | Visibility filtering now uses rendered client rects; MenuButton gained arrow/Home/End/Escape/Tab behavior | Type/lint + axe/renderer rerun |
| Decider’s chosen result was below supporting detail | Medium | Moved chosen outcome directly below receipt identity | Recaptured all themes |
| Diary nested one disclosure inside another | Medium | Removed the legacy outer details element | Direct grep + renderer states |
| Archive and Decider contained unnamed select controls | Serious accessibility | Added accessible source-filter names | axe rerun, no serious/critical findings |
| Scrollable current-page region was not keyboard reachable | Serious accessibility | Made the main scroll boundary tabbable and named | axe rerun |
| Review harness leaked autosave/network artifacts | Test quality | Mocked archive write and removed deliberately unavailable browser-mode poll rows before capture | Clean recaptured Symphony/palette states |
| Capture script added a dependency only to set one environment variable | Low | Switched to a positional configuration argument and removed the dependency | npm install/audit + capture rerun |
| Dark and light faint text missed 4.5:1 over selected navigation | Serious accessibility | Raised theme faint-text luminance/darkness independently | axe across all three themes |
| Sticky Oracle actions could cover provenance after scroll-to-focus | High accessibility | Removed stickiness for the long Oracle result and retained scroll padding for appropriate future bars | Real click E2E on disclosure |
| Text-only 200% scaling clipped the brand/header and made Settings navigation dominate | High accessibility | Added measured large-text mode with compact rail, simplified header, and stacked Settings content | 200% pixel recapture + control bounds |
| Named toast live region lacked a role permitting `aria-label` | Serious accessibility | Added `role=status` | forced-colors axe run |
| Menu items hidden by their parent entered the dialog tab calculation; Toolbar lacked roving focus | High accessibility | Filtered by rendered client rectangles and implemented menu/toolbar arrow, Home/End, Escape, and Tab behavior | Renderer keyboard workflow |
| Review captures varied with entropy, time, smooth scrolling, caret blink, and async live rows | Test quality | Added isolated deterministic entropy plus visible timestamp/scroll/caret/live-row normalization and bounded navigation retry | Repeated capture audit |
| Initial dark captures recorded the 900 ms reveal entry frame | High review quality | Disabled review-only motion, asserted computed reveal opacity, and failed capture if any surface remains translucent | 50-capture matrix, all opacities at least 0.99 |
| Review filenames described the outer window instead of the CSS viewport | High review quality | Switched to exact Chrome device metrics and records `innerWidth`/`innerHeight` in every artifact | Exact 960 x 620, 1024 x 768, 1480 x 920, and 1920 x 1080 groups |
| Lower rail destinations sat below the first view at standard/short heights | Medium usability | Compacted inactive description rows at laptop height and added a short-window automatic compact condition | Direct pixel review plus recorded 72/248 px rail widths |
| Oracle configuration preceded the completed result | Medium hierarchy | Hides configuration after draw, adds result summary, and retains Repeat/Back at the result action edge | Top/bottom captures in all themes |
| Decider receipt and Diary prompt detail displaced the primary outcome/editor | Medium hierarchy | Result-first Decider grid, collapsed receipt detail, editor-first Diary layout, and collapsed full prompt provenance | Top/bottom captures in all themes |
| Archive empty/loading states reserved a meaningless detail pane | Medium hierarchy | Empty and loading renders now use one full-width state pane | Empty capture plus direct loading-branch audit |
| Symphony's controls border stretched into unused vertical space | Low hierarchy | Controls now align to their content height | Three-theme live capture |
| Settings exposed raw source exceptions in ordinary UI | Medium cleanliness | Maps expected failures to bounded user-facing source states | Clean Settings top/bottom captures |
| Decider result actions remained active while a re-roll archive link was in flight | High robustness | Save, Repeat, Export, and Clear are disabled for the complete re-roll transaction | Direct handler/state audit plus full smoke rerun |

## Evidence

- `npm test`: 51/51 pass.
- `npm run typecheck`: pass.
- `npm run lint`: pass.
- `npm run schemas:check`: pass.
- `npm run build`: pass.
- `npm audit`: zero vulnerabilities.
- `npm run test:renderer`: 6/6 pass, including full provenance and axe across 12 theme/page combinations.
- `npm run review:phase2:capture`: 1/1 pass; 50 captures, zero measured overflow/control-clipping failures, zero unsettled reveal surfaces, zero raw fixture errors, and forced-colors axe clean.
- `npm run test:desktop:build`: pass on Windows.
- `npm run test:desktop`: 3/3 native embedded-WebView smoke scenarios pass, including dialogs and 200% large-text reflow.
- `git diff --check`: pass.
- Direct searches: no legacy topbar/tabs implementation, unused placeholder, duplicate provenance class, TODO, FIXME, or HACK remains in the Phase 2 surface.

## Deliberately open work

- P2-17 and P2-18 remain open until the approved treatment is rolled through every chamber.
- P2-21 requires the user’s explicit visual approval.
- Phase 2 verification, exit gate, boundary suite, and final independent self-audit remain open until that rollout is complete.
