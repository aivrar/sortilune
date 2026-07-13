# Phase 4 independent post-smoke self-audit

- Status: passed after findings were fixed and reverified
- Audited: 2026-07-13
- Method: direct code-level connection trace performed after smoke testing; tests were evidence, not a substitute for inspection

## 1. Annotation mutation trace

`browser.js` collects title, normalized tag input, favorite/hidden state, and collection choices. `ArchiveWorkspace.updateAnnotation` routes the mutation to `ArchiveAnnotationRepository`, which serializes concurrent mutations, reloads the latest store, normalizes bounded values, validates against AnnotationStore v1, and emits one complete document. Creating and assigning a new collection now occurs in the same repository transaction and one file write.

`lib/fs.ts` exposes only the exact annotation command. Rust validates UTF-8, duplicate keys, depth, root fields, record/collection shapes, identifiers, bounds, uniqueness, and booleans; `secure_archive_destination` confines the exact path; `write_atomic` replaces the file. The watcher reloads annotations and rebuilds derived records. No annotation path calls the historical source-write command.

Result: connected, atomic, source-preserving, and recoverable. A corrupt existing store disables editing and is never overwritten automatically.

## 2. Watcher and incremental refresh trace

Archive mount subscribes before load, reconciles source, then starts one debounced recursive Tauri watcher. The capability includes only read/existence/watch/unwatch access below `$APPDATA/archive`. Event paths are normalized; traversal/unrelated paths are rejected; `_sortilune/cache` is ignored; the exact annotation path reloads metadata; record paths call `readPath`; assets invalidate presentation state.

`applyPaths` removes the previous path-index entry, then adds a valid/error replacement or deletes a disappeared file. It updates counts/generation and notifies the renderer without clearing filters, view, selection, or annotations. A removed selected path now renders an explicit unavailable pane. `stop` invokes the unwatch closure and clears subscribers. Listener promise rejections are caught instead of becoming unhandled rejections.

Result: connected for create/change/remove/malformed/restore, with manual Rebuild as the visible watcher fallback and no cache self-loop.

## 3. Settings and privacy trace

Settings v2 permits an optional bounded `archive` object. Defaults, legacy migration, persisted-state normalization, serialization, Settings controls, and Archive mount agree on `search_diary_body=false` and `on_this_day=true`.

Safe payload extraction allowlists presentation fields; it does not recursively serialize arbitrary payload/provenance. Diary body enters only `private_search_text` while opt-in is enabled. `CompactArchiveIndex.snapshot` and `ArchiveCacheRepository.save` strip that field unconditionally. Disabling the setting rebuilds the live index without body tokens. On this day is omitted when disabled and uses the user's local calendar day.

Result: connected; default and persisted-cache privacy are fail-closed.

## 4. Source-to-view and relation trace

`ArchiveRepository` enumerates fixed chambers, returns recoverable errors instead of mutating malformed files, and normalizes legacy/current records. `ArchiveWorkspace` keys live items and index records by path, preserving duplicate record IDs without collision. The same filtered result set feeds Timeline, Calendar, Gallery, and Collections; details expose provenance, format, raw source payload, annotations, assets, and relations.

Relations resolve both directions. All matching duplicate-ID targets remain available; navigation carries the target path when route bounds allow and otherwise selects locally. Missing targets are labelled. Missing assets receive textual state. Multi-select stores only ID/path handoff metadata in session storage.

Result: every record state stays discoverable/inspectable, and duplicate IDs no longer make relation navigation ambiguous.

## 5. Cache ownership and destruction trace

The cache snapshot is bounded, rejects unknown/wrongly typed/private fields, and stores only derived index data. Rust cache writes accept valid UTF-8 JSON only, below the exact cache root and 10 MB limit. Cache clear inspects the cache plus both ancestors, rejects symlinks/junction redirection and nested links, confirms canonical confinement, counts regular files, and deletes only `archive/_sortilune/cache`.

Annotations are the sibling `archive/_sortilune/annotations.json`; historical records are outside `_sortilune`. The native smoke directly confirmed the annotation document after deletion and the source digest benchmark confirmed historical bytes before/after cache deletion.

Result: cache is disposable without a user-data cleanup path.

## 6. Failure, keyboard, and lifecycle trace

Malformed files, dangling relations, missing assets, watcher failure, annotation corruption, cache failure, and selected-source removal all have explicit text and recovery guidance. A transient cache write failure now sets workspace health to degraded; successful persistence clears only that cache-specific error and returns health to ready.

Calendar has one tab stop and handles arrows, Home/End, Page Up/Down, month boundaries, and day clamping. Relation targets and all view/filter/detail operations use native buttons/inputs. Dialog focus and restoration come from the shared primitive. The view switcher is a labelled group rather than claiming unsupported toolbar key behavior.

Result: failure states do not masquerade as success, keyboard paths remain connected, and remount does not duplicate watchers.

## 7. Security and permission trace

The command manifest, invoke handler, generated allow/deny permissions, capability allowlist, renderer bridge, and security-map test all contain the same three new commands. No generic filesystem write permission was added. Recursive watch remains read-only. SVG/HTML cache writes were removed as unnecessary; deterministic previews are app-generated CSS data, not persisted active content.

Result: reviewed permission surface is minimal and consistent from renderer call to Rust handler.

## Findings fixed during the independent audit

1. Hardened compact-cache validation for optional scalar types, timestamps, paths, record counts, unknown/private fields, and reusable key sets.
2. Preserved the immutable Phase 1 benchmark and moved current output to a Phase 4 artifact.
3. Rejected linked cache ancestors, not only links inside the cache directory.
4. Added native AnnotationStore envelope/entry validation and narrowed cache writes to JSON.
5. Corrected cache health so a failed write cannot report ready, and successful recovery clears the transient error.
6. Made new-collection creation plus assignment one atomic store write.
7. Preserved duplicate-ID relation identity with path-aware navigation.
8. Added an explicit unavailable state when an externally selected source disappears.
9. Corrected error-record filter behavior, local On-this-day dates, and filename-derived error dates.
10. Completed Calendar edge navigation/day clamping and changed the view switcher to the correct accessibility role.
11. Reduced Collections grouping from collection-by-record rescans to one record pass.
12. Caught asynchronous watcher listener failures and strengthened native post-rebuild synchronization.

Each finding was followed by focused tests, the full renderer/Phase 4 suites, native WebView2 smoke, or the relevant Rust gate. No open audit finding remains.

## Exit assessment

P4-01 through P4-15 are directly connected across UI, state, validation, storage, permissions, observation, rendering, and recovery. All Phase 4 verification items pass. The exit gate is satisfied at 10/10 implementation, smoke-test, and independent-audit quality for the defined scope.
