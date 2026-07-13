# Phase 11 implementation map — printable journal export

- Status: complete (2026-07-13)
- Scope: P11-S1 through P11-S4

## Journal model and adapters

`src/domain/journal.ts` defines the normalized journal document, section, fact, manifest, options, and archive/project adapters. Today, Diary, Practice, Symphony, generic Archive records, and Projects are converted into one renderer-neutral structure. Ordering and private-writing inclusion are normalized in the document layer so preview, download, and print cannot diverge.

## Workspace and entry points

`src/features/journal/index.ts` provides the Memory → Journal Export workspace. It accepts the Archive selection handoff, direct Today record routes, and direct Project routes. Users can choose records, cover, paper or midnight theme, order, source-note detail, and whether to include known private writing. Private Diary bodies, Practice reflections, and Project notes remain excluded by default.

Archive's Prepare export action now opens Journal Export with the selected records. Today and Projects expose Print journal actions that open the same workspace with the relevant record or project preselected. The route is registered, persisted safely, represented in adaptive navigation, and styled by `src/styles/journal.css`.

## Durable output

`src/journal/html.ts` renders the same JournalDocument used by the preview into one self-contained UTF-8 HTML file. It embeds semantic markup, accessible landmarks, print CSS, and a versioned manifest; it contains no script or remote asset dependency. User-controlled content is escaped before insertion.

Print / Save as PDF invokes the preview frame's print path so Windows users can choose Microsoft Print to PDF. This deliberately avoids a second renderer, bundled fonts, temporary-file lifecycle, and PDF conformance claims that would not improve this personal portable app.
