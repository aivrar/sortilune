# The Canvas

> *Generative artwork from real entropy.*

![The Canvas — constellation generator](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/10-canvas-constellation.png)

The Canvas chamber generates scientific-illustration-style artwork seeded by physical entropy. Six generators. 4K PNG export. Optional **set as desktop wallpaper**.

---

## The six generators

| Generator | What it draws |
|-----------|---------------|
| **Constellation** | A pseudo-star-field with suggestive line-clusters between bright stars — a plate from an imagined sky atlas |
| **Spectrum** | A horizontal spectrogram with emission and absorption lines, like the spectrum of a star |
| **Particle traces** | Curved bubble-chamber tracks of fictional particles, with vertex events |
| **Lissajous** | A family of phase-locked parametric curves — `(sin(au + φ), sin(bu))` with various `a, b, φ` |
| **Voronoi cells** | A cosmic-web tessellation derived from N seed points |
| **Wave interference** | Concentric wavefronts emanating from N point sources, with bright fringes where they meet |

Each generator takes a `Uint8Array` of entropy bytes (typically 64) and produces an SVG. The output is **deterministic given the bytes** — the same entropy produces the same artwork every time.

---

## The aesthetic

Restraint is the entire design rule. Every generator follows:

- **Monochrome plus one accent color.** The accent itself is derived from the entropy (the first byte selects from a curated palette of eight earthy / scientific hues).
- **Thin strokes** (0.5–1.5 px in SVG units), often at less-than-full opacity.
- **Scientific labels** in JetBrains Mono — generator name, "SORTILUNE" wordmark.
- **A bordered frame** around every plot, 20 px inset — the convention of a Royal Society journal plate.
- **No neon. No cartoons. No gradients.** No filters except subtle stroke-opacity.

Think Voyager Golden Record, mid-century stellar atlases, Pioneer plaque. Not "AI art."

---

## How to use it

1. Pick a generator (or **Any** to let entropy pick).
2. Pick an entropy source. **Quantum (if available)** is the default — quantum vacuum fluctuations from ANU. If ANU is down, it falls through the preferred chain.
3. Click **Generate** for the first artwork.
4. After a result exists, changing the visualization, source, or palette automatically generates a new artwork. There is no separate Apply Changes step.
5. Below the artwork:
   - **Title** — auto-generated from generator + date + source short-hash. Example: *"Constellation — May 13, 2026, seeded by NIST pulse 878ad5c"*
   - **Full provenance**
   - Action buttons:
     - **Save** — writes the SVG *and* a JSON metadata file to the archive
     - **Export** — renders the SVG to a 3840×2400 PNG and triggers a download
     - **Set as wallpaper** — calls a native Rust command that writes the PNG to app data and applies it as the Windows desktop wallpaper
     - **Repeat** — draws new entropy using the same visualization, source, and palette
     - **Clear** — removes the current result and returns to the initial Generate state

---

## How "Set as wallpaper" works

A Tauri command in [`src-tauri/src/wallpaper.rs`](https://github.com/aivrar/sortilune/blob/main/src-tauri/src/wallpaper.rs):

1. The frontend renders the SVG to a 4K PNG on an offscreen canvas.
2. The PNG bytes are sent to Rust via `invoke('set_wallpaper', { bytes })`.
3. Rust validates the PNG and writes it to `<app-data>/wallpaper/sortilune-current.png`, replacing the prior generated wallpaper instead of accumulating files.
4. Rust calls `wallpaper::set_from_path()` from the `wallpaper` crate.
5. The OS wallpaper changes.

The supported release path applies wallpaper on Windows. Other operating-system implementations are not part of this release’s certification.

---

## Archive format

Saved artworks live at `archive/canvas/<timestamp>__work_<id>.svg` and `.json` (paired). The SVG is the full artwork as you saw it; the JSON has metadata plus a `svg_path` reference back to its sibling SVG file:

```json
{
  "human_summary": "Constellation — May 13, 2026, seeded by NIST pulse 878ad5c",
  "type": "canvas-work",
  "generator": "constellation",
  "typeId": "constellation",
  "type_label": "Constellation",
  "drawn_at": "2026-05-13T22:35:00.000Z",
  "id": "a3f72c8e5b",
  "title": "Constellation — May 13, 2026, seeded by NIST pulse 878ad5c",
  "provenance": { /* ... */ },
  "svg_path": "archive/canvas/2026-05-13T22-35-00-000Z__work_a3f72c8e5b.svg"
}
```

The SVG can be opened in any browser or vector editor. The JSON is metadata.

---

## Tips

- **Use Quantum as the source for the most "mystical" feel** — ANU's quantum vacuum entropy is the most exotic of the six. (Fall-through is graceful.)
- **For desktop wallpaper**, the **Voronoi cells** and **Wave interference** generators read best at 4K — they're large-scale patterns. **Constellation** is best for actually-pretty backgrounds. **Spectrum** is too horizontal for most monitors but stunning when it works.
- **The seeded determinism means** you can recreate any saved artwork exactly: open the JSON, read the `raw_hex` in the provenance, replay through the generator. Useful for reproducible art.
- **Repeat uses the same generator, source, and palette with new entropy.** Use it to explore the parameter space of one generator.
- **Particle traces** is the most "alive" generator — every output looks like a different event from a different bubble chamber. Best for variety.

---

## Related

- [The Symphony](The-Symphony) — also generative, also from live data, but in time instead of space
- [The Entropy Engine](The-Entropy-Engine) — source priority, quantum source quirks
- [Building from Source](Building-from-Source) — adding a seventh generator is ~80 lines of JS in `src/chambers/canvas/generators/`
