# Phase 11 independent post-smoke source audit

- Audited: 2026-07-13
- Result: pass; no unresolved finding

## Direct connection trace

1. Archive stores a bounded selection handoff in session storage and navigates to `journal`; Journal validates, consumes, and removes that handoff before selecting matching normalized records.
2. Today sends a `record_id` and Projects sends a `project_id` through the bounded route reference. Journal resolves those references from the existing Archive and project repositories.
3. Every option and selected record enters `createJournalDocument`. The resulting single document feeds the iframe preview, downloaded HTML, and iframe print command.
4. The document adapters omit Diary bodies, Practice reflections, and Project notes until the explicit private-writing option is enabled. Generic records also exclude known raw/signature/certificate internals from presentation.
5. The HTML renderer escapes headings, paragraphs, facts, dates, IDs, provenance, and manifest JSON. The generated file embeds its CSS, has no script, makes no network request, and includes semantic main/article/heading/detail structure.
6. The preview frame permits only same-origin document access and modal printing; the exported file itself requires no sandbox permission or JavaScript.
7. Route registration, adaptive navigation, persisted-route allowlisting, stylesheet loading, Archive handoff, and Today/Project entry points all terminate at the same lazy Journal module.

## Findings closed during the audit

- Select controls originally rebuilt before their selected options were applied, so the displayed option could disagree with the preview. Options now bind `selected` explicitly; the rerun and screenshot show Midnight and Summary correctly.
- Option changes replayed the page entrance animation. Reveal state now applies only on initial mount.
- Clearing the document title could replace the workspace with a fatal error view. The UI now rejects an empty title locally, restores the current document, and leaves model validation intact.

No disconnected entry point, alternate output path, unescaped render path, hidden control, or phase-scope dependency remains.
