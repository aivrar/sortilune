# Phase 4 verification — Archive v2

- Status: passed
- Verified: 2026-07-13
- Scope: P4-01 through P4-15, every Phase 4 verification item, and the exit gate
- Platform: Windows x64, native WebView2 and Chrome renderer harnesses

## Performance gate

The committed 10,000-record run is `docs/benchmarks/phase4-archive-index.json`:

| Measurement | Result | Gate | Status |
| --- | ---: | ---: | --- |
| Cold indexed view, median | 1,479.04 ms | 2,000 ms | pass |
| Warm open | 166.24 ms | 300 ms | pass |
| Search p95 | 1.11 ms | 100 ms | pass |
| Incremental one-record update | 0.30 ms | 100 ms | pass |

All 10,000 source records and index entries were retained. The source-tree digest before and after corrupt-cache creation/deletion was the same SHA-256 value, `5034a36ce305c30009121f9184d4474fddb56e9c21f4232e5a8ca48257dd04b0`.

## Final phase-boundary commands

| Command | Result |
| --- | --- |
| `npm ci` | pass; 588 packages installed, 0 vulnerabilities |
| `npm test` | pass; 95/95 |
| `npm run typecheck` | pass |
| `npm run lint` | pass |
| `npm run schemas:check` | pass; 8 schemas current |
| `npm audit --audit-level=moderate` | pass; 0 vulnerabilities |
| `npm run build` | pass; optimized renderer build |
| `npm run test:renderer` | pass; 13/13 Chrome scenarios |
| `npm run test:phase4` | pass; complete Archive v2 scenario plus axe |
| `cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check` | pass |
| `cargo check --manifest-path src-tauri/Cargo.toml --all-targets` | pass |
| `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | pass |
| `cargo test --manifest-path src-tauri/Cargo.toml --all-targets` | pass; 23/23 |
| `npm run tauri:build:portable` | pass; optimized `src-tauri/target/release/sortilune.exe` |
| `npm run test:desktop:build` | pass; instrumented native executable |
| `npm run test:desktop` | pass; 5/5 real WebView2 scenarios |
| `npm run benchmark:archive` | pass; all four gates and digest invariant |
| `git diff --check` | pass |

The native harness emits inaccurate post-session diagnostics about Unix execute bits and an absent external `tauri-driver`; this project deliberately uses the embedded Windows driver. The five native scenarios executed and passed before those service-cleanup diagnostics.

## Behavioral evidence

- Privacy: default search did not find a Diary-only secret, and the cache payload did not contain it. Enabling body search changes only the in-memory index; snapshot serialization strips the private field.
- Cache destruction: native smoke directly read the annotation file after cache deletion, then rebuilt and displayed the same user title. Source content remained unchanged.
- External edits: the real recursive watcher added and changed a native fixture without restart. Unit coverage also verifies malformed, restored, and removed states.
- Relations and assets: renderer smoke navigated a relation, exposed a dangling/missing target, and reported a missing asset while deterministic app-generated previews remained usable.
- Accessibility: Calendar roving focus and relation buttons were exercised; axe reported no serious or critical WCAG 2 A/AA/2.1 AA issues. Native keyboard dialogs and 200% text reflow passed without page overflow.
- Compatibility: legacy JSON and Diary Markdown remain normalized in memory, discoverable, and never rewritten by the Archive browser.

## Exit decision

Pass. Every legacy/new record is discoverable and inspectable, valid records are annotatable and relation-aware, malformed/missing states remain explicit, and a destroyed cache rebuilds without losing annotations or historical source files.
