# The Decider

> *A choice cast by entropy.*

![The Decider in high-stakes mode](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/07-decider.png)

The Decider is a decision-maker. You pose a question, list 2–N options, optionally weight them, optionally lock in "high stakes" mode (which pins the NIST Beacon as the source), and click **Decide**. The result includes a full **Decision Certificate** you can export as a PNG.

---

## When to use it

When you'd rather not pick yourself. Restaurants, project priorities, A-or-B turning points, who-presents-first, whether-to-take-the-job. Sortilune is not a substitute for thinking — it's a coin you can hold in your hand when you've already thought.

The honest version: the Decider is most useful for decisions where *the act of choosing* matters more than the specific outcome.

---

## The flow

1. **Type your question** in the textarea. Free form.
2. **Add your options** — at least 2, up to 20 or so. Drag the `+ option` button to add more.
3. **Toggle "weighted"** if you want some options to be more likely than others. Each option gets a positive integer weight (default 1). Weights normalize automatically.
4. **Choose your stakes**:
   - *Casual* — uses the preferred-source chain (NIST first, with graceful fallback).
   - *High stakes* — pins NIST Beacon, no fallback. If NIST is unreachable, the draw fails honestly.
5. **Choose your source** explicitly if you want to. The dropdown lets you force ANU Quantum, USGS, Open-Meteo, random.org, or system. High-stakes mode disables this picker (it's NIST or nothing).
6. **Click Decide.**

The result panel slides in on the right (or below, on narrow screens).

---

## The Decision Certificate

Every decision produces a certificate panel showing:

- The **question** as you wrote it
- The **full option list** with the chosen one marked
- The chosen option, in large amber type
- The **provenance**: source, fetched time, raw bytes, NIST signature (if applicable), pulse index, verify URL
- A **deterministic ID** — `SHA-256(question || options || chosen || drawn_at || raw).slice(0, 12)`

You get three buttons:

- **Save to archive** — writes a JSON file with everything above
- **Export as image** — renders a 1600×1000 PNG certificate suitable for sharing or printing (subtle starfield, gold border, monospace provenance footer)
- **Clear** — discards the result and lets you start over

---

## Re-rolling

You can absolutely re-roll. The Decider lets you click **Decide again** as many times as you want.

**Critical honesty rule**: when you re-roll, the previous draw stays in your archive too. If you save the new decision, the previous one is also saved (with `rerolled_to` pointing at the new one's ID, and the new one carrying `rerolled_from` pointing back). You can't pretend a draw never happened. This is intentional — randomness is sacred to this app; cherry-picking would undermine the entire premise.

---

## High-stakes mode

When you flip **Stakes → High stakes**:

- The source pin is forced to `nist-beacon` and the dropdown is disabled.
- The result includes the NIST pulse's `pulseIndex` and `signatureValue` in the provenance, so the decision is anchored to a cryptographically signed public moment.
- The exported PNG certificate prominently shows the pulse index and timestamp.

What this gets you: a decision artifact that anyone, anywhere, can verify *was made at or after a specific public moment*. The pulse signature proves NIST published it. The decision ID hashes your inputs against that pulse. If anyone later claims you decided differently, the certificate is mathematical evidence.

For most decisions this is overkill. For high-stakes, witness-y decisions — irrevocable commitments, public claims, contract resolutions — it's exactly the right shape.

---

## Weighted options

When **weighted** is enabled, each option has an integer weight field. The Decider then:

1. Builds an expanded array of option indices, with each option appearing `weight` times.
2. Draws a random integer in `[0, expandedArray.length - 1]`.
3. Maps back to an option index.

So weights `[3, 1, 1]` mean the first option is three times more likely than each of the others. Weights `[10, 1, 1, 1, 1]` mean the first is ~71%, each other is ~7%.

The certificate shows the weights you used so the result is auditable. The expanded-array technique avoids floating-point comparisons entirely; everything is integer arithmetic.

---

## Archive format

`archive/decider/<timestamp>__decision_<id>.json`:

```json
{
  "human_summary": "Decision: \"Should the team ship the migration today, or wait one more sprint?\" → Wait one sprint — close the loose ends. (nist-beacon)",
  "type": "decider-decision",
  "id": "3a276e508cec",
  "question": "Should the team ship the migration today, or wait one more sprint?",
  "options": [
    { "text": "Ship today — momentum carries.", "weight": 1 },
    { "text": "Wait one sprint — close the loose ends.", "weight": 1 }
  ],
  "chosen": "Wait one sprint — close the loose ends.",
  "stakes": "high",
  "source": "nist-beacon",
  "drawn_at": "2026-05-13T22:24:12.170Z",
  "provenance": { /* ... */ },
  "rerolled_from": null,
  "rerolled_to": null
}
```

---

## Tips

- **Phrase the question well.** "Should I X or Y" is better than "X?" because the certificate reads cleanly.
- **For real decisions**, use *Casual* mode — the result is less ceremonial but the practical outcome is identical and you don't risk a NIST outage blocking you.
- **Save reroll history.** It's tempting to discard "bad" rolls; resist.
- **The PNG export** uses your current theme's colors but writes them as absolute hex (so the image looks correct anywhere it's viewed).

---

## Related

- [The Beacon](The-Beacon) — full cryptographic timestamping (the Decider's high-stakes mode is essentially a Beacon-anchored choice)
- [The Lottery](The-Lottery) — for low-stakes, "I just need a coin" moments
- [The Entropy Engine](The-Entropy-Engine) — source priority, fallback, the meaning of "preferred"
