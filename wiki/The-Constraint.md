# The Constraint

> *A discipline drawn at random.*

![The Constraint chamber with drawn result](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/09-constraint.png)

The Constraint is Sortilune's nod to **Brian Eno and Peter Schmidt's 1975 *Oblique Strategies*** — a deck of cards Eno and Schmidt printed to break creative deadlocks. Sortilune draws one of ~250 short instructions from physical randomness and offers it as a discipline for the next while.

---

## Why exist

The point is to perturb the day with something you wouldn't have chosen yourself.

- Useful as a creative kick.
- Useful as a tiny self-experiment.
- Useful as a way to make a familiar day strange.
- Sometimes the constraint is obviously wrong for you today; you decline it and that's data too.

---

## The five categories

You can enable or disable each independently in the chamber. The "Any enabled" pill at the top draws from whichever categories are still enabled.

| Category | What it covers | Sample |
|----------|----------------|--------|
| **Creative** | For making things | *"Work in only two colors today."* |
| **Behavioral** | Small actions different from usual | *"Take a different route to a familiar place."* |
| **Perceptual** | What to notice, count, or track | *"Today, count how many things are blue."* |
| **Linguistic** | Speech and writing | *"Don't use the word 'I' in any message you send."* |
| **Whimsical** | Slower, quieter, stranger | *"Sit in a chair you don't usually sit in."* |

There are 50–51 items in each category. They are all in plain JSON files at [`src/chambers/constraint/libraries/`](https://github.com/aivrar/sortilune/tree/main/src/chambers/constraint/libraries) — MIT-licensed, easy to add to.

---

## How to use it

1. Pick a category — or leave "Any enabled" selected.
2. Toggle off any categories you don't want drawn from. (Useful to disable Linguistic on social days, or Behavioral on hermit days.)
3. Click **Draw a constraint**.
4. The chamber draws an integer in the range `[0, lib.length - 1]` from the entropy engine. If you picked "Any enabled", it first draws a category from the enabled set, then draws within that category.
5. The constraint appears in a panel with full provenance.
6. Three actions:
   - **Accept and archive** — saves the constraint to your archive with today's date.
   - **Pass (draw another)** — draws a new one. Both the rejected one and the next one get saved to the archive (with a note that the first was passed). This keeps the record honest — you can't pretend you didn't draw a constraint you didn't like.
   - **Just close** — neither saves nor draws. The constraint is forgotten.

---

## Pass vs. just close

This is a real distinction worth understanding.

- **Pass** is an honest rejection: you saw the constraint, you said no, you want another. Sortilune saves both (with `passed: true` on the rejected one). The historical record reflects that you considered and declined.
- **Just close** is "I changed my mind about drawing at all." Nothing is saved. Use this if you opened the chamber by accident.

The Pass behavior is a deliberate honesty constraint — the same one that governs Diary's sticky prompts and Decider's re-roll receipts. *Randomness in this app is sacred; cherry-picking is the only sin.*

---

## Archive format

`archive/constraint/<timestamp>__constraint_<id>.json`:

```json
{
  "human_summary": "Constraint accepted (whimsical): \"Eat fruit at an unusual hour.\"",
  "type": "constraint",
  "category": "whimsical",
  "text": "Eat fruit at an unusual hour.",
  "drawn_at": "2026-05-13T22:30:00.000Z",
  "id": "a3f72c8e5b",
  "provenance": {
    "source_id": "nist-beacon",
    "source_name": "NIST Randomness Beacon",
    /* ... */
  }
}
```

Passed constraints have the same shape with `passed: true`.

---

## Tone notes

The constraint libraries are hand-curated for tone. They aim for:

- **Sober but dry.** Cosmic-scientific seriousness with a hint of humor.
- **Not preachy.** No "you should be more present!" energy.
- **Not twee.** No "today, smile at the sky!" cards.
- **Second-person imperative or invitation.** Verbs like *notice, refuse, substitute, slow, hold.*

If you find yourself wanting to write more, the libraries are easy to extend. See the [README's Credits section](https://github.com/aivrar/sortilune#credits) for licensing — they're MIT, fork-and-edit-friendly.

---

## Tips

- **Don't draw before you understand the day.** It's most useful drawn around noon or at the start of an evening, when you have enough sense of the day to apply the constraint.
- **Disable Linguistic if you're in lots of meetings.** "Don't say 'I'" is a worthy constraint but it can become a distraction in conversation.
- **Some constraints are 2–3 hour disciplines, not all-day.** Treat them like that. Accept the constraint, do it for an hour, archive it.
- **Mix and match libraries.** Some days are Creative + Whimsical only; some are Perceptual + Linguistic.

---

## Related

- [The Oracle](The-Oracle) — also a single-card draw, but bigger / more contemplative
- [The Entropy Engine](The-Entropy-Engine) — source-picking and fallback behavior
- *Oblique Strategies* by Brian Eno & Peter Schmidt — the original; still in print and worth owning
