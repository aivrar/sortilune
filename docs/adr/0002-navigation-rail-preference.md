# ADR 0002: Backward-compatible navigation rail preference

- Status: accepted
- Date: 2026-07-12
- Owners: Sortilune maintainers
- Roadmap task: P2-03

## Context

Phase 2 replaces the fixed top tabs with an adaptive left navigation rail. A user can explicitly choose automatic, expanded, or compact presentation, and that choice must survive restart. Settings v2 already exists in user profiles, so adding the preference must not invalidate previously valid files or require destructive rewriting.

## Decision drivers

- Preserve every valid Phase 1 settings file.
- Keep one authoritative persisted preference rather than viewport-derived state.
- Allow Windows/WebView2 to adapt automatically at the 1008 px navigation breakpoint.
- Keep the preference strictly bounded and schema validated.

## Considered options

### Require `navigation` in Settings v2

This gives a uniform serialized shape, but would invalidate existing v2 settings and require a version migration for a presentation-only preference.

### Add an optional bounded `navigation` object

Existing settings remain valid. New writes include `{ "navigation": { "rail_mode": "auto|expanded|compact" } }`; reads default a missing object to `auto`.

## Decision

Use the optional bounded object. Runtime normalization accepts only `auto`, `expanded`, or `compact`. Legacy v1 migration writes `auto`. Every new v2 persistence writes the explicit object. Viewport changes affect only effective presentation when the stored value is `auto`.

## Consequences

Existing v2 profiles remain byte-compatible on read, while subsequent state writes add the optional field. A future incompatible navigation setting will require a new schema version rather than widening this enum silently.

## Verification

- The valid pre-navigation inline fixture in `tests/state.test.js` still loads and defaults to `auto`.
- The explicit compact fixture restores `compact`.
- The schema valid fixture includes `auto`.
- Renderer E2E toggles to compact, refreshes, and verifies persistence.

## Reversal plan

The UI can ignore the optional object and return to automatic layout without changing or deleting stored user data.
