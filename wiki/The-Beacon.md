# The Beacon

> *Tamper-evident timestamps.*

![The Beacon — composing a sealed entry](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/14-beacon.png)

The Beacon is the most cryptographic chamber in Sortilune. Write something. Click **Seal**. The app commits your text against the latest **NIST randomness beacon pulse** — a 512-bit cryptographically signed value that NIST publishes every 60 seconds and archives forever, publicly. Anyone, anytime, can re-fetch that pulse from NIST and verify that your text's SHA-256 was computed against it.

It proves **when** you wrote something, not **what** you wrote. (The text isn't encrypted — if you need secrecy, encrypt it yourself first.)

---

## What is it for

Anything where the *timing* of a written claim matters more than its secrecy.

- **Sealed predictions.** "I think X will happen by Y." Seal it; check it later.
- **Vows and intentions.** "By the end of this quarter, I will Z."
- **Decisions you want timestamped.** "I'm choosing this path on this date."
- **Patentable ideas.** A timestamp on prior art before going public.
- **Callouts.** "Here's why this is going to fail; on the record, in advance."
- **Drafts of contracts** before exchange.
- **Anti-gaslight protection.** Your own future memory of what you thought today.

What it is **not** for:
- Confidentiality (use encryption — Sortilune is not a vault).
- Notarization of identity (the Beacon proves *something existed in this form by this moment*, not that *you* wrote it).
- Anything where you might want to deny having written it (the archive is on your machine).

---

## How the cryptography works

```
                NIST publishes pulse P at time T
                          │
        Pulse contains: outputValue (64 bytes), signatureValue (NIST's signature)
                          │
                You write text E in Sortilune at time T+δ (δ < 60s typically)
                          │
                Click Seal
                          │
        Sortilune fetches P from NIST (the most recent pulse)
                          │
        Sortilune computes entry_hash = SHA-256(E + "\n--files--\n" + file_hashes + "\n--pulse--\n" + outputValue)
                          │
        Sortilune writes archive/beacon/<...>.json containing:
            { entry_text: E, entry_hash, pulse: { pulseIndex, outputValue, signatureValue, ... }, sealed_at: T+δ }
                          │
        Anyone, later, can:
            1. Re-fetch pulse P from NIST's public archive (by pulseIndex)
            2. Verify NIST's signature on the pulse
            3. Recompute entry_hash from E and outputValue
            4. Confirm it matches
                          │
        ⇒ Mathematical proof that E existed in this exact form at time T or later.
        ⇒ NIST's signature proves the pulse couldn't have existed before T.
        ⇒ Therefore E cannot have been authored before T.
```

The cryptographic primitives used:
- **SHA-256** for the entry hash (standard, well-trusted, available in browsers as `crypto.subtle.digest`).
- **NIST's signature** on the pulse — ECDSA with NIST P-521 (their published spec).

Sortilune does the SHA-256 in the WebView (it's `crypto.subtle`, present in every modern browser). The signature verification is "by reference" — NIST signs the pulse, and re-fetching the same pulse from NIST means re-fetching the same signature, which can be verified against NIST's public certificate at any time.

---

## How to use it

### Sealing an entry

1. Open the Beacon chamber. The **Seal an entry** tab is default.
2. Write your entry in the **Entry** textarea. Markdown is fine; it's hashed verbatim. (You can also paste pre-computed file hashes inline if you want to commit-by-reference to large files — the same approach Git uses.)
3. Click **Seal**.
4. Sortilune fetches the latest NIST pulse (a ≤60-second-old value). This usually takes 1–3 seconds; NIST's endpoint is sometimes slower under load.
5. The **Verified seal** panel appears showing:
   - The pulse index (e.g. `#1786351`)
   - The pulse time
   - The first 14 hex chars of the pulse's `outputValue`
   - The first 14 hex chars of NIST's `signatureValue` (highlighted in cool blue)
   - The first 14 hex chars of your `entry_hash`
   - A collapsible **verification instructions** section with `curl` + `jq` commands you can paste into any shell
6. Click **Save sealed entry** to write the full sealed JSON to your archive.

### Verifying an entry

Switch to the **Verify an entry** tab. Paste the JSON of a sealed entry. Click **Verify**.

Sortilune will:
1. Read the `pulse.chainIndex` and `pulse.pulseIndex` from the JSON.
2. Re-fetch that exact pulse from NIST's public archive.
3. Confirm the pulse's `outputValue` matches what's in the sealed JSON.
4. Recompute `entry_hash = SHA-256(entry_text + "\n--files--\n" + file_hashes.join("\n") + "\n--pulse--\n" + outputValue)`.
5. Compare against the `entry_hash` in the JSON.

Result: ✓ Verified, or ✗ with the specific reason (pulse not found at NIST, pulse `outputValue` mismatch, hash mismatch).

### Verifying without Sortilune

Every sealed entry includes a `verify_instructions` field with shell commands. Example:

```bash
# Re-fetch the pulse from NIST and verify it matches what is sealed here:
curl -sf https://beacon.nist.gov/beacon/2.0/chain/2/pulse/1786351 \
  | jq -r '.pulse.outputValue'
# must equal: 878ad5cfa6a93859cbc91...

# Recompute the entry hash from the entry_text + file_hashes + pulse.outputValue.
# Concatenation order: entry_text + "\n--files--\n" + file_hashes.join("\n") + "\n--pulse--\n" + outputValue
# Expected SHA-256: 3a276e508cec...
```

A skeptical recipient can verify entirely with `curl` + `jq` + `openssl sha256` — no Sortilune installation required. This is the entire point.

---

## Archive format

`archive/beacon/<timestamp>__entry_<id>.json`:

```json
{
  "human_summary": "Sealed entry against NIST pulse #1786351 (I predict that the migration will succeed without rollback, that the…)",
  "type": "beacon-entry",
  "entry_text": "I predict that the migration will succeed without rollback, that the\nmemory footprint will land within 6% of the existing baseline, and that\nthe team will not need to extend Friday — though we'll come close.\n\nIf this is true, this entry was sealed before the result was known.",
  "entry_hash": "3a276e508cec...",
  "file_hashes": [],
  "pulse": {
    "chainIndex": 2,
    "pulseIndex": 1786351,
    "uri": "https://beacon.nist.gov/beacon/2.0/chain/2/pulse/1786351",
    "timeStamp": "2026-05-13T22:21:00.000Z",
    "outputValue": "878ad5cfa6a93859cbc91...",
    "signatureValue": "5C7A7F2AE598E1B2087CE3DA..."
  },
  "sealed_at": "2026-05-13T22:21:35.000Z",
  "verify_instructions": "# Re-fetch the pulse from NIST..."
}
```

The full pulse JSON is embedded — even if NIST's archive somehow disappeared in the future, you'd still have everything needed to inspect the entry. (The signature would be unverifiable without NIST's certificate, but the hash chain would remain intact.)

---

## Why no fallback?

Unlike every other chamber, the Beacon **does not** fall back to USGS or Open-Meteo or anything else if NIST is unreachable. If NIST is down, sealing fails honestly with an error toast.

This is deliberate. The whole proposition of the Beacon is "anchored to a NIST-signed pulse." A fallback to a different source would be a different (and weaker) cryptographic statement — and the user couldn't tell the difference at a glance. Better to fail than to silently downgrade.

For the same reason, the Beacon doesn't use the entropy engine's cache. Every seal fetches a fresh pulse — usually the most recent one, ≤60 seconds old. This minimizes the seal's `δ` (the gap between when the pulse was published and when you sealed against it).

---

## Tips

- **Be specific.** Vague predictions are unprovably right. Specific predictions are interesting whether they hit or miss.
- **Date your prediction in the text too.** The pulse provides the cryptographic timestamp, but a self-dated entry reads better.
- **Seal predictions; don't try to seal secrets.** If you need confidentiality, encrypt your text with `age` or `gpg` first, *then* paste the ciphertext into Sortilune and seal that.
- **The verifier doesn't need Sortilune.** Sealed entries are designed for portability. You can share the `.json` with anyone and they can verify it with shell commands.
- **NIST occasionally has slow responses** under load. If sealing times out, try again in a few seconds.

---

## Related

- [The Entropy Engine](The-Entropy-Engine) — the same NIST adapter, used here for sealing instead of fallback-chain entropy
- [The Diary](The-Diary) — also writes against NIST pulses, but for prompts not sealing
- [The Decider](The-Decider#high-stakes-mode) — high-stakes mode is essentially a Beacon-anchored decision
