# The Oracle

> *Daily draw from the universe.*

![The Oracle showing a Cosmic deck draw](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/01-oracle-cosmic.png)

The Oracle is available from the Consult section of the navigation rail. Pick a deck, click **Draw**, and the selected entropy source chooses a card. Every draw renders a deterministic entropy-seeded SVG illustration from the same result material.

---

## The four decks

| Deck | Cards | Tradition |
|------|-------|-----------|
| **Tarot** | 78 | Major + Minor Arcana, Rider-Waite-Smith-tradition meanings |
| **I-Ching** | 64 | All hexagrams in the King Wen sequence, Wilhelm/Baynes-tradition meanings |
| **Runes** | 24 | Elder Futhark, Germanic Iron Age tradition |
| **Cosmic** | 36 | Original deck designed for Sortilune; concepts from astronomy and philosophy |

All deck content is shipped as plain JSON files in [`src/chambers/oracle/decks/`](https://github.com/aivrar/sortilune/tree/main/src/chambers/oracle/decks). Each is MIT-licensed and remix-friendly.

The **Cosmic** deck is original, with 36 cards across six categories of six (interior / motion / boundary / light / matter / scale). Sample card titles: *Stillness, Threshold, Penumbra, Catenary, Inflection, Asymptote, Halo, Albedo, Quiescence, Aperture*.

---

## Spreads

| Spread | Positions |
|--------|-----------|
| **One card** (default) | A single draw |
| **Three cards** | Past · Present · Future |
| **Custom** | You name N positions yourself (comma-separated) |

In multi-card spreads, the chamber rejection-samples against already-drawn indices — you'll never see the same card twice in one spread. (Within a single calendar day, drawing again from the same deck *can* repeat; that's the universe's prerogative.)

---

## How to use it

1. Pick a deck (gold-highlighted pill is selected).
2. Pick a spread.
3. Click the big amber **DRAW** button.
4. The face-down cards shimmer briefly while Sortilune queries the entropy source.
5. The cards reveal: illustration on the left, name + keywords + meaning in the center, full provenance on the right.
6. Optional: write something in the **Reflect on this draw** textarea.
7. Click **Save to archive** to write a JSON file to your archive folder.

---

## How the illustration works

Each card's visual is generated *at draw time* from the same bytes that selected the card. The algorithm:

1. Take the entropy bytes (the `provenance.raw` you see in the result panel).
2. Seed a deterministic RNG from them.
3. Pick a *motif* — one of: constellation, rings, particle traces, dot-grid, Lissajous trace. The choice is itself entropy-driven.
4. Use the deck and the card's category to pick a *palette* (warm amber for major arcana, cool starlight for swords, gold for cosmic-light category, etc.).
5. Render an SVG.

Because the algorithm is deterministic given the bytes, the same draw produces the same visual every time you open its archive entry. This is intentional: provenance includes the *image*, not just the card name.

---

## Archive format

Saved Oracle draws live at `archive/oracle/<timestamp>__draw_<id>.json`. Example:

```json
{
  "human_summary": "Oracle (cosmic) draw: Draw=Filament",
  "type": "oracle-draw",
  "deckId": "cosmic",
  "spread": "single",
  "positions": ["Draw"],
  "cards": [
    {
      "position": "Draw",
      "card": {
        "id": 22,
        "name": "Filament",
        "category": "matter",
        "keywords": ["thread", "connecting strand", "thin continuity"],
        "description": "The slender thread that holds something larger together..."
      },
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
          "output_value": "878ad5cfa6a93859...",
          "expanded": false
        }
      },
      "illustration": "<svg ...>...</svg>",
      "raw_hex": "878ad5cfa6a93859..."
    }
  ],
  "drawn_at": "2026-05-13T22:23:31.790Z",
  "id": "a3f72c8e5b91",
  "reflection": "Anything you wrote in the textarea."
}
```

The full SVG markup is in the `illustration` field — open the archive in a text editor and you can paste the SVG into a browser to re-view the card art.

---

## Tips

- **One card is the right default** for most use. Three-card spreads are weighty; reserve them.
- **Use Custom spreads** when you have a specific shape of question — "what to start, what to continue, what to let go" — that doesn't map to past/present/future.
- **The Cosmic deck** is the most "Sortilune-native" — it was designed to fit the cosmic-scientific tone of the whole app. Tarot is the most familiar.
- **The illustration changes per draw.** Save draws you find beautiful; the SVG is in the archive JSON.
- **Reflect on the draw** before saving. The reflection is committed to the archive forever, the same as the card.

---

## Related

- [The Diary](The-Diary) — also anchors writing to a daily pulse; a softer, longer-form cousin
- [The Entropy Engine](The-Entropy-Engine) — the source-selection and conversion logic
- [The Archive](The-Archive) — file format reference
