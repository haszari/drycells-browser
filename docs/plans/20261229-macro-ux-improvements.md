# Macro editor UX improvements (2026-12-29)

Status: implemented.

Scope: six macro UX improvements:
1. Enable/disable mapping rows (like regions).
2. Mapped effect-param knob presentation (redirected touch + mapped range arc + live effective dot/value).
3. Add mapping target defaults (last touched param).
4. Mapping target change value preservation.
5. Effect unit category change rewrites mapped target references.
6. Colored visual box connecting mapping table to macro knob (category-color blend).

## Code map

- `src/ui/src/data/macroMappings.ts`: target parsing/rewrite, effective/inverse mapping math, default target chain, taken targets, retarget rule, sparse param writes.
- `src/ui/src/components/MappedParamKnob.tsx`: separate mapped effect-param knob sharing `knobMath.ts`, `knobInteraction.ts` and `.Knob*` CSS with `Knob`.
- `src/ui/src/components/MacroEditor.tsx`: enabled checkbox rows, target taken states, min/max range knobs (70%), disable-freezing, colored knob tab + panel.
- `src/ui/src/components/FxEditor.tsx`: mapped knob rendering/redirect, last-touched reporting, category rewrite with combined draft patch.
- `src/ui/src/audio/deckController.ts` + `deckState.ts`: skip disabled in `applyMacros`, disabled in signature, observable `macroKnobs`.
- `src/api/src/lib/drycellStore.ts`: sparse mapping `disabled`, canonical key order, duplicate target drop.
- `src/ui/src/data/categories.ts`: `blendCategoryColors` (unique categories, HSL hue-space blend).

## 1. Enable/disable mapping rows

- Data: `MacroMapping.disabled?: boolean` (absent = enabled, sparse persistence as elsewhere). Add mirrored API/UI types; canonical key order: `target, segment, range, curve, disabled`; `canonicalizeMapping` preserves boolean `disabled` (true only; omit false). Update data-format/schema docs.
- `MacroEditor` mapping row: add enable checkbox as first cell (same interaction as RegionEditor's `enabled` checkbox: checked = `!disabled`; `aria-label="enabled"`); disabled row styling pale-grey (like disabled region row) and remains editable so it can be re-enabled. Delete still confirms; deleting last mapping still deletes the macro.
- Engine: `applyMacros` skips mappings with `disabled === true`. `macrosSig` includes disabled so toggling re-applies static effects then enabled mappings (`setDeckMacros` structural path).
- Disabling stamps the current applied macro-effective value into the target's static effect param first (combined draft update), then skips the mapping, so audio does not jump; the param becomes static/editable from that value. Re-enabling overrides it with the macro value again.
- Ownership: only enabled mappings count as mapped in FxEditor; disabled mappings leave the static knob editable. Disabled mappings still reserve their target until deleted.
- Mapping rows: first cell is an enabled checkbox (`aria-label="enabled"`, checked = `!disabled`); disabled rows pale-grey but editable; deleting still confirms and deleting the last mapping deletes the macro.

## 2. Mapped effect-param knob presentation + redirection

Mapped params are **still tweakable**, but look "mapped disabled" and are redirected to the controlling macro: any knob touch moves the macro position instead of editing the static param value. Static stored value remains in draft/yml; disabling all mappings returns normal static editing and the static value.

Visual design (separate `MappedParamKnob` component):
- `MappedParamKnob` shares dial geometry (`knobMath.ts`), interaction logic (`knobInteraction.ts`) and `.Knob*` CSS with `Knob`; regular `Knob` carries no mapped state/arc logic. It renders a pale-grey body with ink dot and caption.
- One dim range arc at the dot path between normalized mapped-range endpoints (using the param spec's min/max/log taper), stroke width dot diameter minus ~2px (4.8px at base size), softened muted grey, muted color (no opacity per flat theme), same 270° sweep/START_ANGLE; inverted range spans the same interval.
- Same label/value caption behaviour as regular Knob (label at rest, value flashes while adjusting; label in aria/title); dot is at the live effective value clamped to param spec (always the reflected macro value, no local pointer override, so it stays inside the arc); motion follows macro knob drags live. Disabling the mapping returns the regular static knob/dot/value.
- Interaction/redirection:
  - mapped knob pointer drag, wheel, arrow/Home/End, typed value: convert desired param value back to a macro position through the inverse mapping (invert segment → range → curve exponent; clamp 0–1); dispatch `moveDeckMacroKnob` live and commit the macro `default` on gesture end (same persistence path as the MacroEditor knob). Static param is not patched.
  - FxEditor wraps mapped params in `MappedParamKnob`; inverse math (`invertMapping`) matches `mapKnob` (segment → range → curve exponent, clamped 0–1) and param-range clamping; static param is untouched.
- Single mapping per param across all macros: target dropdown shows taken targets in expected order, muted/disabled; Add never picks a taken target. Effective computation uses the one enabled mapping for the target; clamp to param spec range (engine already clamps).
- Live macro position observability:
  - Add macro knob positions to observable engine state (e.g. top-level `macroKnobs: Record<deckId, Record<slug, number>>` on `EngineState`), updated on `loadDeck`, `resetDeck`, `setDeckMacros`, `moveKnob`. `moveKnob` currently skips store updates (D31 fast path); publish a lightweight update only for macro positions (no deck snapshot rebuild) so only subscribed mapped-knob views re-render, not Deck/other UI.
  - FxEditor selects macro positions for its deck id; computes effective values from draft macros + live positions. MacroEditor drag already dispatches `moveDeckMacroKnob`; this makes mapped effect knobs move live, and mapped knob drags move the macro knob/position too (observability both ways via the same state).
- One enabled mapping per target by construction; dot/value and redirect always refer to it. Disabled mappings are skipped by engine and FxEditor ownership.

## 3. Add mapping default target: last touched param

- Track `lastTouchedTarget: string | null` in edit-session state (`DrycellPage`, passed to `FxEditor`/`MacroEditor`), reset on entering/leaving edit or song change.
- FxEditor reports a target when a user adjusts a macro-targetable effect param (knob drag/wheel/key/typed commit, EnumKnob change; prefilter param changes use nested `filter.<param>` path; mode/toggle interactions are not targets). Only record if the target is currently selectable/valid.
- Add macro / Add mapping default target chain: last touched target if still present/valid and free; else top param in the last enabled effect unit; else filter cutoff if free; else first free target; null/disabled when none. MacroEditor receives `lastTouchedTarget`.
- A target that becomes disabled/mapped/removed is ignored at use time and falls back through the chain; no stale mapping target is created.

## 4. Changing mapping target preserves values where possible

- Keep existing rule: same `paramKey` (last target segment, e.g. `cutoff` filter/prefilter or another unit; `wet` delay/reverb) preserves mapping `range`, `curve`, `segment`; different param key applies new target's preset `range`/`curve`, keeps `segment`.
- Factor into shared helper/unit-test (`changeMappingTarget(mapping, newTarget)`); ensure disabled state preserved too.
- Category-prefix rewrite (section 5) also preserves the rest of target and all mapping values.
- Mapping row `min`/`max` are rotary knobs, not number inputs, sized at 70% of the full knob (34px at full 48px, using the same 90%/caption scaling rules); range values use the target param spec's min/max/log/scale/unit/decimals.

## 5. Effect unit category change rewrites mapped targets

- When an effect unit's target category changes (`oldCategory → newCategory` in FxEditor), rewrite every macro mapping target starting `category:<oldCategory>.` to `category:<newCategory>.`, preserving kind/param path (including `.filter.<param>`), `segment`, `range`, `curve`, `disabled`.
- Implement pure helper `rewriteMacroTargetCategory(macros, oldCategory, newCategory)` (shared or data module); call atomically from DrycellPage when unit category changes so draft effects + macros stay in sync; no orphan mappings. One unit per category prevents collision; picker already only offers unused categories.
- Scope: effect unit target category changes only (unit moves reference and macros follow); region category edits/config category renames do not migrate macros.

## 6. Visual box connecting table to knob + category colour blend

- UI concept: when a macro's gear panel is open, visually connect its macro knob (and gear) to the mapping table with a flat colored box/container using a blend of the mapped target categories' colours:
  - single mapped category → exact `categoryColor` (same fill as effect unit/region rows), ink text;
  - multiple categories → interpolate in hue space (hex→HSL/OKLab; circular hue mean via sin/cos so red/purple wrap works; average saturation/lightness; return hex). New helper `blendCategoryColors` in `src/ui/src/data/categories.ts`.
  - no mapped categories (empty) → surface/default.
- Open macro's knob + gear sit in a tab filled with the blended colour; a matching coloured connector strip reaches the `MacroPanel` with the same fill (flat, no borders/shadows); all mappings included in the colour set whether enabled or disabled. One category uses its exact configured colour.
- Ink text on category fill; mapping controls sit on the coloured panel; disabled rows pale grey.

## Data/docs/tests to update

- Types (API/UI): `MacroMapping.disabled?: boolean`; canonical mapping key order adds `disabled`.
- `drycellStore.ts` canonicalize mapping copies disabled; `data-format.md`, `schema-example.yaml`, `docs/decisions.md` (new ADR).
- Shared macro math/time helpers: move/duplicate-safe `mapKnob`/effective param helper; target category rewrite; category blend helper.
- Engine store: macro knob positions observable; `moveKnob` publish; `loadDeck`/`resetDeck`/`setDeckMacros` reconcile; `applyMacros` skips disabled; `macrosSig` includes disabled.
- FxEditor: `MappedParamKnob` arc/effective dot/redirect; last-touched callback; category rewrite with combined draft; macro positions subscription.
- MacroEditor: enabled checkbox column, row styling, target taken state, min/max knobs at 70% size (34px), default target chain; colored knob tab + panel box; disable freezes applied value into static effects.
- Tests: pure tests for mapping disabled apply/skip, target rewrite, changeTarget preservation, effective mapping math, hue blend (single/multiple/wrap), default target selection; existing engine tests updated. Manual UI validation for dot motion/arcs/colorbox.

## Decisions

1. Single mapping per param (direct manipulation, not modulation). One dim arc; arc stroke dot diameter minus ~2px (4.8px), softened grey; effective value shown permanently while mapped, label retained in aria/title. Curve is shown as dim range arc, not a plot.
2. Category rewrite applies when the effect unit category picker changes; region categories/config renames do not migrate macros.
3. Macro knob and edit box share one flat blended category color; blend unique categories equally including disabled mappings, exact category color when one category, surface when none; ink text on fill.
4. A param cannot be targeted by more than one mapping. Taken params stay in target dropdown order but are greyed/disabled; no take-over/reassignment. Disabled mappings still reserve their target until deleted.
5. Last-touched target = any macro-targetable effect param adjustment; fallback chain: last touched if free, else top param in last enabled unit, else filter cutoff, else first free target; Add macro and Add mapping both use it.
6. Disabling a mapping stamps the current applied macro-effective value into the static param before disabling, so there is no jump; the param becomes editable from that stored value. Re-enabling overrides it again with the macro value.
