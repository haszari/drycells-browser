# Plan — Macro controls UI (add & manage performance macros)

Branch: `feat/macro-controls`

Status: implemented (commits cb12842, 41950ba, 30cd27a, and docs).

## Goal

An edit-screen UI, below the effects UI, to add and manage macro knobs (the
current "perform params"). Each macro maps one knob onto one or more effect
params via a per-macro mapping table. Rename the concept "perform params" →
"macro controls" (macros) in code and docs.

## What exists today

- Data model already holds macros: `Drycell.perform: PerformParam[]`, where
  `PerformParam { id, name, default, map[] }` and each `map` entry is
  `{ target, segment, range, curve }` (`curve: lin|exp|log`). `canonicalize`
  passes `perform` through untouched (no validation/migration).
- Engine: `mapKnob(v, segment, range, curve)` in `src/ui/src/audio/engine.ts`
  maps 0–1 knob → param value; `applyPerform` in `deckController.ts` walks
  `perform[].map` and writes each target live. `Deck.tsx` renders perform knobs
  (label = `name`, flashes raw 0–1 while dragging).
- Edit screen: `DrycellPage` renders `RegionEditor` then `FxEditor` in edit
  mode; there is no macro editor (macros are hand-edited in YAML — TODO).
- `FxEditor` hardcodes per-param knob ranges (min/max/step/scale/log) inline;
  there is no shared param-spec table.

## Research (best practice)

- Ableton Live Macro Controls / Mapping Browser (reference UI the request
  mirrors): a mapping lists the control element, the mapped parameter path +
  name, and editable **Min** / **Max** value ranges. Macros are added/removed
  and each can map several parameters. No per-mapping curve (mapping is linear).
- The requested columns (curve, start pos, end pos, target param, value min,
  value max) map 1:1 onto the existing `map` entry shape
  (`curve` / `segment[0]` / `segment[1]` / `target` / `range[0]` / `range[1]`).
  So the model already fits; the work is mostly UI + naming + the curve model.

## Recommended design (implementation-ready, pending steer)

### 1. Data model — rename + curve

New canonical shape (YAML key order and type renames):

```yaml
macros:                      # was: perform
  - slug: tone               # was: id (name dropped; slug is the label)
    default: 0.5             # 0–1, load position
    mappings:                # was: map
      - curve: 0             # was: lin|exp|log → now -10..+10 (number)
        segment: [0.0, 1.0]  # start pos / end pos (active part of the knob)
        range: [0.5, 4.0]    # value min / value max
        target: category:drums.reverb.decay
```

- Type renames: `PerformParam` → `Macro`, `PerformMapEntry` → `MacroMapping`,
  `Drycell.perform` → `Drycell.macros`.
- `id` → `slug`, drop `name` (slug is the label — matches "macro settings just
  slug for now"), `map` → `mappings`.
- Keep `segment` and `range` keys (already documented, compact, unambiguous).
- Lenient import in `canonicalize` (currently `perform` passes through — this
  is the first time macros get canonicalized):
  - accept `macros` **or** legacy `perform` on import;
  - per macro: `slug` ← `slug` else `id` else slugified `name`;
  - `default` ← number 0–1 else 0.5;
  - `mappings` ← `mappings` else `map`;
  - per mapping: `curve` number else migrate string (`lin`→0, `exp`→-3,
    `log`→+3); `segment`/`range` validated to `[number, number]`.
- Export writes `macros` only.

### 2. Curve — continuous -10..+10 (replaces lin/exp/log)

Formula (power curve), `c ∈ [-10, +10]`:

```
exponent = 10 ** (-c / 10)
mapped   = t ** exponent          # t = normalised knob position in [0,1]
```

- `c = 0`  → exponent 1 → linear.
- `c = -10` → exponent 10 → slow start, fast end (matches "concave" as you
  described it).
- `c = +10` → exponent 0.1 → fast start, slow end (matches "convex").

Note: your "concave"/"convex" labels are the reverse of the mathematical
convention, but the slow/fast descriptions are unambiguous and the formula
follows those. Migration `lin→0, exp→-3, log→+3` preserves the old curves
closely (exp was `t²` ≈ exponent 2 ≈ c=-3.0; log was `√t` ≈ exponent 0.5 ≈
c=+3.0). `mapKnob` signature changes to take a number.

### 3. Shared FX param spec (new)

Extract a single param-spec table (used by both `FxEditor` knobs and the macro
target selector + default mapping ranges):

```
filter:  cutoff {min 20, max 20000, log, unit Hz}, q {min 0.1, max 20},
         mode {enum — excluded from macro targets}
delay:   mix {0..1, %}, timeBeats {0..16 beats}, feedback {0..1, %}
reverb:  mix {0..1, %}, decay {0.1..10, s}, size {0..1, %}
```

- Macro targets are numeric params only (exclude `filter.mode`, an enum).
- "Last effect param" default = last effect unit's last enabled kind's last
  numeric param, in canonical order (filter → delay → reverb).
- Default `range` for a new mapping = the target param's full spec range.

### 4. New `MacroEditor` component

Rendered in `DrycellPage` edit mode, below `FxEditor`:

- Row of macro knobs (reuse `Knob`, `mode="value"`, `format` = `Math.round(v*100)+'%'`)
  + `+ macro` button on the right (disabled when no numeric effect params
  exist to map).
- Each macro: knob + gear icon (corner) toggling that macro's panel (mapping
  table + a slug text field — "just slug for now").
- Mapping table per macro (gear-open), `RegionEditor`-style shared grid
  template: header `curve | start pos | end pos | target | min | max | (delete)`;
  one row per mapping; `+ mapping` at the bottom.
  - target column = `SelectField` of `category:<name>.<kind>.<param>` options
    (label `name · kind · param`), the effect-target selector analogue.
  - curve/start/end/min/max = compact `NumberInput`s (xs, `hideControls`) like
    RegionEditor numeric cells; curve clamped -10..+10.
- Add macro → appends a macro (auto `slug` `macro1`, `macro2`, … unique) with
  one default mapping targeting the last effect param (full spec range,
  segment `[0,1]`, curve 0).
- Delete mapping → confirm modal; deleting the last mapping deletes the macro
  (the confirm covers both). Uses the existing flat modal pattern.

### 5. Deck (view + edit) — macro knob display

- `Deck.tsx` perform row switches to `%` value display (`mode="value"`,
  `format` = %). Slugs become the knob `aria-label`/`title` (no visible name,
  per "always show value as %").
- `deckController.ts` `applyPerform` walks `d.macros` / `Macro.mappings` with
  the new curve; `loadDeck` initialises `deck.knob` from `d.macros`.

### 6. Docs & schema

Update `docs/data-format.md`, `docs/schema-example.yaml`, `DESIGN.md`,
`docs/architecture.md`, `docs/decisions.md` (new ADR D44) and `TODO.md`
(remove the two "perform params edit ui" items; keep the open "normalised vs
true range" bug for triage). Mirror types in both `src/api/src/types.ts` and
`src/ui/src/data/types.ts`.

## Implementation order (one commit each)

1. Types (api + ui) + `canonicalize` macros lenient import/export + migration.
2. Engine: `mapKnob` numeric curve; add a headless `tsx` check for the curve.
3. Shared FX param spec; refactor `FxEditor` to use it (no visual change).
4. `MacroEditor` component + SCSS + wire into `DrycellPage` (edit only).
5. `Deck.tsx` % value display + `deckController` rename to `macros`.
6. Docs + schema example + ADR + TODO.
7. Typecheck (`npx tsc --noEmit` api + ui) and `npm run build` ui.

## Resolutions (user, 2026-…)

1. **Schema rename** — yes. `perform`→`macros`, `id`→`slug`, drop `name`,
   `map`→`mappings`. Slug follows the drycell convention (note: region `id` vs
   drycell `slug` inconsistency to standardise later — TODO). Lenient import,
   canonical export.
2. **Curve** — replace with `-10..+10`. Keep `lin`/`exp`/`log` as **import
   aliases** only (hand-edited yml still accepted; export always writes the
   number). `lin`→0, `exp`→-3, `log`→+3.
3. **Editor knob** — dragging sets the macro's `default` (persisted on Save)
   and drives the deck live (audition).
4. **Knob label** — 100% consistent with every other knob: slug shown under the
   knob as the label, value flashes while moving, formatted as `%`. No
   anonymous knobs.

Minor (proceed): `+ macro` disabled when no numeric effect params exist;
default mapping range = target param's full range; curve cell a compact
`NumberInput`; auto slug `macro1…`; slug editable in the gear panel, non-empty
and unique.
