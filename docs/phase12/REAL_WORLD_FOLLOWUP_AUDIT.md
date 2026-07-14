# Real-world follow-up audit

Audited: 2026-07-13 after testing the portable application with normal user data and live services.

## Why this audit was reopened

User testing exposed paths that the original fixture-heavy release gate did not cover: a native Today certificate-cache write, repeated on-device entropy draws, visible settings persistence feedback, Canvas after a failed regeneration, and the character of a live Symphony session.

## Confirmed defects and corrections

| Finding | Root cause | Correction |
|---|---|---|
| Today failed with `archive path component is too long` | A 128-character SHA-512 certificate ID had `.json` appended, exceeding the native 128-character filename-component limit | Use a bounded `sha512-` plus 256-bit prefix filename, verify the complete ID inside the envelope, and treat optional cache-write failure as non-fatal |
| Canvas failed after ordinary repeated use | The local `crypto.getRandomValues` adapter inherited a ten-fresh-fetches-per-minute network-provider limit | On-device randomness now draws directly, without network caching or throttling; public-service limits remain |
| Source setting looked unsaved and its scope was unclear | Persistence was silent, and copy implied one global source policy | Add automatic-save status, verify the value through a real WebView reload, rename it “On-device randomness,” and explain which features use the preference |
| Canvas controls appeared clipped after an error | A previous result kept the compact `has-result` layout while the error replaced that result | Error state now restores the normal configuration-first layout; a browser assertion checks control bounds |
| Symphony sounded like only a beating pad | The guaranteed opening consisted only of a detuned ambient pad; musical events depended on live feeds or a Today handoff | Every new session records and plays a deterministic D Dorian opening phrase before live data events |
| Symphony wind label used the wrong unit | Open-Meteo defaults to km/h while the score labeled the number m/s | Request `wind_speed_unit=ms` explicitly |
| Decider and Diary concealed their randomness source | Their provenance disclosure was nested inside a second closed details panel | Keep full provenance expandable, but place its source badge directly on the result; label every Symphony timeline event with its contributing feed or local source |
| Three Canvas modes looked empty or indistinct at application scale | Their marks were sub-pixel after SVG scaling and Spectrum lacked a readable continuum profile | Strengthen star figures, spectrum peaks/profile, and interference wavefronts while preserving deterministic replay; Canvas controls now regenerate an existing result immediately |

## Newly exercised production paths

- All six entropy adapters were called against their current live services; all responded during the audit.
- The embedded Windows app reached NIST through the production Tauri HTTP capability.
- Today composed from live NIST data, verified it, wrote/read the bounded native certificate cache, saved its DailyRecord, and reopened it.
- The preferred source persisted across a full native WebView reload.
- Forty concurrent 64-byte on-device draws completed with distinct outputs.
- Canvas failure layout was checked for configuration order and zero clipped visualization controls.
- Symphony saved an exact score containing the guaranteed session opening phrase.
- Result-source visibility was checked across Today, Oracle, Constraint, Decider, Lottery, Diary, Canvas, Beacon, and Symphony.
- Constellation, Spectrum, and Wave interference were rendered in the full Canvas layout and checked at the shipped viewport scale.

## Audit conclusion

These were meaningful omissions in the original gate, not security issues. Regression coverage now targets the production-only seams that failed: external identifier to native filename, local-versus-network source policy, browser event to persisted settings, success-to-error layout transition, live service capability, and guaranteed audio content.
