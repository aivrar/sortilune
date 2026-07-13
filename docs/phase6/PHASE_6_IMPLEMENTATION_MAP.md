# Phase 6 implementation map — creative Projects

- Status: approved for implementation under the proportional personal-app scope
- Prepared: 2026-07-13
- Scope: P6-01 through P6-12 and the complete Phase 6 verification/exit gate
- Format: `sortilune.project/v1`, one readable JSON document per project

## 0. Proportionality review

Phase 6 is a user-facing addition for one trusted local Windows user. Projects are retained in full because they turn isolated chambers into coherent, resumable creative sessions. The implementation protects ordinary work from crashes, malformed files, and interrupted writes; it does not build a hostile multi-user workflow platform.

| Decision | Phase 6 scope |
|---|---|
| Keep | Projects workspace, three built-in templates, create/rename/duplicate/close/delete/resume, notes, previous/next/skip/revisit, progress and completion summaries, template version pinning, unobtrusive in-chamber context, Archive relationships/timeline, keyboard use, atomic local writes, corrupt-file visibility, and non-cascading deletion. |
| Simplify | Use one versioned Project schema with definitions for template, step, and record reference; store one JSON file per project; snapshot the selected template into each new project; use a small ordered-step coordinator rather than a generic workflow engine; archive the chamber result first and commit its project reference second, with explicit recovery if the second write fails; focus UI/native release checks on Windows. |
| Drop | A plugin-defined or graph-based workflow engine, custom template editor, template migrations, a database, multi-user locking, a distributed filesystem transaction coordinator, attacker-oriented path/fuzz campaigns, enterprise policy, and mandatory macOS/Linux certification. |

Existing low-cost regression checks remain. A visible template step or control will not be removed merely to reduce implementation effort.

## 1. Evidence refreshed before implementation

The design follows current primary guidance and the existing Sortilune architecture:

- [Microsoft NavigationView guidance](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/navigationview) recommends consistent adaptive top-level navigation and a shallow hierarchy. Projects remains one top-level workspace; an individual project is a detail state inside it rather than another rail layer.
- [Microsoft's Windows accessibility overview](https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessibility-overview) treats keyboard access, semantic names/roles, contrast, and logical focus as core quality. Project creation, step controls, dialogs, and recovery actions therefore use native HTML controls and a complete tab path.
- [Microsoft keyboard interaction guidance](https://learn.microsoft.com/en-us/windows/apps/develop/input/keyboard-interactions) supports efficient keyboard-only operation. Sortilune uses normal buttons, links, inputs, and focus restoration instead of a custom keyboard interaction model.
- [Tauri's official command guide](https://v2.tauri.app/develop/calling-rust/) documents typed renderer-to-Rust commands. Project persistence uses narrow list/read/write/delete commands rooted by Rust under app data; no generic renderer-selected path is added.
- Existing `RouteRegistry`, `ArchiveRepository`, `Relation`, Today route propagation, and app-data atomic writer are authoritative local foundations. Phase 6 extends them instead of introducing parallel navigation, archive, or storage systems.

Dependency decision: add no production dependency, UI framework, database, state library, filesystem plugin scope, network service, or security package.

## 2. User-visible workflow

```text
Projects landing
  -> choose one of three templates
  -> name project
  -> project detail with ordered steps and current action
  -> open current chamber with a compact project strip
  -> save a normal chamber result
  -> Archive record gains Project + step relation
  -> project stores a normalized immutable record reference
  -> return to project / continue to next step
  -> completion summary and Archive timeline
```

The landing view shows active work first and closed/completed work separately. The detail view shows one clear current action, the whole ordered outline, progress, editable project notes, and restrained management actions. It does not add welcome pages, congratulations screens, or nested navigation chrome.

The Daily constellation template is `Today -> selected chamber -> Diary`. Its middle step presents a bounded choice of compatible chambers inside the Project detail. Choosing a chamber changes only that project step snapshot; this is not a generic branching engine.

## 3. Project v1 document

`src/schemas/v1/project.schema.json` is the public contract. Its `$defs` describe `ProjectTemplate`, `ProjectStep`, and `ProjectRecordReference`, satisfying P6-01 without four separately persisted document types.

A project contains:

- `schema`, `schema_version`, UUID `id`, bounded `name`, `status`, and created/updated timestamps;
- a pinned template snapshot: stable ID, integer version, display metadata, and the exact initial step definitions;
- ordered mutable steps with stable step IDs, destination, display copy, state, optional selected destination, note, timestamps, and at most one immutable Archive reference;
- `current_step_id` and bounded project notes.

Step states are `pending`, `current`, `completed`, or `skipped`. Exactly one unfinished step may be current. Completed steps require a record reference. Skipped steps require no fabricated record. Revisit clears the selected step's completion/skip state and makes it current without deleting its earlier Archive record; the prior reference remains visible in Archive and is superseded only in the mutable project document.

Template pinning is a copy-on-create snapshot. Later built-in wording or step changes affect new projects only. Phase 6 does not implement template migration.

## 4. Persistence and recovery contract

Project files live at `projects/<uuid>.json` under the Tauri app-data root. Renderer code supplies a UUID and validated JSON, never a path. Rust exposes only:

- list project IDs;
- read one project document;
- atomically write one validated, bounded UTF-8 JSON document;
- delete one project document.

The TypeScript `ProjectRepository` owns schema/semantic validation, cloned snapshots, serialized mutations, creation, rename, duplicate, close/reopen, delete, step navigation, notes, and record attachment. A damaged file appears as a recoverable row with its filename and error; it is not silently discarded or overwritten.

Archive and projects are separate readable roots, so Phase 6 does not claim an impossible cross-root atomic transaction. The reliable sequence is:

1. save the complete Archive record with project and step relations;
2. atomically rewrite the project with its normalized reference;
3. only then expose the step as completed.

If step 2 fails, the Archive record remains intact and the project remains incomplete. On Project load/resume, reconciliation searches Archive relations for that exact project/step and offers or automatically performs the idempotent missing-reference attachment. The UI says that the result was saved and project progress needs recovery; it never asks the user to recreate a saved result and never marks the step complete without a stored reference.

Deleting a project deletes only its one mutable project file. The confirmation and result summary state how many related Archive records remain and provide an Archive action. No Archive delete command is called.

## 5. Application and chamber integration

`ProjectContext` is derived only from route parameters (`project_id`, `project_step_id`) validated against the loaded project. Shared helpers provide:

- the compact context model for chamber rendering;
- the Project relation with step/template metadata for Archive drafts;
- optional deterministic/derived route values already supported by a compatible chamber;
- normalized `ProjectRecordReference` creation from `SavedArchiveRecord`.

Compatible Phase 6 destinations are Today, Oracle, Constraint, Canvas, Decider, and Diary. They retain their normal standalone behavior. When opened from a project they:

1. show a compact, dismiss-free project strip above the chamber content;
2. preserve any Today-derived `daily-record` relation and add the separate Project relation;
3. save through the existing `ArchiveRepository` and notify the project coordinator with the real returned record/path;
4. return or offer a direct return to the project after successful attachment.

Today is already stored through `DailyRecordRepository`. Phase 6 adds project/step relations to that archive draft when Today is opened as a project step and attaches its returned record in the same way. An already-created deterministic DailyRecord can be reconciled only when it contains the matching Project step relation; unrelated records are never guessed.

## 6. Archive and handoff behavior

Archive already indexes and filters `project` relations. Phase 6 adds friendly project names, step labels, and a chronological project timeline/detail link without building a graph engine. Missing/deleted projects fall back to a clear retained-record label using the stored relation metadata.

The Phase 11 handoff is a pure exported model containing project identity, pinned template metadata, notes, ordered steps, and ordered record IDs/paths. It writes no export file in Phase 6 and contains no hidden runtime state.

## 7. Implementation slices

### Slice A — domain, schema, native storage (P6-01, P6-02, P6-12)

- Add the Project v1 schema, domain types, semantic validator, built-in immutable template snapshots, and generated validator.
- Add narrow Tauri project commands, permissions/capability wiring, startup temp cleanup, and native unit tests.
- Implement the repository with a memory transport for deterministic tests and the Tauri transport for the app.

### Slice B — repository behavior and recovery (P6-03, P6-04, P6-08)

- Implement every lifecycle mutation and ordered step transition as validate-before-write operations.
- Add normalized Archive references and idempotent reconciliation from exact project/step relation metadata.
- Return a deletion summary containing the retained related-record count; never cascade.

### Slice C — Projects workspace and templates (P6-05, P6-09, P6-10)

- Replace the placeholder route with the Projects landing/detail UI and three template cards.
- Add progress, current action, middle-step chamber choice, previous/next/skip/revisit, notes, close/reopen, duplicate, delete, and completion summary.
- Add responsive styles, focus management, live status, and compact high-contrast-safe project context.

### Slice D — chamber and Archive integration (P6-06, P6-07, P6-11)

- Add route/context helpers and connect Today, Oracle, Constraint, Canvas, Decider, and Diary save paths.
- Preserve DailyRecord relationships and existing standalone inputs.
- Add Archive project labeling/timeline navigation and the Phase 11 handoff model.

### Slice E — verification and independent audit

- Run schema generation/check, content check, unit, typecheck, lint, full renderer, dedicated Phase 6 renderer, Rust format/check/clippy/test, native WebView2, dependency audit, size report, and optimized portable build.
- Exercise create/interruption/restart/resume/complete for all three templates, second-write recovery, non-cascading delete, missing record, missing optional content, keyboard, compact layout, theme, and 200% scaling.
- After smoke is green, trace every connection directly in code, fix all findings, rerun affected gates, and record the separate audit.

## 8. Required verification matrix

### Domain and repository

- schema accepts a valid project and rejects missing, contradictory, oversized, unknown, or invalid state;
- every built-in template creates the exact pinned ordered snapshot;
- create/read/restart, rename, duplicate, close/reopen, delete, notes, previous/next, skip, revisit, and completion persist correctly;
- concurrent UI mutations serialize; failed writes leave the previous memory/disk state intact;
- damaged and disappeared files remain recoverable UI states;
- a step cannot be completed without a valid saved Archive reference;
- Archive-success/project-failure leaves the step incomplete and exact reconciliation attaches it once;
- deletion returns retained related-record information and never mutates Archive;
- handoff output is deterministic and contains every referenced record in step order.

### Renderer and native smoke

- all three templates can be interrupted after every step, app-restarted, resumed, completed, and inspected through Archive;
- project context is readable but does not obscure each chamber's primary result or controls;
- Today-derived work stores both `daily-record` and `project` relations;
- missing referenced records and missing/disabled optional packs show useful fallbacks without blocking unrelated navigation;
- every primary flow is keyboard-only, axe-clean, and maintains a logical focus target;
- landing, detail, confirmation, recovery, empty/error, and completed states work at compact/standard/wide sizes, all themes, high contrast, and 200% text scale;
- native commands survive restart and representative malformed/oversized documents without partial replacement;
- the optimized portable Windows executable launches and persists/resumes Projects.

## 9. Independent post-smoke self-audit map

After all Phase 6 smoke tests pass, review the source without relying on test results and record `PHASE_6_POST_SMOKE_SELF_AUDIT.md`. Trace:

1. template selection -> validated project -> atomic project file -> landing/detail refresh;
2. every project mutation -> serialized repository operation -> schema/semantic validation -> disk-first commit -> immutable snapshot publication;
3. project detail current step -> route params -> chamber ProjectContext -> displayed strip;
4. each compatible save -> DailyRecord relation where applicable -> Project relation -> Archive commit -> normalized reference -> project commit -> progress refresh;
5. injected second-write failure -> preserved Archive record -> incomplete project -> reconciliation -> one attached reference;
6. previous/next/skip/revisit and restart at every boundary, checking state invariants and no hidden in-memory dependency;
7. delete confirmation -> related record count -> project-only delete -> retained Archive filters/detail/timeline;
8. template snapshot immutability across duplicate/new version scenarios;
9. Archive friendly labels and missing-project fallback using relation metadata alone;
10. Phase 11 handoff model, route/capability/permission wiring, temp cleanup, focus/live-region cleanup, responsive CSS, and unmount behavior.

Phase 6 is complete only when P6-01 through P6-12, every verification item, the exit gate, the proportional smoke matrix, visual review, and this separate connection audit are green and committed.
