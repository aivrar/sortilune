# Authoring local Sortilune packs

Sortilune packs are small JSON files that add personal content without installing code. They work offline and may contain Oracle cards, constraints, Diary prompts and words, Lottery presets, or Canvas color palettes.

Start by copying the matching file in [`examples/`](examples/), edit the values, and keep the filename ending in `.sortilune-pack.json`. In the desktop app, open **Settings → Packs → Import pack**.

## Common fields

Every pack begins with the same metadata:

```json
{
  "schema": "sortilune.pack",
  "schema_version": 1,
  "pack_id": "local.my-first-pack",
  "version": "1.0.0",
  "kind": "constraints",
  "name": "My first pack",
  "description": "Optional description shown in Sortilune.",
  "author": { "name": "Your name" },
  "attribution": "Words and arrangement by Your name.",
  "license": { "type": "custom", "name": "Private use", "text": "For my personal use." },
  "content": {
    "items": [
      { "id": "notice-round-things", "text": "Notice every round thing for ten minutes." }
    ]
  }
}
```

- `pack_id` is a permanent lowercase identifier. Use letters, numbers, dots, underscores, or hyphens; begin with a letter. Do not change it when updating the same pack.
- `version` follows Semantic Versioning, such as `1.0.0` or `1.1.0`. Once an ID and version have been imported, changing that version's content is intentionally rejected. Increment the version instead.
- `kind` is one of `oracle-deck`, `constraints`, `diary-prompts`, `lottery-presets`, or `canvas-palettes`.
- Item IDs follow the same lowercase style and must be unique across the complete pack.
- Unknown fields are reported as mistakes rather than silently ignored.

## Content shapes

### Oracle deck

```json
"content": {
  "cards": [
    {
      "id": "lantern",
      "name": "Lantern",
      "meaning": "A small light is enough for the next step.",
      "symbol": "✦",
      "category": "light",
      "keywords": ["clarity", "step"]
    }
  ]
}
```

An Oracle deck needs 1–500 cards. Sortilune generates its own abstract illustration from the draw; packs do not contain image or HTML files.

### Constraints

```json
"content": {
  "items": [
    { "id": "two-colors", "text": "Use only two colors today.", "category": "creative" }
  ]
}
```

A constraint pack needs 1–2,000 items.

### Diary prompts and words

```json
"content": {
  "prompts": [{ "id": "small-change", "text": "What small change mattered today?" }],
  "words": [{ "id": "lantern", "text": "lantern" }]
}
```

Include both arrays, even if one is empty. At least one prompt or word is required. The limits are 2,000 prompts and 5,000 words.

### Lottery presets

Lottery packs can contain several tools in one `presets` array:

```json
"content": {
  "presets": [
    { "id": "tea", "name": "Choose tea", "tool": "wheel", "items": ["Green", "Black", "Herbal"] },
    { "id": "d20", "name": "One d20", "tool": "dice", "count": 1, "sides": 20 },
    { "id": "coin", "name": "Walk direction", "tool": "coin", "heads": "Left", "tails": "Right" },
    { "id": "temperature", "name": "Temperature", "tool": "number", "minimum": 10, "maximum": 30, "integer": true }
  ]
}
```

`wheel`, `name-picker`, and `shuffle` use an `items` array. Wheel and name-picker presets need at least two items. Number presets require `minimum`, `maximum`, and `integer`; dice require `count` and `sides`; coin presets require `heads` and `tails` labels.

### Canvas palettes

```json
"content": {
  "palettes": [
    { "id": "night-garden", "name": "Night garden", "colors": ["#111827", "#4F766F", "#D7B377"] }
  ]
}
```

A pack may contain 1–100 palettes. Each palette has 3–12 six- or eight-digit hexadecimal colors.

## Licensing and attribution

Use an SPDX expression when the content has a standard license:

```json
"license": { "type": "spdx", "expression": "CC-BY-4.0" }
```

For private or specially licensed material, include the complete human-readable terms:

```json
"license": {
  "type": "custom",
  "name": "Private use",
  "text": "For my personal use. Do not redistribute."
}
```

Attribution is still required in either case. Only package content that you created or are allowed to use.

## Updates, disabling, and archive history

- Import a higher version to keep revisions side by side. Sortilune does not contact a marketplace or check the internet for updates.
- Disabling hides that version from the chambers but leaves its file installed.
- Uninstalling removes only the installed pack copy. It does not edit archived results.
- A result made with pack content stores the pack ID, version, content digest, selected item ID, and selected-content snapshot. That archived result therefore remains readable after the pack is changed, disabled, or uninstalled.
- Dependencies, when needed, use exact installed versions: `"dependencies": [{ "pack_id": "local.shared", "version": "1.0.0" }]`.

Eligible Lottery list tools can also use **Export starter pack** in the app. Starter exports use a generated local ID and a private-use license that you should edit before sharing.

## Practical limits and troubleshooting

Pack files are limited to 5 MiB and 32 JSON nesting levels. The whole pack may contain at most 10,000 identified items. Text is normalized to Unicode NFC during import so visually equivalent text behaves consistently.

If import fails, Sortilune reports the first useful field error and stores nothing. Common fixes are:

- remove a trailing comma or duplicated JSON key;
- correct the field named in the error;
- use a new version number after changing already-installed content;
- make IDs lowercase and unique;
- use a valid SPDX expression or the custom-license form;
- ensure number minimums do not exceed maximums and palette colors begin with `#`.

The complete machine-readable contract is [`../../src/schemas/v1/pack.schema.json`](../../src/schemas/v1/pack.schema.json). The examples are intentionally small enough to understand and edit in any text editor.
