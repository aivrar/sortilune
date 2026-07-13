# Phase 4 implementation map — Archive v2

- Status: complete; smoke-tested and independently audited
- Prepared: 2026-07-13
- Scope: P4-01 through P4-15 and the complete Phase 4 verification/exit gate
- Prior decision: [ADR 0001](../adr/0001-archive-index.md), compact JSON snapshot plus an in-memory token index

## 1. Evidence refreshed before implementation

Phase 4 retains the Phase 1 index decision. The 10,000-record reference fixture already passed the selected architecture gates: 1,767.25 ms median cold rebuild, 102.11 ms warm open, 1.75 ms search p95, and 0.21 ms one-record update. The source digest stayed identical after deleting a corrupt disposable cache.

The implementation also follows these current primary sources:

- Tauri's official filesystem plugin guide documents debounced `watch`, recursive watching, the Rust `watch` feature flag, and explicit `fs:allow-watch`/`fs:allow-unwatch` permissions: <https://v2.tauri.app/plugin/file-system/>.
- The installed plugin API (`@tauri-apps/plugin-fs`) confirms that `watch` returns an unwatch function and emits typed event paths/kinds. Sortilune will use the debounced API, never a polling loop.
- Unicode Standard Annex #29 defines default word boundaries: <https://www.unicode.org/reports/tr29/>. ECMA-402 standardizes `Intl.Segmenter` word segmentation: <https://tc39.es/ecma402/#sec-intl-segmenter-constructor>. The index will prefer `Intl.Segmenter` and retain a Unicode-regex fallback for older runtimes.
- W3C's Date Picker Dialog example defines the expected calendar key model (arrows, Home/End, Page Up/Down, one date in the tab sequence, and announced month/year changes): <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/>.
- W3C's Grid pattern requires managed focus for an interactive grid and documents arrow/Home/End behavior: <https://www.w3.org/WAI/ARIA/apg/patterns/grid/>.

No network service, database, generic write permission, or third-party UI dependency is needed.

## 2. Non-negotiable data boundaries

```text
archive/<chamber>/*                 authoritative historical source; Archive v2 never edits it
archive/_sortilune/annotations.json authoritative user annotations; atomic replacement
archive/_sortilune/cache/*          disposable index/thumbnail material; always rebuildable
```

The existing `write_archive` and `write_archive_batch` commands remain restricted to historical archive records. Two narrowly scoped Rust commands will be added instead of broadening them:

1. annotation read/write at the one exact annotations path, with duplicate-key/depth/size validation and atomic replacement;
2. cache read/write/reset below the one exact cache root, with an allowlisted filename grammar and strict byte limits.

Filesystem watching remains read-only and scoped to `$APPDATA/archive` and descendants. Watcher events for `_sortilune/cache` are ignored so Sortilune cannot trigger its own refresh loop. Annotation changes update the workspace without touching source records.

## 3. Persistent contracts

### AnnotationStore v1

The store owns record-local user metadata keyed by immutable archive record ID:

- optional user title;
- bounded, normalized tags;
- favorite and hidden flags;
- bounded collection IDs;
- per-entry update timestamp;
- named collection definitions with stable IDs and timestamps.

Unknown/corrupt stores fail visibly and are not overwritten automatically. Writes validate in TypeScript and again at the Rust JSON boundary, then atomically replace only `annotations.json`. Empty annotations may be pruned from the document, but source records are never changed.

### Archive cache v1

The compact snapshot contains only bounded derived fields, a format version, generation timestamp, and source count. It never contains raw provenance, unrestricted payload JSON, or Diary body text. A corrupt, incompatible, or missing snapshot is ignored and rebuilt from source. Deterministic thumbnail descriptors are derived from stable record fields; generated markup contains no source-provided HTML, CSS, or URL.

### Settings v2 extension

Add an optional `archive` object so existing v2 documents remain valid:

- `search_diary_body`, default `false`;
- `on_this_day`, default `true`.

The setting serializer always emits the object after migration. Enabling Diary body search is explicit and local. Disabling it removes body tokens from the live index and the next disposable snapshot. The snapshot never persists Diary body text even when live body search is enabled.

## 4. Runtime architecture and implementation order

### Slice A — repositories and safe storage (P4-05, P4-06)

- Add annotation/cache domain types, validators, repositories, fixtures, and Rust commands.
- Add read-one/list-descriptor methods to `ArchiveRepository` without changing existing normalization.
- Prove atomic replacement, path confinement, size/depth/duplicate-key rejection, corrupt-store preservation, and source immutability.

### Slice B — index and workspace (P4-01 through P4-04, P4-10 through P4-12)

- Extend `CompactArchiveIndex` to index safe searchable fields, annotations, relationship IDs, projects, and optional in-memory Diary body text.
- Track records by both ID and path so changed, removed, malformed, and restored files can be applied incrementally.
- Add an `ArchiveWorkspace` state machine with `idle/loading/ready/degraded/error`, last rebuild timestamp, watcher status, error count, and generation number.
- Load a compatible cache when possible, reconcile it to source, and always expose manual rebuild.
- Start one debounced recursive watcher on mount; stop it on unmount. Coalesce event paths, ignore assets/cache noise, and update only affected records. If watching is unavailable, continue with the visible manual rebuild path.
- Preserve selected record, filters, view, scroll context, and annotations during incremental changes. A removed selected record becomes an explicit unavailable state rather than silently selecting another.

### Slice C — relationships and views (P4-07 through P4-09, P4-13)

- Resolve record relations in both directions. Render relation kind, target summary, and navigation when present; show a clear dangling state when absent.
- Validate every asset reference against the indexed path set. Missing/corrupt media gets a visible placeholder and textual status.
- Add Timeline, Calendar, Gallery, and Collections views over one filtered result set.
- Calendar uses a seven-column grid, roving focus, arrow navigation, Home/End, Page Up/Down, and an announced month heading. Empty days remain understandable, and day activation filters the shared result set.
- Gallery thumbnails are deterministic, app-generated, non-executable visuals. The textual record title/type remains available independently of the image.
- `On this day` is a clearly labelled optional section and disappears entirely when disabled.

### Slice D — annotations, selection, inspection, settings (P4-04, P4-05, P4-14, P4-15)

- Add annotation controls for title, tags, favorite, hidden, and collections.
- Hidden records are excluded by default and can be deliberately revealed with a filter chip.
- Add multi-select and a stable selection manifest handoff for Phase 11; it contains IDs and paths, not copied private bodies.
- Retain Open folder, Rebuild, raw payload inspection, and recoverable malformed-file details.
- Add Archive settings for index health/rebuild, Diary body search, and On this day.

### Slice E — responsive visual integration

- Replace the dense chamber button row with a view toolbar and wrapping filter-chip region.
- Maintain a single-column compact layout, a balanced two-pane standard layout, and a wide gallery/calendar layout.
- Keep all primary actions visible at 390 CSS px and 200% text scaling; no horizontal page scroll.
- Use existing theme tokens and primitives. Add no theme-specific hard-coded foreground/background pairing.

## 5. Search and privacy rules

Always searchable:

- source summary and filename;
- chamber and record type;
- source ID/label;
- user title, tags, and collection names;
- relation target IDs/kinds;
- explicit safe payload fields such as prompt question/word, option/result labels, project names, and built-in content labels.

Never searchable:

- raw provenance/certificates/signatures;
- asset bytes or generated markup;
- arbitrary recursive payload serialization;
- Diary body unless `search_diary_body` is enabled.

Search is normalized for presentation only (NFKC plus locale-independent lowercasing); persistent source strings and identity values remain byte-for-byte unchanged. Query terms use AND matching. Empty queries preserve chronological order.

## 6. Test and smoke matrix

### Domain/transport tests

- annotation validation, normalization, round trip, interrupted atomic replacement, corrupt-store preservation, and deletion-cache/source-integrity checks;
- cache compatibility/corruption/reset and deterministic thumbnail vectors;
- incremental add/change/remove/malformed/restore, duplicate IDs, relation resolution, and body-search privacy;
- 10,000-record cold/warm/query/update benchmark gates;
- Rust path traversal, symlink/junction, oversized, malformed UTF-8, duplicate-key, excessive-depth, and wrong-command-path cases.

### Renderer and native smoke tests

- each Archive view in empty, populated, filtered, malformed, dangling-relation, and missing-asset states;
- annotations persist after restart and cache deletion;
- external create/change/remove/restore appears without application restart and never overwrites annotations;
- keyboard-complete calendar, view switcher, record list, relation links, dialogs, and multi-select;
- Diary body secret is absent from results and cache when disabled;
- compact/standard/wide and dark/light/high-contrast screenshots, plus axe checks;
- native Open folder, watcher, rebuild, and raw payload flows.

### Required phase-boundary suite

Run all commands listed in roadmap section 17, including optimized portable build, plus Phase 4 renderer/native suites. Record results and artifacts under `docs/phase4/`.

## 7. Independent post-smoke self-audit map

After every smoke test is green, perform a separate direct code review and record it in `PHASE_4_POST_SMOKE_SELF_AUDIT.md`. Trace these connections without relying on test results:

1. every UI mutation to annotation validation, Rust boundary, atomic commit, reload, and re-index;
2. watcher mount to event coalescing, path classification, update/remove, render notification, and unwatch;
3. each setting from schema/default/migration/state/UI through its runtime privacy behavior;
4. each source record to index fields, all four views, detail inspection, relations, selection, and annotations;
5. cache deletion/corruption to rebuild, with annotations and historical files outside every cleanup path;
6. every dangling/malformed/missing state to visible recovery copy and keyboard reachability;
7. unmount/remount to listener cleanup and absence of duplicate watchers.

Phase 4 is complete only when P4-01 through P4-15, every verification checkbox, the exit gate, the full smoke suite, visual review, and this independent connection audit are all green and committed.

Completion evidence is recorded in [the verification report](./PHASE_4_VERIFICATION.md), [visual review](./PHASE_4_VISUAL_REVIEW.md), and [post-smoke self-audit](./PHASE_4_POST_SMOKE_SELF_AUDIT.md).
