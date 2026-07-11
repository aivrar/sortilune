# Phase 0 Screenshot and Interaction Matrix

Status: captured and reviewed on 2026-07-11; acceptance matrix satisfied for Phase 0

This matrix defines the rendered evidence required to close P0-03 and the remaining part of P0-04. It prevents the eventual browser session from choosing only attractive happy paths.

## 1. Capture contract

- Build: the final optimized Phase 0 candidate, not a historical binary.
- Primary viewport: 1480 × 920 at 100% scaling.
- Themes: cosmic dark, cosmic light, and high contrast for every state in the primary matrix.
- Format: lossless PNG with no personal data, access tokens, filesystem usernames, or unrelated desktop content.
- Naming: `p0-<theme>-<route>-<state>-<width>x<height>-<scale>.png`.
- State record: each image is accompanied by route, state setup, viewport, scale, theme, expected focus target, source/fallback label, and review outcome.
- Dynamic content: use synthetic inputs. Public-source identifiers may be shown only when they came from the recorded smoke run.
- Review: compare the image to the live accessibility tree and visible text; screenshots alone cannot prove keyboard or screen-reader behavior.

## 2. Primary state matrix

Every row is captured in all three themes at 1480 × 920 and reviewed independently.

| Route | Required states |
|---|---|
| Oracle | initial/deck selection; Cosmic one-card result; Tarot multi-card result; I-Ching result; Runes result; source failure |
| Decider | initial inputs; casual result; weighted result; strict-NIST failure; reroll relation; receipt action visible |
| Diary | empty date; generated daily prompt; edited entry; historical date; autosave failure |
| Constraint | initial category selection; accepted result; passed result; source failure |
| Canvas | initial generator selection; constellation; Voronoi; particles; export/wallpaper failure messaging |
| Symphony | stopped/empty; running with textual events; stopped saved-session state; network-unavailable log |
| Beacon | compose; checksum created; verification success; verification mismatch; malformed/oversized input |
| Lottery | each of coin, dice, wheel, names, number, shuffle; Quick/Ritual/Receipt controls; saved recent item; invalid list/range |
| Archive | empty; mixed fixture timeline; search/filter; selected JSON detail; Diary detail; malformed-file warning; narrow stacked layout |
| Settings | default; source health results; each theme selected; keyboard focus at first and last control; archive-open error |
| Shell | route-load error; visible keyboard focus; reduced-motion state |

## 3. Responsive and scaling matrix

The full primary matrix is not multiplied by every size. These representative stress states exercise each layout family while every primary state still receives all themes.

| Viewport | Scale | States |
|---:|---:|---|
| 960 × 620 | 100% | shell tabs, Oracle result, Decider weighted result, Diary editor, Canvas result, Archive detail, Settings |
| 1024 × 768 | 125% | Lottery wheel, Symphony running, Beacon verifier, Archive filters, Settings |
| 1480 × 920 | 150% | Oracle multi-card, Decider receipt, Diary historical date, Canvas result, Archive detail |
| 1920 × 1080 | 100% | shell, every route initial state, major result stages |
| 1480 × 920 | 200% | shell, Oracle result, Decider, Diary, Lottery, Beacon, Archive, Settings |

Acceptance at every size:

- no horizontal document overflow;
- no clipped primary action, dialog control, source label, or result;
- text reflows without overlap or truncating essential meaning;
- focused control remains visible and unobscured;
- minimum target is 24 × 24 CSS pixels, with primary controls targeting 40 × 40;
- zoom never triggers a smaller font size;
- decorative art may crop only where the result remains understandable.

## 4. Interaction smoke script

1. Start on the persisted chamber and verify exactly one selected tab is in the tab order.
2. Traverse tabs with Arrow Left/Right, Home, and End; confirm focus and route agree.
3. Rapidly select three routes; only the last route may mount and no stale result may appear.
4. Open Settings, traverse forward/backward through the entire modal, test Escape and backdrop close, and confirm focus restoration.
5. Switch every theme and confirm selected state, readable text, and stable layout.
6. Open Archive, type a multi-character search without focus loss, combine source/date/chamber filters, select a result by Enter and Space, reload, and verify stale selection is reconciled.
7. Rapidly switch Lottery pickers during lazy loading; only the last picker may remain mounted.
8. Trigger each chamber's invalid-input, source-timeout, save-failure, and recovery path.
9. Start and stop Symphony twice; confirm old polls/timers do not append to the new session.
10. Navigate away during an Oracle draw and during a Lottery animation; no delayed scroll or stale mount may affect the new route.
11. Enable reduced motion and repeat Oracle, Lottery wheel, and shell transitions.
12. At the minimum viewport and 200% scale, complete every critical action using only the keyboard.

## 5. Timing measurements

Use browser performance marks against the production renderer:

- navigation start: immediately before `nav.go(route)` is invoked;
- navigation interactive: after the selected module's `mount` resolves and its primary action is present and enabled;
- visual ready: after two animation frames with the expected route heading and primary state visible;
- report cold first navigation, five warm navigations per route, median, p95, and maximum;
- record renderer console errors and rejected promises beside the timing sample.

The already recorded process-to-window-handle metric is not substituted for these renderer measurements.

## 6. Baseline token findings to verify visually

Static contrast calculations against current tokens show:

- dark `text-faint` is 3.19:1 on the background and 2.91:1 on surfaces;
- light `text-faint` is 2.95:1 on the background and 3.21:1 on surfaces;
- light accent is 2.98:1 on the background and 3.25:1 on surfaces;
- light success is 4.13:1 on the background and 4.50:1 on surfaces;
- high-contrast theme token pairs exceed 6:1 in the tested combinations;
- the current `--size-xs` token is 11 px, below the planned 12 px caption floor.

These are recorded baseline deficiencies, not accepted final behavior. Phase 2 must repair token roles and typography, and the final accessibility gate must validate actual component/background combinations rather than assuming token-level ratios are sufficient.
