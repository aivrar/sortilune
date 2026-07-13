# ADR 0001: Compact JSON and in-memory Archive index

- Status: accepted
- Date: 2026-07-10
- Phase: 1

## Context

Sortilune’s plain files are the source of truth. The product research set four 10,000-record gates for choosing between a disposable compact JSON/in-memory token index and a Rust-owned SQLite FTS5 cache: cold indexed view no more than 2,000 ms, warm open no more than 300 ms, search p95 below 100 ms, and one-record incremental update below 100 ms.

The benchmark uses the deterministic mixed-chamber fixture, the real `ArchiveRepository` legacy adapters, a bounded 32-read queue, and the reusable `CompactArchiveIndex`. It records five complete file-read, normalization, and index-rebuild samples and gates on their median while retaining p95, maximum, and raw samples for variance review. It also writes a deliberately corrupt cache under `archive/_sortilune/cache`, deletes that cache, and hashes every source record before and after.

## Decision

Use a rebuildable compact JSON snapshot and an in-memory token index. Do not add SQLite or any generic webview SQL permission.

The Windows x64 reference run on Node 24.11.1 measured:

| Gate | Result | Budget |
|---|---:|---:|
| Cold read, normalize, and index 10,000 records (five-run median) | 1,767.25 ms | 2,000 ms |
| Cold rebuild p95 / maximum | 1,881.88 ms | diagnostic |
| Warm parse and token-index construction | 102.11 ms | 300 ms |
| Search p95 across 200 mixed queries | 1.75 ms | 100 ms |
| Single-record incremental update | 0.21 ms | 100 ms |

The compact snapshot was 2,478,891 bytes. Source digests before and after corrupt-cache deletion were identical. The immutable Phase 1 evidence is committed at `docs/benchmarks/phase1-archive-index.json`. `npm run benchmark:archive` exercises the current implementation and writes its current-phase result separately; Phase 4 evidence is at `docs/benchmarks/phase4-archive-index.json`.

## Consequences

- Phase 4 will persist only disposable index data under `archive/_sortilune/cache`; deleting it must always be safe.
- Archive files and annotations remain authoritative and outside the disposable cache.
- The in-memory index exposes bounded record metadata only. Diary body indexing remains an explicit later privacy choice.
- Phase 4 must add filesystem invalidation, manual rebuild, health reporting, and cross-platform CI measurements.
- If a supported reference runner later misses a gate consistently, reopen this ADR and evaluate a Rust-owned SQLite FTS5 cache without granting generic SQL execution to the webview.
