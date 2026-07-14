# The Diary

> *Write against the day's pulse.*

![The Diary with a daily prompt and entry](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/08-diary.png)

The Diary is a journal where each day's entry is anchored to a **NIST randomness beacon pulse** that hands you five things to write against:

- a **question** (one of 206 reflective prompts)
- a **word** (one of 658 evocative single words)
- a **number** between 1 and 100
- a **color** (an RGB hue derived from beacon bytes)
- a **cardinal direction** (N, NE, E, SE, S, SW, W, NW)

You write in Markdown below. Once a prompt exists, the app debounces writes to both local state and the plain `.md` archive file. **Save to archive** remains available for an immediate explicit write.

---

## Why anchor to a pulse?

A few reasons.

**Specificity.** A blank page is paralyzing; five specific things to engage with is generative.

**Honest distance.** The prompt isn't chosen by you, and it isn't chosen by an algorithm designed to engage you. It comes from a physical event at a specific public moment. The Diary is a way to *interrupt yourself.*

**Public-pulse context.** Each generated prompt records the public NIST pulse used as its randomness source. The locally saved date is not a trusted timestamp and does not prove when the entry was written.

---

## The five prompt components

| Component | Library | Drawn from |
|-----------|---------|------------|
| Question | `prompts.json` — 206 questions | Bytes 0–1 of the pulse |
| Word | `words.json` — 658 words | Bytes 2–3 |
| Number | 1–100 | Byte 4 mod 100 + 1 |
| Direction | 8 compass points | Byte 5 mod 8 |
| Color | RGB hex | Bytes 6, 7, 8 as R, G, B |

All five come from a single pulse — they're correlated to the same moment.

### Sample questions

The prompt library is hand-curated, varied across philosophical / mundane / future-looking / past-anchored / oblique moods. Examples from the bundled set:

- "What did today insist on, that you almost overlooked?"
- "If today had a frequency, what would it be?"
- "Whose voice were you imitating without realizing?"
- "Which of today's silences had the most density?"
- "Describe one thing you saw the way a sailor would describe it."

### Sample words

The word library is concrete-leaning (60% concrete nouns, 20% abstract, 15% adjectives, 5% verbs). Some bundled examples: *threshold, fern, static, lacuna, alcove, halyard, slate, vellum, glacier, marrow, antler, pendulum, scaffold, peat, sundial, lattice, lull, frieze, eddy, copse, plinth, scrim*.

---

## How to use it

1. Open the Diary chamber. By default it shows today's date.
2. If you haven't drawn today's prompt yet, you'll see **"Draw today's prompt"** in the center. Click it.
3. The five components appear in a panel: question on the left in large type, then a 2×2 grid of word / number / direction / color on the right.
4. Below, the **Entry** textarea is your writing surface. Markdown is supported. The app autosaves locally and to the archive every 1.5 seconds, and flushes before navigation.
5. Click **Save to archive** to write today's `.md` file.

You can switch to a past date via the date picker in the top-right. Past dates show their existing prompt + entry if any. You can also add a *new* late entry for a past date — but it's stamped `added_on: <today>` in the frontmatter so the historical record stays honest.

---

## The sticky-prompt rule

> Today's prompt is sticky for the calendar day at your local time.

Once you've drawn today's prompt, you cannot redraw it. Reopening the chamber the next hour or the next morning shows the same prompt. This is intentional — the temptation to "redraw until I get a prompt I like" would undo the whole point. The randomness is real; the prompt is what it is.

Past dates each have their own prompt (drawn whenever you first opened them).

---

## Archive format

Diary entries are **plain Markdown** with the prompt in **YAML frontmatter**. They live at `archive/diary/<YYYY-MM-DD>.md`. Example:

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
  source_name: "NIST Randomness Beacon"
  description: "NIST pulse #1786350 generated Wed, 13 May 2026 22:00:00 GMT; cryptographically signed by NIST."
  fetched_at: 2026-05-13T22:00:01.456Z
  raw: "62bcd83a4f2a8e10"
  signature: "5C7A7F2AE598...E1B2087CE3DA"
  pulse_index: 1786350
  pulse_uri: "https://beacon.nist.gov/beacon/2.0/chain/2/pulse/1786350"
---

The light through the kitchen window today was that early-November color —
soft amber, no shadow with crisp edges. I noticed the wood floorboards have
a grain that runs perpendicular to the way I always assumed.

Three things I almost overlooked:
- the dust on the highest shelf, suspended in that one beam of light
- a tiny crack along the doorway lintel
- how quiet the dishwasher actually is in its last cycle
```

This is by design **readable in any text editor.** You could open the archive folder in VS Code, in Obsidian, in Notepad. Sortilune is not a vendor lock-in journal — the files belong to you forever.

---

## Tips

- **Use the prompts loosely.** They're starting points, not exam questions. You can ignore three of the five and still get value from the other two.
- **The color** is the most fun. Try writing in a voice that matches it.
- **The direction** is the most oblique. It rarely produces anything literal; it's good for breaking out of "today I did X and then Y" structures.
- **Don't write to be archived.** Write to be written; archive when you mean to.
- **You can use the Diary purely as a Markdown editor** — open a date, write, save. The prompt is there if you want it.

---

## Related

- [The Beacon](The-Beacon) — same NIST pulse mechanism, used here for prompt-anchoring, used there for cryptographic sealing
- [The Oracle](The-Oracle) — also a daily-ish ritual; the difference is the Oracle is single-draw, the Diary is single-write
- [The Archive](The-Archive) — the full file format reference, including YAML frontmatter specifics
