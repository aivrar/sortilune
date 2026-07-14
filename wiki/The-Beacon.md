# The Beacon

> *A reproducible checksum bound to a public NIST pulse.*

![The Beacon — composing an entry](https://raw.githubusercontent.com/aivrar/sortilune/main/screenshots/14-beacon.png)

The Beacon combines your text with the latest NIST Randomness Beacon output and computes a SHA-256 checksum. The resulting JSON is portable: later, Sortilune can re-fetch the referenced pulse and recompute the same checksum.

## Security boundary

The Beacon is **not a trusted timestamp**. It does not prove when the text was written, who wrote it, or that an adversary has not rebuilt the JSON after editing it.

Why: NIST pulse values are public. Anyone can choose a historical pulse, combine it with new text, recompute the hash, and assign any local `sealed_at` value. The entry hash is not published or signed by an external timestamp authority.

A matching checksum therefore establishes only that:

- the supplied text, file-hash list, and pulse output are internally consistent;
- the referenced pulse output still matches NIST's public archive;
- the expected hash has not changed, if you kept that expected value separately in a trusted location.

For legal proof-of-existence or third-party timestamping, use an RFC 3161 timestamp authority or another public append-only commitment service.

## Checksum recipe

```text
entry_hash = SHA-256(
  entry_text
  + "\n--files--\n"
  + file_hashes.join("\n")
  + "\n--pulse--\n"
  + pulse.outputValue
)
```

The entry text is not encrypted. Encrypt sensitive material before placing it in Sortilune.

## Creating an entry

1. Write text in the Entry field.
2. Click **Create checksum**.
3. Sortilune fetches the current NIST pulse without fallback.
4. Review the pulse reference and checksum.
5. Click **Save checksum entry** to write the JSON into `archive/beacon/`.

If NIST is unavailable, creation fails rather than switching to another source.

## Checking an entry

Paste a saved checksum JSON into **Verify an entry** and click **Verify**. Sortilune validates the input structure, re-fetches the referenced pulse, compares its output value, and recomputes `entry_hash`.

The success message is deliberately **Checksum matches**, not “timestamp verified.”

## Archive format

```json
{
  "human_summary": "Checksum entry bound to NIST pulse #1853570 (...) ",
  "type": "beacon-entry",
  "entry_text": "Example text",
  "entry_hash": "<64-character SHA-256 hex>",
  "file_hashes": [],
  "pulse": {
    "chainIndex": 2,
    "pulseIndex": 1853570,
    "uri": "https://beacon.nist.gov/beacon/2.0/chain/2/pulse/1853570",
    "timeStamp": "2026-07-10T15:21:00.000Z",
    "outputValue": "<128-character hex>",
    "signatureValue": "<NIST pulse signature>"
  },
  "sealed_at": "<local application clock time>",
  "verify_instructions": "<re-fetch and checksum reference>"
}
```

`sealed_at` is convenience metadata from the local clock. It is not cryptographic evidence.

## Related

- [The Entropy Engine](The-Entropy-Engine)
- [The Diary](The-Diary)
- [The Decider](The-Decider)
