# Phase 0 Baseline and Reproduction Record

Status: in progress; the rendered screenshot/navigation gate is pending browser availability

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

The [full dependency license census](DEPENDENCY_LICENSE_CENSUS.md) found 92 installed npm packages and 502 target-inclusive Cargo packages. The application itself is MIT and now declares that license in both package manifests. No dependency was found with a mandatory GPL/AGPL license. MPL-2.0 dependencies are recorded for notice/source-file obligations; `r-efi` offers permissive MIT/Apache alternatives in addition to LGPL. Re-run the census whenever a lockfile changes.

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
| Frontend output | 344,134 bytes |
| Main CSS | 37.65 kB, 7.21 kB gzip |
| Main renderer chunk | 38.61 kB, 14.36 kB gzip |
| Optimized portable executable | 6,413,824 bytes |
| Warm frontend-only build | 1.05 seconds |
| Optimized native rebuild in this run | 4 minutes 00 seconds |
| First-after-build process-to-window-handle | 519.37 ms |
| Warm process-to-window-handle average | 100.22 ms |
| Warm process-to-window-handle maximum | 155.76 ms |
| Idle working set average after 3 seconds | 21,413,069 bytes |
| Idle private memory average after 3 seconds | 4,830,822 bytes |

These process measurements use five launches through `scripts/measure-startup.ps1`; “window” means the native process exposed a non-zero main-window handle, not that every webview pixel was proven painted. This definition keeps the number reproducible and prevents it from being mislabeled as visual ready time. First navigation and visual-ready measurements remain pending until a controllable rendered surface is available; they must not be estimated.

## 7. Current verification baseline

The following passed on the reference machine before Phase 1 work:

- `npm test`: 26/26 tests;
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

Fresh evidence must cover the initial and result states for Oracle, Lottery, Decider, Diary, Constraint, Canvas, Symphony, Beacon, Archive, and Settings in all three themes at the viewport/scaling matrix appropriate to the state. Existing May 2026 screenshots are historical references and do not satisfy this gate.

Current state: pending because the in-app browser was unavailable on 2026-07-10. Phase 0 remains open until fresh evidence is captured and reviewed.
