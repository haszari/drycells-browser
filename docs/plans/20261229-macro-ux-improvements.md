# Macro editor UX improvements (2026-12-29)

Status: plan draft — research complete; implementation after buy-in on questions at bottom. No code changed.

Scope: six macro UX improvements:
1. Enable/disable mapping rows (like regions).
2. Mapped effect-param knob presentation (redirected touch + mapped range arc + live effective dot/value).
3. Add mapping target defaults (last touched param).
4. Mapping target change value preservation.
5. Effect unit category change rewrites mapped target references.
6. Colored visual box connecting mapping table to macro knob (category-color blend).

## Current code findings

- `MacroMapping` (`src/ui/src/data/types.ts`, `src/api/src/types.ts`) has `target, segment, range, curve`; no enabled/disabled flag. `canonicalizeMapping` in `src/api/src/lib/drycellStore.ts` drops unknown fields (only known mapping fields are copied).
- `MacroEditor` (`src/ui/src/components/MacroEditor.tsx`):
  - mapping rows are a grid; each row has curve, start, end, target, min, max, delete but no enable checkbox;
  - target change already preserves range/curve/segment when the new target has the same param key (`targetParamKey` = last target segment), else applies target preset range/curve and keeps segment;
  - default target for Add macro / Add mapping is `defaultFxTarget(effects)` = first tweakable-1 target (no last-touched tracking);
  - panel is `MacroPanel key={macro.slug}` below the knob row; no category color / visual connection.
- `FxEditor` receives `macros`; computes `mappedTargets` from all mappings (currently ignores disabled: no such state) and renders mapped knobs `disabled` (pale-grey, no interaction). Mapped knobs still show static stored/yml value; no range arc, no live effective dot.
- Engine (`deckController.ts`) holds `deck.knob` and `deck.macros`; `applyMacros` writes mappings in macro/mapping order to effect targets. `moveKnob` applies audio but does **not** publish knob positions to the observable store; `EngineState` has no macro positions. `setDeckMacros` compares a `macrosSig` ignoring `default` (would need to include disabled state); disabled mappings would be skipped in `applyMacros` and structural change should re-apply static fx then remaining macros.
- `Knob` (`src/ui/src/components/Knob.tsx`) is flat SVG: body circle + dot + caption; supports `disabled`; no range arc/overlay or effective-value/static-value distinction.
- Category colours: `categoryColor()` returns configured hex/fallback; `FxEditor` unit uses category color background; `Deck.tsx` has a simple linear RGB `mixHex` helper. No hue-space blend helper exists.
- Effect unit category change: `FxEditor.changeTarget` only patches `unit.category`; macro target strings `category:<old>.<kind>.<param>` are left orphaned.
- Ableton reference (Mapping Browser/Macro Controls): mappings list control, parameter path/name, editable min/max; mapped device parameters are visibly macro-owned; useful conventions: range/limit visualisation on the knob, last-touched parameter as default assignment, and mapping list enable/disable.

## 1. Enable/disable mapping rows

- Data: `MacroMapping.disabled?: boolean` (absent = enabled, sparse persistence as elsewhere). Add mirrored API/UI types; canonical key order: `target, segment, range, curve, disabled`; `canonicalizeMapping` preserves boolean `disabled` (true only; omit false). Update data-format/schema docs.
- `MacroEditor` mapping row: add enable checkbox as first cell (same interaction as RegionEditor's `enabled` checkbox: checked = `!disabled`; `aria-label="enabled"`); disabled row styling pale-grey (like disabled region row) and remains editable so it can be re-enabled. Delete still confirms; deleting last mapping still deletes the macro.
- Engine: `applyMacros` skips mappings with `disabled === true`. `macrosSig` must include disabled so toggling re-applies static effects then enabled mappings (`setDeckMacros` structural path), restoring the static/default param value when a mapping is disabled (unless another enabled mapping targets it).
- `fxTargets`/`mappedTargets`/FxEditor ownership: only enabled mappings count as mapped; disabling the only mapping targeting a param makes the effect knob editable again and restores its static value on apply.

## 2. Mapped effect-param knob presentation + redirection

Mapped params are **still tweakable**, but look "mapped disabled" and are redirected to the controlling macro: any knob touch moves the macro position instead of editing the static param value. Static stored value remains in draft/yml; disabling all mappings returns normal static editing and the static value.

Visual design (Knob extension):
- Add optional props to `Knob`: mapped range arc (range in raw value units, converted to normalized dial angle using the knob's min/max/log taper), and mapped/effective display mode. Draw a dim arc on the body circle between normalized mapped-range endpoints:
  - same visual weight as the dot (arc stroke width = dot diameter, 6.8px at base size; scale with knob size);
  - dim color (muted/pale token; no opacity/translucency per flat theme);
  - ends follow the existing 270° sweep/START_ANGLE;
  - range direction inverted (`range[1] < range[0]`) spans the same arc interval (no special direction arrow).
- Real dot + value: when a param has enabled mapping(s), the visible dot is at the **effective value** (mapped from current macro knob position) and the caption/value readout shows the effective formatted value, not the static stored value; motion follows macro knob drags live. Disabling all mappings returns static dot/value.
- Interaction/redirection:
  - mapped knob pointer drag, wheel, arrow/Home/End, typed value: convert desired param value back to a macro position through the inverse mapping (invert segment → range → curve exponent; clamp 0–1); dispatch `moveDeckMacroKnob` live and commit the macro `default` on gesture end (same persistence path as the MacroEditor knob). Static param is not patched.
  - `Knob` needs an optional inverse/redirect callback or FxEditor-owned mapped knob wrapper; `mapKnob` and inverse share one shared helper with identical curve/range math and param-range clamping.
  - Multiple enabled mappings targeting same param: direct touch redirects to the last enabled mapping's macro (same precedence as effective dot/engine last-wins), unless Q4 decides otherwise.
- Effective computation: apply enabled mappings in macro array order then mapping array order for the target (last write wins, matching engine `applyMacros`); clamp to param spec range (engine already clamps).
- Live macro position observability:
  - Add macro knob positions to observable engine state (e.g. top-level `macroKnobs: Record<deckId, Record<slug, number>>` on `EngineState`), updated on `loadDeck`, `resetDeck`, `setDeckMacros`, `moveKnob`. `moveKnob` currently skips store updates (D31 fast path); publish a lightweight update only for macro positions (no deck snapshot rebuild) so only subscribed mapped-knob views re-render, not Deck/other UI.
  - FxEditor selects macro positions for its deck id; computes effective values from draft macros + live positions. MacroEditor drag already dispatches `moveDeckMacroKnob`; this makes mapped effect knobs move live, and mapped knob drags move the macro knob/position too (observability both ways via the same state).
- Multiple enabled mappings targeting same param: engine writes in order (last effective); show an arc per enabled mapping (or union? — Q1), dot/value at final effective value.

## 3. Add mapping default target: last touched param

- Track `lastTouchedTarget: string | null` in edit-session state (`DrycellPage`, passed to `FxEditor`/`MacroEditor`), reset on entering/leaving edit or song change.
- FxEditor reports a target when a user adjusts a macro-targetable effect param (knob drag/wheel/key/typed commit, EnumKnob change; prefilter param changes use nested `filter.<param>` path; mode/toggle interactions are not targets). Only record if the target is currently selectable/valid.
- Add macro / Add mapping default target = `lastTouchedTarget` when still present/valid in current `fxTargets(effects)` (enabled effect/prefilter rules apply), else `defaultFxTarget(effects)` (current first tweakable-1 fallback, documented). MacroEditor receives `defaultTarget` or `lastTouchedTarget` prop.
- A target that becomes disabled/mapped/removed is ignored at use time and falls back; no stale mapping target is created.

## 4. Changing mapping target preserves values where possible

- Keep existing rule: same `paramKey` (last target segment, e.g. `cutoff` filter/prefilter or another unit; `wet` delay/reverb) preserves mapping `range`, `curve`, `segment`; different param key applies new target's preset `range`/`curve`, keeps `segment`.
- Factor into shared helper/unit-test (`changeMappingTarget(mapping, newTarget)`); ensure disabled state preserved too.
- Category-prefix rewrite (section 5) also preserves the rest of target and all mapping values.

## 5. Effect unit category change rewrites mapped targets

- When an effect unit's target category changes (`oldCategory → newCategory` in FxEditor), rewrite every macro mapping target starting `category:<oldCategory>.` to `category:<newCategory>.`, preserving kind/param path (including `.filter.<param>`), `segment`, `range`, `curve`, `disabled`.
- Implement pure helper `rewriteMacroTargetCategory(macros, oldCategory, newCategory)` (shared or data module); call atomically from DrycellPage when unit category changes so draft effects + macros stay in sync; no orphan mappings. One unit per category prevents collision; picker already only offers unused categories.
- Scope question: this covers effect unit target category changes (e.g. changing a unit's target from drums to bass so macros follow the unit/reference). Region category edits or config vocabulary category renames are separate semantics (Q2).

## 6. Visual box connecting table to knob + category colour blend

- UI concept: when a macro's gear panel is open, visually connect its macro knob (and gear) to the mapping table with a flat colored box/container using a blend of the mapped target categories' colours:
  - single mapped category → exact `categoryColor` (same fill as effect unit/region rows), ink text;
  - multiple categories → interpolate in hue space (hex→HSL/OKLab; circular hue mean via sin/cos so red/purple wrap works; average saturation/lightness; return hex). New helper `blendCategoryColors` in `src/ui/src/data/categories.ts`.
  - no mapped categories (empty/all disabled) → surface/default.
- Layout proposal: wrap the open macro's knob + gear and its `MacroPanel` in one flat colored box (same background on selected knob and panel, no borders/shadows), or equivalent colored connector block; disabled mappings excluded from color set. Q3.
- Ensure readability: ink text on category fill; mapping rows controls keep surface inputs on colored box (same pattern as FxEditor effect unit boxes).

## Data/docs/tests to update

- Types (API/UI): `MacroMapping.disabled?: boolean`; canonical mapping key order adds `disabled`.
- `drycellStore.ts` canonicalize mapping copies disabled; `data-format.md`, `schema-example.yaml`, `docs/decisions.md` (new ADR).
- Shared macro math/time helpers: move/duplicate-safe `mapKnob`/effective param helper; target category rewrite; category blend helper.
- Engine store: macro knob positions observable; `moveKnob` publish; `loadDeck`/`resetDeck`/`setDeckMacros` reconcile; `applyMacros` skips disabled; `macrosSig` includes disabled.
- FxEditor: mapped arc/effective dot/disabled; last-touched callback; category rewrite callback; macro positions subscription.
- MacroEditor: enabled checkbox column, row styling, default target prop; panel color box.
- Tests: pure tests for mapping disabled apply/skip, target rewrite, changeTarget preservation, effective mapping math, hue blend (single/multiple/wrap), default target selection; existing engine tests updated. Manual UI validation for dot motion/arcs/colorbox.

## Questions / blockers needing buy-in

1. **Mapped-knob visual details.** Redirect interaction is decided (touch moves macro pos). Confirm visual: one dim arc per enabled mapping vs single union arc when multiple mappings target one param; arc stroke = dot diameter (6.8px) vs dot radius (3.4px); caption shows effective value permanently vs flashes on drag/macro motion (recommend permanent effective value while mapped, label retained in aria/title). Also confirm "curve" visual = dim range arc (not a curve plot). Rec: one arc per mapping; stroke = dot diameter; effective value shown permanently.
2. **Category rewrite scope.** Should category rewrite apply only when changing an effect unit's target category (unit category picker), or also when a region's category changes / config category rename? Rec: effect unit target category only; region category edits are independent (no implicit effect/macro migration).
3. **Colored box visual + blend weighting.** Confirm the open macro's knob + mapping panel wrapped in one flat box colored by blended categories. Weight unique categories equally, or weight by enabled mapping count? Exclude disabled mappings from color set? Rec: unique categories equally weighted; exclude disabled mappings; fallback surface if none. Also confirm text ink on full category fill (as region rows/effect units) vs lighter blend tint.
4. **Multiple macro mappings to same param.** Allow multiple enabled mappings targeting same param? Engine currently last write wins; direct knob touch would redirect to last enabled mapping's macro, UI draws all arcs, dot/value at last. Rec: allow, show all arcs, last-wins dot + redirect to last mapping's macro; document ordering.
5. **Last-touched semantics.** Confirm "touched" = any effect param adjustment (knob/EnumKnob/prefilter param), not effect enable/category/mapping edits; fallback first tweakable-1; reset on entering/leaving edit; Add macro and Add mapping both use it. Rec: yes.
6. **Disable mapping restore.** When a mapping is disabled, should the target param immediately revert to its static stored/default value (current design if applyMacros skips it), or keep last macro effective value until next knob/edit? Rec: revert to static/default; labels it as unmapped and editable.
