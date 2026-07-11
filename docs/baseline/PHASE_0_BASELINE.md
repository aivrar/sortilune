# Phase 0 Baseline and Reproduction Record

Status: complete; command gate, rendered evidence, isolation checks, and independent code audit passed

Recorded: 2026-07-10

Branch: `feature/product-expansion-10-10`

Roadmap: [PRODUCT_EXPANSION_PHASES.md](../roadmap/PRODUCT_EXPANSION_PHASES.md)

Independent review: [PHASE_0_SELF_AUDIT.md](PHASE_0_SELF_AUDIT.md)

Rendered evidence contract: [SCREENSHOT_AND_INTERACTION_MATRIX.md](SCREENSHOT_AND_INTERACTION_MATRIX.md)

## 1. Reference machine

| Item | Recorded value |
|---|---|
| Operating system | Microsoft Windows 10 Pro 22H2, 10.0.19045, build 19045, 64-bit |
| Node.js | 24.11.1 |
| npm | 11.12.1 |
| Rust | rustc 1.95.0 (59807616e, 2026-04-14) |
| Cargo | 1.95.0 (f2d3ce0bd, 2026-03-21) |
| Rust toolchain | stable-x86_64-pc-windows-msvc |
| LLVM | 22.1.2 |
| Git | 2.53.0.windows.1 |

`package-lock.json` and `src-tauri/Cargo.lock` are the exact transitive dependency records. Clean reproduction uses `npm ci` and Cargo's locked commands.

## 2. Direct dependency baseline

### Renderer and build tooling

| Package | Locked version | Use | License |
|---|---:|---|---|
| @tauri-apps/api | 2.11.1 | Tauri renderer API | Apache-2.0 OR MIT |
| @tauri-apps/plugin-fs | 2.5.1 | scoped filesystem reads | MIT OR Apache-2.0 |
| @tauri-apps/plugin-http | 2.5.9 | scoped source requests | MIT OR Apache-2.0 |
| @tauri-apps/cli | 2.11.4 | desktop build CLI | Apache-2.0 OR MIT |
| Vite | 8.1.4 | renderer build | MIT |
| ESLint | 10.6.0 | static analysis | MIT |
| @eslint/js | 10.0.1 | ESLint rules | MIT |
| globals | 17.7.0 | ESLint environment declarations | MIT |
| puppeteer-core | 24.43.1 | WebView2 renderer baseline capture | Apache-2.0 |

### Native application

| Crate | Locked version | Use | License family |
|---|---:|---|---|
| tauri | 2.11.1 | desktop runtime | Apache-2.0 OR MIT |
| tauri-build | 2.6.1 | build integration | Apache-2.0 OR MIT |
| tauri-plugin-fs | 2.5.1 | scoped filesystem reads | Apache-2.0 OR MIT |
| tauri-plugin-http | 2.5.9 | scoped HTTP | Apache-2.0 OR MIT |
| serde | 1.0.228 | serialization | Apache-2.0 OR MIT |
| serde_json | 1.0.149 | JSON | Apache-2.0 OR MIT |
| wallpaper | 3.2.0 | Canvas wallpaper action | MIT |
| windows-sys | 0.61.2 | Windows atomic replace support | Apache-2.0 OR MIT |

The [full dependency license census](DEPENDENCY_LICENSE_CENSUS.md) found 168 installed npm packages and 502 target-inclusive Cargo packages. The application itself is MIT and now declares that license in both package manifests. No dependency was found with a mandatory GPL/AGPL license. MPL-2.0 dependencies are recorded for notice/source-file obligations; packages offering permissive alternatives alongside LGPL remain eligible under a listed permissive choice. Re-run `npm run baseline:licenses` whenever a lockfile changes.

## 3. Platform prerequisites

| Platform | Required build/runtime components |
|---|---|
| Windows | Node 20.19+ or 22.12+, stable Rust MSVC toolchain, Microsoft C++ Build Tools, WebView2 Runtime |
| macOS | supported Node, stable Rust, Xcode command-line tools, system WKWebView |
| Linux | supported Node, stable Rust, `build-essential`, WebKitGTK 4.1 development files, AppIndicator, librsvg, OpenSSL development files, and `patchelf` for bundles |

The maintained setup commands remain in [BUILD.md](../../BUILD.md). Exact CI runner images are intentionally managed in the workflow rather than presented as permanently pinned operating-system releases.

## 4. Supported viewport and scaling matrix

| Class | CSS viewport | Required checks |
|---|---:|---|
| Minimum | 960 × 620 | no clipped primary action, horizontal overflow, hidden focus target, or inaccessible dialog |
| Compact | 1024 × 768 | compact navigation and stacked chamber layouts |
| Standard | 1480 × 920 | configured default window and primary visual reference |
| Wide | 1920 × 1080 | bounded readable lines and intentional use of additional space |

Every class is checked at 100%, 125%, 150%, and 200% effective scaling. At 200%, reflow is preferred over shrinking text or controls. The minimum supported body text is 14 CSS pixels and caption floor is 12 CSS pixels.

## 5. CI and operating-system matrix

| Gate | Windows | macOS | Linux |
|---|---|---|---|
| npm clean install/test/lint/build/audit | blocking on shared frontend job | covered by platform-independent job | blocking on Ubuntu job |
| Rust fmt/check/clippy/test | blocking | blocking | blocking |
| Deterministic golden vectors | blocking | blocking | blocking |
| Portable/native build | blocking | blocking | blocking |
| Renderer E2E | blocking | blocking | blocking |
| Embedded desktop E2E | blocking where supported by the selected WDIO provider | blocking with embedded provider | blocking where supported by the selected WDIO provider |
| Tray, dialog, filesystem, export smoke | blocking before release | blocking before release | blocking before release |

Phase 0 establishes the matrix. Later phases add the missing test types before their corresponding features can pass a gate.

## 6. Build and performance baseline

Measured after a clean successful optimized portable build on the reference machine:

| Metric | Baseline |
|---|---:|
| Vite production build | 86 modules, 35 output files |
| Frontend output | 344,748 bytes |
| Main CSS | 37.81 kB, 7.26 kB gzip |
| Main renderer chunk | 39.77 kB, 14.75 kB gzip |
| Optimized portable executable | 6,413,824 bytes |
| Warm frontend-only build | 1.05 seconds |
| Optimized native rebuild in this run | 4 minutes 00 seconds |
| First-after-build process-to-window-handle | 519.37 ms |
| Warm process-to-window-handle average | 100.22 ms |
| Warm process-to-window-handle maximum | 155.76 ms |
| Idle working set average after 3 seconds | 21,413,069 bytes |
| Idle private memory average after 3 seconds | 4,830,822 bytes |

Renderer navigation was measured from a production-optimized binary built with the isolated
`com.sortilune.desktop.baseline` identifier. “Interactive” is the `chamber-changed` event after
the lazy module has mounted; “visual ready” additionally waits until every route-level reveal is
fully opaque and two animation frames have completed.

| Route | Cold interactive | Cold visual ready | Warm interactive median / p95 | Warm visual-ready median / p95 / max |
|---|---:|---:|---:|---:|
| Oracle | 4.2 ms | 1,127.1 ms | 3.5 / 3.9 ms | 1,129.4 / 1,130.7 / 1,130.7 ms |
| Decider | 3.6 ms | 1,127.2 ms | 4.6 / 5.3 ms | 1,129.2 / 1,129.9 / 1,129.9 ms |
| Diary | 4.9 ms | 1,126.6 ms | 4.7 / 6.2 ms | 1,128.9 / 1,130.2 / 1,130.2 ms |
| Constraint | 3.6 ms | 1,129.7 ms | 3.6 / 14.1 ms | 1,128.4 / 1,136.6 / 1,136.6 ms |
| Canvas | 6.1 ms | 1,130.1 ms | 6.8 / 9.5 ms | 1,131.2 / 1,146.7 / 1,146.7 ms |
| Symphony | 8.0 ms | 1,127.5 ms | 5.8 / 10.2 ms | 1,130.1 / 1,132.3 / 1,132.3 ms |
| Beacon | 6.8 ms | 1,328.9 ms | 4.9 / 7.2 ms | 1,311.8 / 1,328.7 / 1,328.7 ms |
| Lottery | 4.0 ms | 1,128.9 ms | 3.8 / 6.1 ms | 1,128.9 / 1,129.6 / 1,129.6 ms |

Mounting is fast; visual readiness is dominated by the current 1,200 ms reveal token. This is a
recorded Phase 2 design/performance input, not evidence that module loading takes one second.

These process measurements use five launches through `scripts/measure-startup.ps1`; “window” means the native process exposed a non-zero main-window handle, not that every webview pixel was proven painted. This definition keeps the number reproducible and prevents it from being mislabeled as visual-ready time. Renderer navigation and visual-ready measurements are separately recorded above from the optimized embedded WebView2 surface.

## 7. Current verification baseline

The following passed on the reference machine before Phase 1 work:

- `npm test`: 27/27 tests;
- `npm run lint`;
- `npm run build`;
- `npm audit --audit-level=moderate`: zero vulnerabilities;
- `cargo fmt --all -- --check`;
- `cargo check --all-targets`;
- `cargo clippy --all-targets -- -D warnings`;
- `cargo test --all-targets`: 7/7 native tests;
- `npm run tauri:build:portable`.

A live adapter smoke on 2026-07-10 also returned valid bytes from NIST Beacon (601 ms), ANU Quantum (1,252 ms), random.org (362 ms), USGS (146 ms), Open-Meteo (730 ms), and the local system source (under 1 ms). This is availability evidence for that run, not a permanent uptime guarantee.

Passing commands are necessary but do not close Phase 0. Fixture restore, rendered-state evidence, measurements, and the independent code/integration audit must also pass.

## 8. Fixture and restore procedures

- `npm run fixtures:generate` creates deterministic 100, 1,000, and 10,000-record archives under ignored `.tmp/archive-fixtures`.
- `npm run fixtures:verify` validates committed legacy/corruption fixtures and proves a byte-for-byte backup/restore round trip in an isolated temporary directory.
- Fixtures contain synthetic prose and fixed public-looking identifiers only. They contain no user journal data, credentials, tokens, or live service payloads.

Generator v1 reference digests:

| Records | SHA-256 tree digest |
|---:|---|
| 100 | `438b12ae05475dd5bf666778a2524ce890e2d2f2fef234bf0536e2e33ba480fa` |
| 1,000 | `40730d367621a6be66234c98b56b3a8506570efc7e7fc3c1b923ef9dedac8020` |
| 10,000 | `9b5164dab3ca4257466e77b6e9a8fad2c7e1673c42b70269aa7bad88f9d96d87` |

The committed fixture set covers all eight current chamber directories, malformed and truncated JSON, duplicate legacy IDs, unknown future fields, a valid Canvas JSON/SVG pair, an orphaned Canvas record, and Diary Markdown frontmatter. The restore test passed with identical path lists and SHA-256 tree digest.

## 9. Screenshot evidence

`npm run baseline:build` produces an optimized binary with the isolated
`com.sortilune.desktop.baseline` identifier under `.tmp/phase0-target`. `npm run baseline:capture`
first records the deterministic offline matrix, then runs an idempotent live-NIST Beacon adjunct for
checksum/verification success. It confines synthetic archives to the exact baseline identifier,
cleans both `%APPDATA%` and WebView2 `%LOCALAPPDATA%` baseline directories before and after each run,
and refuses any cleanup path outside those exact directories. The production
`com.sortilune.desktop` archive remained unchanged at two pre-existing files.

The evidence set contains 227 lossless PNG states plus
`phase0-renderer-baseline.json`. The primary matrix is captured in all three themes at 1480 × 920;
41 additional stress captures cover 960 × 620 at 100%, 1024 × 768 at 125%, 1480 × 920 at 150% and
200%, and 1920 × 1080 at 100%.

| Surface | Captures | Covered states |
|---|---:|---|
| Oracle | 22 | initial; Cosmic one-card; Tarot three-card; I-Ching; Runes; source failure; responsive stress |
| Decider | 22 | initial; casual; weighted; reroll relation; receipt actions; strict-NIST failure; responsive stress |
| Diary | 19 | empty; labeled deterministic prompt fixture; edited; historical; real autosave failure; responsive stress |
| Constraint | 16 | initial; drawn; passed; accepted; persistent source-failure alert; responsive stress |
| Canvas | 18 | initial; constellation; Voronoi; particles; real wallpaper failure; responsive stress |
| Symphony | 14 | initial; running; stopped; offline native-request log; responsive stress |
| Beacon | 24 | initial/source failure; live checksum; live verification success/mismatch; malformed/oversized input; responsive stress |
| Lottery | 36 | all six pickers; Receipt controls; saved recent item; invalid list/range; responsive stress |
| Archive | 26 | empty/mixed; search/filter; JSON and Diary details; malformed warning; narrow and scaling layouts |
| Settings | 19 | default; source health; first/last focus; real archive-open failure; responsive stress |
| Shell | 11 | blocked lazy-route error; reduced-motion focus; every scale profile |

Automated review found zero document or chamber horizontal overflow states, theme-indicator
mismatches, layout gate failures, page errors, unexpected console errors, or unexpected request
failures. Four console errors and one request failure are explicitly classified as expected because
the harness deliberately exercises Oracle source failure three times and blocks one Beacon lazy
chunk to render the shell error state. Below-fold controls are recorded separately and were directly
reviewed as vertically scrollable. Representative failure, focus, Archive detail, and responsive
screenshots were opened and inspected after capture.

Native Computer Use independently exposed the optimized app’s named tabs, theme toggles,
Archive/Settings controls, chamber headings, and actions through the Windows accessibility tree.
Its Windows 10 screenshot API remained unavailable, so pixel evidence comes from the same native
WebView2 renderer through the DevTools protocol. The physical Escape key stopped the final repeated
Computer Use startup check after the production build; the optimized production executable itself
built successfully, while the earlier baseline executable’s native tree is the recorded accessibility
evidence.
