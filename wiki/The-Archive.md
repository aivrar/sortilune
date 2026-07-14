# The Archive

> *Everything you save remains readable local material.*

Archive is a workspace over files under `%APPDATA%\com.sortilune.desktop\archive\`. It does not move the source records into a database and does not upload them.

## What it reads

Sortilune stores versioned JSON records for results, Today, Practices, Symphony scores, and receipts; Diary bodies are Markdown; Canvas artwork may have companion SVG/PNG assets. Legacy records remain readable through normalizers and are not rewritten merely because Archive opens them.

Malformed, truncated, unknown-future, paired, orphaned, and duplicate-ID files are handled as explicit records or warnings. A damaged file is not silently deleted or “repaired.”

## Views and search

Archive provides:

- Timeline, Calendar, Gallery, and Collections views over the same normalized record set;
- chamber, source, date, tag, favorite, and relation filtering;
- summary and metadata search, with Diary-body search disabled by default;
- record details with payload, provenance, assets, annotations, and related Project/Today records;
- favorites, tags, notes, named collections, and “on this day” controls;
- multi-select handoff to Journal Export;
- incremental refresh when supported local files change.

Annotations are stored separately from source records. Updating a favorite, tag, note, or collection never rewrites the original result file.

## Cache and recovery

Archive may keep a bounded derived cache for faster startup. The cache excludes raw provenance and private Diary body text, can be destroyed and rebuilt from source files, and is never the only copy of a record. Settings exposes a cache clear/rebuild action.

## Backup

Back up `%APPDATA%\com.sortilune.desktop\` when you want the complete local state. The `archive\` subtree is sufficient for historical result files, while the full directory also includes Projects, Practices, content packs, annotations, and preferences.

Cloud-folder sync, Git, or another backup tool can copy these files, but Sortilune itself does not provide cloud sync or merge concurrent edits. Close the app before restoring a full backup.

## Export and privacy

Journal Export produces self-contained HTML from selected records. Known private Diary bodies, Practice reflections, and Project notes are excluded until the user explicitly enables private writing. Source-note detail is a separate deliberate option.

Local files are not app-encrypted. Use Windows disk encryption for protection at rest and consider the contents before copying an HTML journal or raw Archive record elsewhere.
