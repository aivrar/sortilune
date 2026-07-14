# Phase 12 dependency review

Reviewed: 2026-07-13

## Outcome

The dependency set is proportionate to a framework-free Tauri application. Every direct runtime dependency has a current code path, the clean install resolves correctly, and `npm audit --audit-level=high` reports zero vulnerabilities.

Two safe patch updates were applied: ESLint 10.6.0 to 10.7.0 and tsx 4.23.0 to 4.23.1. The license census was regenerated after the lockfile changed.

## Direct runtime dependencies

| Dependency | Purpose | Decision |
|---|---|---|
| `@tauri-apps/api` | Native invocation and app/window integration | Keep |
| `@tauri-apps/plugin-fs` | Bounded Archive reads, watches, and existence checks | Keep |
| `@tauri-apps/plugin-http` | Calls to the five documented public-data hosts | Keep |
| `spdx-expression-parse` | Validates declarative content-pack licenses | Keep at 3.0.1 |
| Tauri and the Rust fs/http/dialog plugins | Windows shell, storage, network, and native dialogs | Keep |
| `serde`, `serde_json`, `wallpaper`, `windows-sys` | Native serialization and Windows-specific integration | Keep |

## Deferred major versions

- `puppeteer-core` 25.3.0 is a major upgrade from 24.43.1. It is a development-only browser-test driver; the current complete WebDriver suite passes. Upgrade it separately with browser-harness compatibility testing.
- `spdx-expression-parse` 4.0.0 is a major upgrade from 3.0.1. It sits on the pack-validation boundary; the current parser is used, locked, and not reported vulnerable. Upgrade it only with the pack fixture and import suite.

These are maintenance opportunities, not release defects. No dependency was added merely to satisfy Phase 12.
