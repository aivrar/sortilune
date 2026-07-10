# The Archive

> *Everything you save lives forever in plain readable files.*

Sortilune's archive is **not a database**. It's a folder of plain JSON and Markdown files, organized by chamber and timestamped. You can open it in any text editor, sync it with Dropbox/iCloud, grep through it, version-control it. Sortilune writes to it; it does not own it.

---

## Where it lives

| OS | Path |
|----|------|
| Windows | `%APPDATA%\com.sortilune.desktop\archive\` |
| macOS | `~/Library/Application Support/com.sortilune.desktop/archive/` |
| Linux | `~/.local/share/com.sortilune.desktop/archive/` |

In Sortilune, **Settings → Archive** shows the path for your platform and provides an **Open archive folder** button.

---

## Layout

```
archive/
├── oracle/
│   └── 2026-05-13T22-23-31-790Z__draw_a3f72c8e5b91.json
├── decider/
│   └── 2026-05-13T22-24-12-170Z__decision_3a276e508cec.json
├── diary/
│   ├── 2026-05-12.md
│   ├── 2026-05-13.md
│   └── 2026-05-14.md
├── constraint/
│   └── 2026-05-13T22-30-00-000Z__constraint_a3f72c8e5b.json
├── canvas/
│   ├── 2026-05-13T22-35-00-000Z__work_a3f72c8e5b.svg
│   └── 2026-05-13T22-35-00-000Z__work_a3f72c8e5b.json
├── symphony/
│   └── 2026-05-13T22-24-37-123Z__session_478123.json
├── beacon/
│   └── 2026-05-13T22-21-35-000Z__entry_3a276e508c.json
└── lottery/
    ├── 2026-05-13T22-40-00-000Z__coin_a3f72c8e.json
    ├── 2026-05-13T22-41-12-456Z__dice_b5e123f9.json
    └── 2026-05-13T22-42-30-000Z__wheel_c7d92aaa.json
```

One subfolder per chamber. Filenames start with an ISO-8601 timestamp (with `:` replaced by `-` for filename safety) followed by `__<type>_<id>`.

---

## File format conventions

### JSON files

All JSON archive files share these top-level fields:

| Field | Type | Description |
|-------|------|-------------|
| `human_summary` | string | A one-line plain-English description, suitable for showing in a file browser or `grep` results |
| `type` | string | Chamber-namespaced type, e.g. `"oracle-draw"`, `"decider-decision"`, `"lottery-coin"` |
| `id` | string | Short hash ID (8–12 hex chars) derived from the entry's content |
| `drawn_at` or `sealed_at` or `started_at` | ISO-8601 timestamp | When the entry was created |
| `provenance` | object | The full entropy provenance (where applicable) |

The `human_summary` field is the most important convention. **You should be able to understand what a file is from `human_summary` alone, in any text editor, without Sortilune installed.**

### Markdown files (Diary only)

Diary entries are stored as Markdown with YAML frontmatter:

```markdown
---
date: 2026-05-13
drawn_at: 2026-05-13T22:00:01.456Z
question: "Which star would you put in charge of next Tuesday?"
word: "stream"
number: 20
color: "#62bcd8"
direction: SW
provenance:
  source_id: nist-beacon
  /* ... */
---

The light through the kitchen window today was that early-November color —
...
```

The frontmatter is parseable by any YAML library; the body is plain Markdown. Compatible with Obsidian, VS Code's Markdown extensions, Jekyll/Hugo, etc.

### SVG files (Canvas only)

Canvas artworks are stored as standalone `.svg` files alongside a companion `.json` metadata file with the same prefix. The SVG can be opened in any browser or vector editor; the JSON has the provenance and metadata.

---

## The `provenance` object

Most archived items include a `provenance` block. Its shape is consistent across all chambers and sources:

```json
"provenance": {
  "source_id": "nist-beacon",
  "source_name": "NIST Randomness Beacon",
  "flavor": "beacon",
  "description": "NIST pulse #1786351 generated Wed, 13 May 2026 22:21:00 GMT; cryptographically signed by NIST.",
  "fetched_at": "2026-05-13T22:23:31.790Z",
  "raw": "878ad5cfa6a93859",
  "signature": "5C7A7F2AE598...E1B2087CE3DA",
  "extra": {
    "pulse_index": 1786351,
    "pulse_uri": "https://beacon.nist.gov/beacon/2.0/chain/2/pulse/1786351",
    "pulse_time": "2026-05-13T22:21:00.000Z",
    "output_value": "878ad5cfa6a93859cbc91...",
    "expanded": false
  }
}
```

See [The Entropy Engine — Provenance — what's in extra](The-Entropy-Engine#provenance--whats-in-extra) for the full per-source `extra` schema.

---

## The Archive Browser

Inside Sortilune, the **Archive** button (icon top-right of the topbar) opens a unified timeline view across all 8 chambers:

- A chronological list of all archived items
- Chamber and entropy-source filters
- Search across summaries, item types, and filenames
- Optional from/to date filtering
- Click any item to see its detail in the right panel (parsed payload, full provenance, raw JSON viewer for power users)
- A **Reload** button to re-scan the folder after external edits

Unreadable JSON or Markdown files are left untouched and reported in the UI instead of being silently hidden.

The browser reads the same files Sortilune writes — so external edits (e.g. tweaking a diary entry in VS Code) are picked up on reload.

---

## Backup and sync

The archive is just a folder. Treat it like one.

- **Dropbox / iCloud / OneDrive**: copy or symlink the archive folder into your sync provider. Sortilune will continue to write to the original path; sync will pick up changes.
- **Git**: `git init` the archive folder, commit periodically. Diary entries are particularly Git-friendly (Markdown). Be aware: each Oracle draw includes an embedded SVG illustration in the JSON, which makes JSON diffs noisy.
- **Encrypted at rest**: use OS-level encryption (BitLocker, FileVault, LUKS) for the disk; Sortilune does not encrypt entries itself. For per-file encryption (the Beacon chamber's most paranoid use case), encrypt with `age` or `gpg` before pasting into Sortilune.

---

## Privacy

- **Sortilune writes to your local disk only.** It does not send your archive anywhere.
- **Outbound network traffic** is limited to the five entropy sources (NIST, USGS, Open-Meteo, random.org, ANU). No analytics, no telemetry, no error reporting, no auto-update check.
- **No daemons / background processes.** The app runs while you have its window open and not at any other time.

See the [FAQ — Privacy section](FAQ#privacy) for more.

---

## v1 scope limits

- **No cloud sync.** Sync the folder yourself.
- **No app-level encryption.** Use OS-level disk encryption.
- **No multi-user / accounts.** The archive belongs to whoever owns the user account that ran Sortilune.
- **No auto-update.** Replace the .exe to update.

These are deliberate v1 simplifications, not oversights. See [`NOTES.md`](https://github.com/aivrar/sortilune/blob/main/NOTES.md) for the full v1 scope-cut list.

---

## Related

- [The Entropy Engine — provenance fields](The-Entropy-Engine#provenance--whats-in-extra)
- Per-chamber archive formats: [Oracle](The-Oracle#archive-format) · [Decider](The-Decider#archive-format) · [Diary](The-Diary#archive-format) · [Constraint](The-Constraint#archive-format) · [Canvas](The-Canvas#archive-format) · [Symphony](The-Symphony#archive-format) · [Beacon](The-Beacon#archive-format) · [Lottery](The-Lottery#archive-format)
- [FAQ — Privacy](FAQ#privacy)
