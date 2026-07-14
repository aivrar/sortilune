# Data and export formats

Status: release reference for the current Windows portable build

Sortilune uses versioned, bounded local formats. Published schemas live under `src/schemas`; generated standalone validators under `src/schemas/generated` are checked against those sources during the release gate.

## Archive records

Current JSON Archive envelopes identify their schema/version, stable record ID, chamber, record type, creation time, human summary, payload, provenance, assets, and relations. Diary bodies remain Markdown-compatible local files. Canvas may write paired artwork assets.

Archive normalizers also read supported legacy JSON and Diary Markdown. Unknown fields are preserved for inspection where possible. Malformed or truncated material is reported and left untouched. Archive annotations, collections, and derived cache are stored separately so browsing does not rewrite source records.

## Today

`DailyRecord` v1 stores local date/zone identity, edition, verified public-pulse input, algorithm version, deterministic outputs, and replay evidence. The same identity cannot silently acquire different outputs; alternate editions are explicit.

## Projects and Practices

Projects store versioned project state with a pinned built-in template snapshot, ordered steps, optional notes, lifecycle timestamps, and immutable Archive references for completed attempts. Deleting a Project does not cascade into Archive.

Practices store versioned plans, schedules, state, and stable assignment inputs. Completion and skip outcomes are normal Archive records; reflection text is treated as private writing by Journal Export.

## Content packs

`.sortilune-pack.json` files contain declarative content, metadata, SPDX license expression, version, dependencies, and digestable normalized material. Supported content kinds are Oracle decks, Diary prompts, Constraint items, Canvas palettes, and Lottery presets. They cannot contain executable modules or add entropy/network adapters.

Exact pack identity and selected content snapshots can be pinned into completed records so later disable/update/uninstall actions do not mutate history. See `docs/packs/AUTHORING.md` and the committed examples.

## Portable receipts

Result receipts use Sortilune canonical JSON v1 and a SHA-256 digest for internal consistency. They are portable evidence of the stored result and source metadata, not signatures, identities, trusted timestamps, or fairness proofs.

## Symphony

New `SymphonyScore` v1 records bounded ordered synthesis events and duration required for deterministic local replay. WAV and MIDI exports derive from that score. Legacy prose-only sessions are explicitly approximate and cannot reconstruct unrecorded audio.

## Journal

`JournalDocument` v1 adapts selected Archive records and optional Project state. Options cover title, cover, theme, order, source-note detail, and private-writing inclusion.

The durable export is one UTF-8 HTML file with embedded CSS, semantic structure, print rules, and a hidden versioned manifest containing renderer/options and selected IDs. It has no script or remote assets. Windows Print to PDF renders the same preview but Sortilune does not claim PDF/A or cross-viewer pagination identity.

## Compatibility rule

Existing versioned records are not silently reinterpreted. A schema or deterministic algorithm change requires a new version or an explicit compatible migration/normalizer with fixtures. Rebuildable caches are not compatibility authorities; source records and versioned stores are.
