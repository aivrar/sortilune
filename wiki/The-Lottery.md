# The Lottery

> *A tiny ritual for everyday picks.*

![The Lottery — coin flip](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/04-lottery-coin.png)

The Lottery is Sortilune's everyday-use chamber. Six pickers. Three ceremony levels. Full provenance on every roll. Recent rolls visible in a session-scoped panel.

---

## The six pickers

| Picker | Use |
|--------|-----|
| **Coin** | Heads / tails — one bit drawn from the universe |
| **Dice** | N dice of M sides each (default 2d6); supports d4/d6/d8/d10/d12/d20/d100 |
| **Wheel** | Enter a list of options; the wheel spins and lands on one |
| **Names** | Pick N winners from a pasted list of names (raffle-style) |
| **Number** | Random integer(s) in a `[min, max]` range, optionally multiple |
| **Shuffle** | Reorder a pasted list of items |

Each picker has its own sub-tab at the top of the chamber. Switching pickers keeps the rest of the chamber state intact — including the ceremony level and the **Recent in this session** panel on the right.

---

## The three ceremony levels

Pickers use the same entropy engine but with different *timing* and *output*:

| Level | Animation | Use it for |
|-------|-----------|------------|
| **Quick** | 100 ms — basically instant | "I just need a coin, hurry up" |
| **Ritual** | 2–3 s — full animation, full provenance reveal | "I want to feel this" |
| **Receipt** | Same animation as Ritual *plus* generates a shareable PNG certificate suitable for proving the roll to someone else | Raffles, group decisions, anything where the *receipt* matters |

The ceremony chooser is a segmented pill in the top-right of the chamber. The current selection applies to whichever picker is active.

---

## Per-picker notes

### Coin

Two outcomes: **HEADS** (a stylized sun) or **TAILS** (a crescent moon — the same glyph as the app's brand mark). The coin tumbles for ~1.4 s during a Ritual draw; the result is shown as large amber small-caps text below.

The entropy draw is a single integer in `[0, 1]` — one bit of physical randomness. (The same bit could be derived from any source byte; Sortilune does the proper rejection-sampling so neither outcome is biased.)

### Dice

Configurable: 1–20 dice, sides ∈ {4, 6, 8, 10, 12, 20, 100}. The default is 2d6. For d6, the dice render as proper pip layouts (not numbers); for other dice, they render as numbers inside rounded squares.

Result panel shows the individual values *and* the sum.

Each die is an independent integer draw in `[1, sides]` — multi-die rolls are not just one big-number-divided.

### Wheel

You enter a list of options (one per line). The wheel renders as an SVG with segments labelled with the option text. On spin:
1. Sortilune draws the winning index from entropy.
2. The wheel rotates over ~1.6 s with a decelerating ease, landing on the chosen segment.
3. The result is highlighted in amber.

The wheel handles up to ~20 options gracefully; beyond that the labels get cramped.

### Names

Paste a list of names. Pick N winners. The chamber uses a Fisher-Yates permutation under the hood — so you can pick 3 winners from 100 names without collision.

The result panel lists the winners in their draw order (1st, 2nd, 3rd).

Particularly useful for: meetup raffles, "who presents first", paired-rotation scheduling, picking restaurant from a group's suggestions.

### Number

Enter `min`, `max`, and `how many`. The chamber draws that many integers from `[min, max]` (with replacement — duplicates can occur for `how many` > 1).

For unique numbers (without replacement), use the **Shuffle** picker on a range instead.

### Shuffle

Paste a list. The chamber returns a permutation. Useful for: shuffling a playlist, randomizing a presentation order, picking the next book from a stack.

---

## Recent panel

The right side of the chamber shows up to 8 recent rolls from the current session — picker type, summary, time. **These are session-scoped only.** Close the app and they're gone. If you want a roll preserved, click **Save to archive** when you make it.

Saved rolls are tagged in the recent panel with a `saved` badge.

---

## Archive format

`archive/lottery/<timestamp>__<type>_<id>.json`, where `<type>` is `coin` | `dice` | `wheel` | `name-picker` | `number` | `shuffle`. Example for a coin flip:

```json
{
  "human_summary": "Coin flip: heads",
  "type": "lottery-coin",
  "id": "a3f72c8e",
  "side": "heads",
  "drawn_at": "2026-05-13T22:40:00.000Z",
  "provenance": { /* ... */ }
}
```

Dice:
```json
{
  "human_summary": "2d6: 4, 5 (sum 9)",
  "type": "lottery-dice",
  "count": 2,
  "sides": 6,
  "values": [4, 5],
  "sum": 9,
  /* ... */
}
```

Wheel:
```json
{
  "human_summary": "Wheel landed on: Yes (of 4)",
  "type": "lottery-wheel",
  "items": ["Yes", "No", "Ask again later", "Go for a walk first"],
  "winner": "Yes",
  "winnerIdx": 0,
  /* ... */
}
```

Etc.

---

## Tips

- **Default to Ritual ceremony**, not Quick. Quick is for impatience; Ritual is for using the app the way it was designed.
- **The PNG export on Receipt-level** is useful for sharing a wheel-of-options result on Slack ("the wheel chose X") with full provenance visible.
- **The Names picker is genuinely the best raffle tool in the world** — full source provenance plus a copy-able JSON record. Use it for actual prize draws.
- **Coin flips are the cheapest entropy operation** in Sortilune — one byte. Reach for the coin whenever you would have used `Math.random()`.
- **The recent panel disappears on close**, which is sometimes a relief — most of these decisions don't deserve a permanent record. Save the ones that do.

---

## Related

- [The Decider](The-Decider) — for *weighted* choices and decisions that warrant the full Decision Certificate
- [The Entropy Engine](The-Entropy-Engine) — what "preferred chain" means, how Quick / Ritual / Receipt differ only in timing
- [The Archive](The-Archive) — file format reference for every saved roll
