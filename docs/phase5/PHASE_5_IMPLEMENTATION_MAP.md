# Phase 5 implementation map — safe content packs

- Status: complete; proportional verification and independent audit passed 2026-07-13
- Prepared: 2026-07-13
- Scope: P5-01 through P5-14 and the complete Phase 5 verification/exit gate
- Format: `sortilune.pack/v1`, one bounded `.sortilune-pack.json` data file

## 0. Proportionality review

Phase 5 is evaluated for a trusted local user who intentionally selects pack files. The pack feature is retained because custom decks, prompts, presets, constraints, and palettes materially extend the app. Ordinary malformed-file handling and durable writes remain worthwhile; an attacker-oriented plugin or supply-chain threat model does not.

| Decision | Phase 5 scope |
|---|---|
| Keep | Five useful pack kinds, authored examples, native open/save dialogs, clear validation errors, Pack Manager, enable/disable/uninstall, built-in content parity, chamber integration, starter export, archived content snapshots, atomic local writes, and authoring documentation. |
| Simplify | Treat size/depth/duplicate-key/Unicode checks as freeze/crash/corruption prevention; keep the already implemented digest and version metadata for dependable history without making security claims; use representative invalid fixtures and Windows-focused UI/native smoke rather than an exhaustive hostile-input or cross-platform matrix. |
| Drop | Further ReDoS/path-traversal exploit research, formal threat modelling, attacker-oriented fuzz campaigns, non-Windows release certification, and claims that pack handling is a hardened plugin sandbox. Packs are bounded data files, not executable plugins. |

Existing inexpensive regression tests are not removed merely because they exceed the minimum. No new security machinery or dependency is justified unless a concrete functional or data-loss defect requires it.

## 1. Evidence refreshed before implementation

Phase 5 treats selected packs as ordinary local files that may be malformed or accidentally incompatible. It does not attempt enterprise-grade adversarial hardening. The implementation follows these current primary sources:

- [Tauri's official dialog guide](https://v2.tauri.app/plugin/dialog/) documents Rust-side file selection through `DialogExt`, including a blocking one-file picker and extension filters. Sortilune will open the picker inside its dedicated Rust command; the renderer will never receive or submit an import path.
- [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259) says object member names should be unique and documents unpredictable behavior when they are not. Sortilune rejects a duplicate key at any depth before constructing the pack value.
- [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12) remains the published schema dialect. A checked-in schema and CSP-safe generated validator describe and enforce the public format after Rust performs the bounded file read.
- [Unicode Standard Annex #15](https://www.unicode.org/reports/tr15/) defines NFC canonical composition. All imported keys and strings are normalized to NFC, and keys that collide after normalization are rejected. Compatibility normalization is not used because it can erase meaningful distinctions.
- [Semantic Versioning 2.0.0](https://semver.org/) defines the accepted version grammar. Exact SemVer versions, including permitted prerelease/build components, identify immutable side-by-side revisions.
- [SPDX 3.0.1 license-expression grammar](https://spdx.github.io/spdx-spec/v3.0.1/annexes/spdx-license-expressions/) defines the license notation used by pack authors. Non-SPDX terms use an explicit custom-license form.

Dependency decision:

- add the official Rust-only `tauri-plugin-dialog`; no renderer dialog permission or JavaScript dialog package is needed;
- use Web Crypto and built-in Unicode normalization in the renderer after the bounded Rust file read; avoid extra cryptography/security dependencies;
- add no UI framework, database, network client, archive permission, generic filesystem write permission, HTML sanitizer, or regex package.

## 2. Local reliability boundary and non-negotiable invariants

```text
native dialog-selected file
  -> metadata/type/5 MB checks
  -> bounded UTF-8 + duplicate/depth/node parser
  -> recursive NFC normalization + collision check
  -> typed schema validation
  -> normalized compact JSON + SHA-256 identity
  -> generated app-data destination
  -> content file atomic commit
  -> registry atomic commit last
  -> typed read-only ContentRegistry
  -> chamber result with immutable pack reference + selected snapshot
  -> ArchiveRepository validation + atomic archive write
```

The following are release-blocking invariants:

1. The import command accepts no path argument and reads exactly the one file returned by its own native dialog.
2. The 5 MiB limit is checked before parsing so an accidentally huge file cannot stall the app.
3. Malformed UTF-8, duplicate keys, more than 32 JSON container levels, excessive node/item counts, unknown fields, non-finite/out-of-range values, and NFC key collisions fail before storage.
4. Packs contain data only. No accepted schema field represents HTML, CSS, SVG, JavaScript, a URL, a template, a command, or a filesystem path.
5. The imported filename is display-only. Stored filenames are SHA-256-derived lowercase hexadecimal components below the one `packs/content` root.
6. A `(pack_id, version)` is immutable. Reimporting identical bytes is idempotent; different content at the same identity is rejected. Newer and older versions may coexist.
7. Validation finishes before persistence. Repository writes are atomic, and an interrupted install remains recoverable.
8. Pack enablement never bypasses dependencies or integrity. Missing exact dependencies and digest mismatches make a version ineffective and visibly invalid.
9. Content consumers receive defensive snapshots through a read-only registry contract. They never receive storage paths or mutable registry objects.
10. Every result that used imported content includes pack ID, exact SemVer, digest, selected item ID, and the complete bounded selected-content snapshot before it reaches ArchiveRepository.
11. Updating, disabling, or uninstalling a pack cannot rewrite an archive file. An uninstalled historical version remains inspectable from its archived snapshot.
12. Pack operations are local and offline. They do not call an entropy or HTTP source.

## 3. Public pack contract

Every pack has exactly these common fields:

- `schema: "sortilune.pack"` and `schema_version: 1`;
- lowercase dotted `pack_id`, strict SemVer `version`, supported `kind`, bounded `name`, and optional bounded `description`;
- `author.name`, non-empty `attribution`, and either a valid SPDX expression or a bounded custom-license name/text;
- optional exact-version dependencies, unique by pack ID;
- one kind-discriminated `content` object.

Supported v1 payloads:

| Kind | Content | Primary limits |
|---|---|---|
| `oracle-deck` | cards with ID, name, meaning, optional symbol/category/keywords | 1–500 cards |
| `constraints` | constraint items with ID, text, optional category | 1–2,000 items |
| `diary-prompts` | prompt and word items with stable IDs | at least one; 2,000 prompts and 5,000 words maximum |
| `lottery-presets` | wheel, name-picker, shuffle, number, dice, or coin preset configurations | 1–500 presets; existing chamber input limits apply |
| `canvas-palettes` | named palettes containing only fixed hexadecimal colors | 1–100 palettes, 3–12 colors each |

Total content items may not exceed 10,000. Item IDs are unique across a pack after NFC normalization. All objects reject unknown properties. Published examples include one valid file for each kind. Invalid fixtures cover every kind plus oversize, traversal-shaped names, excessive depth, malformed UTF-8, duplicate keys, NFC collisions, malicious active-content fields, catastrophic-regex-shaped strings, same-version mutation, missing dependency, and digest corruption.

## 4. Persistent repository contract

### Pack registry v1

`packs/registry.json` is a bounded, atomically replaced index containing only validated metadata:

- pack ID, version, kind, name, digest, generated storage key;
- exact dependencies, requested enabled flag, install timestamp, and the original display-only filename.

Canonical pack bytes live at `packs/content/<sha256(pack_id + NUL + version)>.json`. No imported string is a path component. The registry is authoritative for installed state; content files remain independently integrity-checkable. The repository exposes import, list, exact-version enable/disable, uninstall, and recheck. It derives the effective states `installed`, `update-available`, `disabled`, `missing-dependency`, `invalid`, and `historical` rather than persisting contradictory status strings.

Historical references are discovered read-only from archive records. Uninstall removes only the selected generated content file and registry entry; it never deletes or edits archive records. A missing installed pack that is still referenced appears as a historical row with its archive reference count.

### Archive pack reference

The current archive contract gains a v1 content-pack reference with:

- `id`, exact SemVer `version`, and `digest`;
- selected `item_id`;
- bounded `content_snapshot` sufficient to label and interpret the result without the installed pack.

ArchiveRepository, not chamber UI, validates and attaches this reference. The existing unused integer/UUID-shaped pack reference remains readable as a legacy alternative so hypothetical early records are not invalidated.

## 5. Runtime architecture and implementation order

### Slice A — schema, fixtures, and pure validation (P5-01, P5-02, P5-05, P5-06)

- Add the Draft 2020-12 public schema, domain types, standalone generated validator, and TypeScript semantic helpers.
- Add five valid authored examples and kind-specific invalid fixtures.
- Reuse the existing bounded Rust JSON reader, then perform type-specific normalization and schema validation in the pack repository.
- Cover malformed JSON, NFC, SemVer, SPDX/custom-license, uniqueness, and practical limits with focused contract tests.

### Slice B — native transaction and repository (P5-03, P5-04, P5-07)

- Add Rust-side native import and safe starter-pack export dialogs.
- Implement exact pack-root confinement, generated storage names, atomic replacement, rollback, startup temp cleanup, registry corruption preservation, and integrity recheck.
- Wrap commands in a typed `PackRepository` with structured error codes and explicit unavailable behavior outside the desktop shell.
- Keep native commands narrow and verify normal install, recovery, and integrity behavior.

### Slice C — content registry and built-ins (P5-09)

- Add a read-only `ContentRegistry` that owns built-in and enabled-pack adapters, refresh notifications, dependency filtering, defensive cloning, and content-reference creation.
- Refactor existing Oracle decks, Constraint libraries, Diary prompts/words, Lottery defaults, and Canvas palettes through this same contract.
- Keep lazy loading for large Oracle data and preserve every built-in label/count/selection result with golden tests.

### Slice D — chamber integrations and archive pinning (P5-10 through P5-12)

- Oracle lists custom decks and uses the existing entropy-seeded generated illustration only; imported SVG/images are impossible by schema.
- Constraint lists enabled custom libraries; Diary draws compatible prompts/words from one selected source; Lottery can apply typed presets; Canvas can select a palette passed as pure color data to generators.
- Each completed custom-content result freezes its pack reference and selected snapshot before it can be archived. Repeat keeps the completed result stable even if enablement changes concurrently.
- Every save passes the frozen reference through ArchiveRepository. Built-in results remain pack-free but still come from the ContentRegistry contract.

### Slice E — Pack Manager and starter export (P5-08, P5-13)

- Replace the Settings preview with an accessible manager: import, refresh/recheck, status summary, version rows, dependency/integrity errors, enable/disable, uninstall confirmation, and historical-use counts.
- Derive `update available from local file` when a locally imported newer version coexists with an older installed version; no remote update check exists.
- Add “Export starter pack” to eligible Lottery list/preset workflows. The repository builds and validates metadata with a generated local ID and bounded private-use custom license; Rust writes only to the user-selected save path atomically.
- Pack text is always rendered as DOM text nodes. Pack JSON is never rendered with `innerHTML` or used as style/URL/code.

### Slice F — documentation, smoke gate, and independent audit (P5-14)

- Publish authoring, licensing, limits, examples, update rules, archive snapshot behavior, and troubleshooting documentation.
- Run the complete unit, schema, malicious-fixture, browser, native, accessibility, screenshot, offline/network-observation, and optimized portable suites.
- Only after smoke is green, trace every connection directly in code and record the independent findings/fixes.

## 6. Manager and chamber UX states

The Pack Manager must distinguish, in text and not color alone:

- no packs installed;
- importing/cancelled/success;
- installed and enabled;
- installed but disabled;
- local newer version available alongside the current version;
- exact dependency missing or disabled;
- integrity mismatch/invalid registry or content;
- same-version content conflict;
- removed version still used by one or more historical records;
- desktop storage/dialog unavailable.

Buttons remain keyboard reachable, busy actions disable conflicting mutations, destructive uninstall requires explicit confirmation, and status changes are announced. Compact layout is one column; version metadata wraps without horizontal page scrolling at 390 CSS pixels and 200% text scale.

## 7. Test and smoke matrix

### Pure/domain tests

- valid round-trip for every kind and canonical digest stability across property order/Unicode-equivalent input;
- all common/type limits at minimum, maximum, below, and above boundaries;
- strict SemVer and SPDX precedence/exception/LicenseRef cases plus custom-license cases;
- duplicate raw keys and post-NFC key/item/dependency collisions;
- malformed UTF-8, 5 MiB boundary, depth 32/33, total-node/item limits, huge numeric values, unknown fields, active-content keys, traversal/control-character input, and long regex-shaped strings;
- repository idempotent import, same-version conflict, side-by-side versions, enable/disable, dependency transitions, integrity corruption, registry corruption, interrupted commit rollback, uninstall, orphan handling, and historical references;
- ContentRegistry built-in parity, invalid/disabled filtering, immutable snapshots, and refresh lifecycle;
- archive pack-reference schema/save/reload and uninstall independence.

### Renderer and native smoke

- clean install imports all five examples, exercises every imported content kind, saves a pinned result, imports a newer version, disables/uninstalls it, and inspects the archived result unchanged;
- manager empty/loading/error/all-status states, confirmation, focus return, live announcement, keyboard-only use, and axe audit;
- compact/standard/wide plus dark/light/high-contrast and 200% scaling screenshots;
- malformed imports show useful errors and create neither a content file nor registry entry;
- import/export native dialogs cancel safely; export produces a re-importable starter pack; no partial final file remains after failure;
- network instrumentation records zero pack-operation requests;
- optimized portable executable launches, manages content, restarts with the same registry, and retains archived snapshots.

### Required boundary suite

Run every command in roadmap section 17, `schemas:check`, `content:check`, the dedicated Phase 5 renderer suite, native WebView2 suite, Rust pack tests, dependency/license census, size report, and optimized portable build. Record exact evidence under `docs/phase5/`.

## 8. Independent post-smoke self-audit map

After all smoke tests pass, review the code without relying on those results and record it in `PHASE_5_POST_SMOKE_SELF_AUDIT.md`. Trace:

1. import click -> Rust-owned dialog -> selected open handle -> pre-parse limits -> bounded parser -> NFC -> semantic validation -> digest -> generated destination -> content commit -> registry commit/rollback -> manager refresh;
2. each malicious condition to a structured bounded error and proof that no persistent state changes first;
3. registry load -> integrity/dependency/effective-state calculation -> ContentRegistry inclusion/exclusion -> chamber selector refresh;
4. every built-in source through the same content interface, checking counts, IDs, lazy loading, and no changed deterministic output;
5. each custom kind from selected item -> entropy request -> completed result with frozen pack reference/snapshot -> repeat -> ArchiveRepository -> saved JSON -> Archive detail;
6. update/disable/uninstall to prove neither an in-memory completed result nor any archived bytes can change;
7. all pack strings to DOM creation sites, SVG/CSS/URL sinks, generated illustrations, and exports, proving no interpretation path exists;
8. every manager state and mutation through busy/error/success/focus/announcement/unmount behavior;
9. starter export -> Rust-generated metadata -> complete validation -> native destination -> atomic write -> reimport;
10. capabilities, commands, dependencies, app-data scope, temp cleanup, startup recovery, offline behavior, and absence of a broad filesystem permission.

Phase 5 is complete only when P5-01 through P5-14, every verification item, the exit gate, the complete smoke suite, visual review, and this separate connection audit are green and committed.
