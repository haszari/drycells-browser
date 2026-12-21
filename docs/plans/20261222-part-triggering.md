# Plan: part triggering (category + part toggles)

## Goal

Trigger/untrigger individual parts within a deck, layered on the existing
deck → scene-group trigger hierarchy. The player gets per-category and
per-part toggle pills (same pulsating pill look as scene tags, checkbox
behaviour instead of radio), showing the hierarchy visually. This exercises
the trigger machinery deeper than scene switching and prepares the surface
for future hardware mapping (TODO: "Trigger / untrigger each part
individually, incl show hierarchy with scene groups"). Editor untouched.

## Part model (premise)

- A **part** is a playable loop region (`type != 'oneshot'`, not `disabled`).
  One-shots are effect stabs, not parts — out of scope, unchanged.
- Parts group by `category` (the existing metadata category; `~` for none).
  A category with several parts = drum layers etc.
- Part display label: `region.label ?? region.id` (the label field already
  exists in the schema; the editor does not edit it yet — no editor change
  in this iteration).
- Hierarchy: scene group → category (instrument) → parts, plus categories
  without a scene (they always play) as their own rows.

## Cascade semantics

- Deck → category → part, with scene groups in between as today:
  a region sounds iff deck playing ∧ its category triggered ∧ its part
  triggered ∧ (un-scened ∨ its group's selected scene = its scene).
- Toggle state is global to the deck, not per-scene: turning drums off
  silences drums in every scene; switching scenes does not touch toggles.
- Default on load: every category and part triggered (current behaviour).
- Toggle changes are quantized exactly like scene changes: pending until
  the next phrase boundary, scheduled ahead (same `pendingBoundary` /
  `scheduleTransition` machinery), flip observable state at the boundary.

## Open decisions

1. **Panel scope for scened categories** — decided: show all parts of the
   category, across scenes. The command layer maps commands ("trigger
   hats") independent of scene data: the toggle must exist even when the
   current scene has no such part. Parts that cannot sound in the current
   scene (their scene is not selected, or their category is off) get an
   `inert` hint (dimmed, still toggleable) derived in the engine — UI
   indicates "no audible effect now", command still mappable.
2. **What to hide** — part pills only when a category has ≥2 parts
   (single part = the category toggle is the part), category toggles for
   every category with ≥1 part. Anything else?
3. **Toggle when the deck is stopped** — decided: always active. Toggles
   edit the mute map at any time; the deck starts with the pre-set subset
   and parts are added live (the standard two-deck blending flow). While
   the deck is stopped an on-toggle shows a dormant state (scene `selected`
   look); only while playing are changes quantized to the boundary.
4. **Visual states** — decided, using the engine's vocabulary
   (`triggered` = requested, `playing` = sounding); for toggle units
   `triggered` plays the role `selected` plays for scenes:

   | triggered | playing | deck/transport state | visual |
   |---|---|---|---|
   | ✓ | ✓ | — | `playing` |
   | ✓ | ✗ | deck playing, toggle change pending at boundary | `willPlay` |
   | ✓ | ✗ | deck stopped, or nothing pending | `selected` (dormant on — the mute-map state) |
   | ✗ | ✓ | deck playing (flips silent at boundary) | `willStop` |
   | ✗ | ✗ | — | `idle` |

   Orthogonal `inert` hint layered on any state: dimmed (state colour
   mixed ~50% toward `--bg`), still clickable — for a part: its scene is
   not selected or its category is untriggered; for a category: none of
   its parts are in the selected scene.

   Naming: `armed`/`stopping` are renamed `willPlay`/`willStop` (existing
   SceneVisual/DeckVisual values) — `armed` reads as "could play", but the
   state means "definitely plays at the boundary". Mechanical rename, low
   risk; test feel in the working prototype.

## Engine changes (shape)

- Per deck: `triggeredCategories` / `playingCategories` (string sets) and
  `triggeredParts` / `playingParts` (region-id sets). Same requested-vs-
  sounding split as `selectedScenes` / `playingScenes`.
- `scenesToPlay` gains the two filters (pure, headless-testable):
  `regionsToPlay(d, selectedScenes, categories, parts)`.
- `scheduleTransition` targets `regionsToPlay(...)`; `flipTransitionState`
  also flips the category/part sets; cold start schedules the filtered set.
- New actions (verb-first, scoped by deckId):
  `{ type: 'toggleDeckCategory'; deckId; category; on }`
  `{ type: 'toggleDeckPart'; deckId; partId; on }`
- Snapshot: `sceneGroups` grows category + part units with derived visuals
  (computed once in the engine, UI only reflects).

## UI

Decided shape (start transparent, iterate after experiencing it):

- Scene pills stay in the transport row, unchanged — the grid goes
  alongside, decoupled from them in the engine.
- Trigger grid under the transport row (above the perform knobs): a CSS
  grid, one row per category — `[drums] [kick] [snare] [hats]`, category
  toggle first, part pills as cells. Categories in first-region order,
  parts in region order.
- Start transparent: every category with ≥1 part and every part renders,
  including single-part categories (redundant part pill is fine for
  testing). Scened/un-scened mix is handled by the inert dim, not layout.
- `inert` dim marks cells that currently do nothing (part's scene not
  selected; category with no parts in the selected scene). Effective cells
  are usually a subset; which ones are active is the complex part — that
  is exactly what the dim communicates.
- Scene-group membership is not drawn yet — visible via dimming first;
  hierarchy labels ("first N useful triggers") and smart cell hiding are
  follow-up iterations after playing with it.
- Future: edit-time mapping of which triggers are exposed in the deck
  (hardware mapping) — explicitly out of scope now.
- Same pill look as scene tags; category/part pills are checkboxes
  (toggle), scene pills stay radios.
- Single-deck page and two-deck page both get it for free (shared Deck).

## Tests

- `regionsToPlay` headless: category off silences its parts regardless of
  part toggles; part off silences only that region; un-scened regions obey
  toggles; oneshots/disabled never appear.
- Controller test: toggle quantized to the boundary; category off with
  parts on; state flips only at the boundary.

## Revision 1: useful triggers only

First play-test feedback: only useful triggers should be interactive; the
rest is informational or hidden. Rules map (to discuss):

### Parts

- P1. Category has exactly 1 playable part → the part pill duplicates the
  category toggle (same effect). Render the part label (`region.label ??
  id`) as plain informational text, not a button.
- P2. Part's scene ≠ selected scene → `inert` dim, still clickable
  (command layer, D35 — the command must exist independent of scene data).
- P3. Part under an off category → `inert` dim, still clickable.

### Categories

- C1. Zero playable parts → row hidden (already: only playable loops build
  rows).
- C2. All parts scened to non-selected scenes → row `inert` dim, still
  clickable.
- C3. Un-scened category → always active, never inert.

### Scene pills

- S1. Scene group with exactly 1 scene → the radio has nothing to choose:
  render the scene name non-clickable (pill look, no button behaviour).

### Out of scope (future)

- Editor-time mapping of which triggers the deck exposes (perform triggers /
  hardware map).

### Scenarios to validate

1. "beat": drums (kick/snare/hats, verse+chorus) + bass (un-scened, single
   region) → grid: `[drums] [kick] [snare] [hats]` + `[bass]` with the bass
   region label as plain text. Scene pills: 2, clickable.
2. "pad": one category, one loop, no scene → one row: `[pad]` + part label
   text. No scene pills at all.
3. Chorus selected → kick/snare dim (verse parts), hats active; drums row
   stays clickable. Toggle drums off → whole row dims (C2 + P3).
4. Drycell where every region shares one scene value → one scene group with
   one scene → S1: scene name non-clickable.
5. Editor adds a region mid-play → a 1-part category gains a second part:
   part label becomes a pill (P1 boundary case).
6. Two-deck page: same rules per deck, narrow columns — informational text
   must wrap or truncate, not push rows wide.

Open questions — resolved:

- Q1 single-part label: plain text (informational, not a button).
- Q2 single-scene pill: plain text (scene name shown, not a button).
- Q3 inert parts stay clickable (command layer, D35).

### Part naming (rev 1)
Play-test found raw region ids (`r1`, `r2`) in the grid are meaningless when
the region also has a label and a scene. Decided:

- N2. Scene sub-groups inside the category row: un-scened parts first, then
  a small scene caption per group (`drums [kick][snare] · verse · [hats] ·
  chorus`). Pill text `label ?? id`.
- Correction: the editor already has a label column in RegionEditor — no bug.
  The id-noise came from data authored without labels, so the grid is what
  needed the scene/label context (N2 above).

### Part identity (rev 2)

Play-test: a musical part that exists as one region per scene showed as
multiple scene-gated pills — clickable but inert ones felt broken. Decided:
parts are keyed by `label ?? id`, not region id. Regions sharing a label are
one part across scenes: one toggle gates all of them, the scene selection
picks which region sounds. Unlabeled regions are each their own part (label
them in the editor to unify).

### Demote scene-confined parts (rev 3)

Still broken in play-test: parts confined to a single scene were clickable
in other scenes — the click only edited a mute-map entry that cannot sound
until the scene switches, which read as "does nothing". Decided: single-scene
parts are informational labels (no button); the scene pill is the boss.
Scene-independent parts (un-scened, label-spanning) stay clickable; category
toggles always work across scenes. Rejected: part-click-also-selects-scene
(full sync) as too stateful.

## Implementation

One commit each.

1. `regionsToPlay` filter + headless tests.
2. Controller state/actions/visuals + controller tests.
3. Trigger panel UI in Deck.
4. Docs: architecture, USAGE, decisions (D35).

## Post-implementation notes

- Implemented across commits `4acff96` (filter + tests), `6ffa567` (controller
  state/actions/visuals + willPlay/willStop rename), `df8694a` (grid UI),
  docs commit (D35).
- Deviation from the plan table: `willPlay` derives only when the unit would
  actually sound at the next boundary (category on, part's scene selected) —
  a gated unit shows `selected` + inert instead of pulsing a start that will
  not sound. Recorded in D35.
- The trigger grid is flat (one row per category), not scene-group sections:
  scene pills stay in the transport row; scene membership shows via the
  inert dim. Smart cell hiding and hierarchy labels are follow-up iterations
  after playing with it.
