# Phase 12 verification record

Executed on Windows on 2026-07-13 against the final Phase 12 source tree.

## Clean installation and static gate

| Check | Result |
|---|---|
| `npm ci` | Passed; npm completed with exit 0 (the outer command wrapper reached its time limit immediately before npm exited) |
| `npm ls --depth=0` | Passed; direct tree matches the lockfile |
| `npm run content:check` | Passed; 4 generated compact decks current |
| `npm run schemas:check` | Passed; 13 generated validators current |
| `npm test` | Passed; 140/140 |
| `npm run typecheck` | Passed |
| `npm run lint` | Passed |
| `npm audit --audit-level=high` | Passed; 0 vulnerabilities |
| `npm run build` | Passed; 145 transformed modules, no production source maps |

## Browser feature gate

The suites ran sequentially with isolated Vite instances:

| Suite | Result |
|---|---|
| Renderer shell and all 13 destinations | 13/13 |
| Today | 2/2 |
| Archive v2 | 1/1 |
| Content packs | 2/2 |
| Projects | 2/2 |
| Receipts/Beacon | 1/1 |
| Practices | 1/1 |
| Symphony replay/export | 1/1 |
| Journal export | 1/1 |
| Phase 12 release matrix | 2/2 |
| **Total** | **26/26** |

The release matrix visits every destination in all three themes, checks the active navigation state, captures representative screenshots, runs axe, then checks Journal at 960 x 620 and 200% text before opening Practices through the command palette. There was no horizontal overflow and no serious or critical axe finding in those states.

## Rust and native Windows gate

| Check | Result |
|---|---|
| `cargo fmt --all -- --check` | Passed |
| `cargo check --all-targets` | Passed |
| `cargo clippy --all-targets -- -D warnings` | Passed |
| `cargo test --all-targets` | Passed; 31/31 |
| `npm run test:desktop:build` | Passed; test-only embedded WebDriver build |
| `npm run test:desktop` | Passed; 6/6 native scenarios |

Native scenarios cover shell/navigation, Archive, real save and restore, annotation/watcher flow, Project persistence across restart, keyboard dialogs, and large text. Post-session diagnostics emitted generic Unix permission and missing standalone-driver hints, but the embedded Windows Edge session itself completed all six scenarios.

## Portable artifact and budgets

- Command: `npm run tauri:build:portable`
- Artifact: `src-tauri/target/release/sortilune.exe`
- Size: 6,907,392 bytes (budget 7,340,032 bytes)
- SHA-256: `802ee0a83ed376d3cb4d1cf515a3070186e0b74d409e48644fa8bbc1452446aa`
- Startup: main window handle appeared in 442 ms, remained responsive after five seconds, then exited cleanly
- Production frontend: 845,907 bytes (budget 884,736 bytes)

The frontend budget change and its measured Phase 6 comparison are recorded in ADR 0007.
