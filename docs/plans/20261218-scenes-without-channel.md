# Plan: scenes without channel

## Goal

Simplify the playback model: scenes are the only authored grouping, scopes are derived, channels are removed. Author scenes in the UI, saved in YAML.

## Data model

- A region has optional `scene`, a plain string with no syntax.
- `channel` and the `channels` map are removed.
- Scene scope is derived at play time and never appears in YAML or edit UI.
- A scope is a set of categories, not a global default: categories that share a scene value are grouped into one scope, transitively (sharing any value chains them together).
- Disjoint scene values mean separate scopes; there is no catch-all scope.
- Each scope has one selected scene; default is its first scene in file order.

## Playback

- A region with no scene always plays (loops).
- When a scene is selected for a scope, regions in that scope with that scene play; other scened regions in the scope do not.
- Scopes are independent: selecting a scene in one does not change another.

## Examples

- Simple, collapsed: bass and chords both use `verse`/`chorus` → scope `{bass, chords}`, one box `verse | chorus`, both switch together.
- Independent: bass uses `plinky`/`boom`, chords use `stab`/`arp` → scopes `{bass}` and `{chords}`, two boxes, freely combinable.
- Complex: bass + chords share `verse`/`chorus`, pad + texture share `drone`/`air` → scopes `{bass, chords}` and `{pad, texture}`, two independent boxes, 2×2 combinations.
- Full scenes: every category uses the same scene set → one scope containing all categories; UI is the same as any other scope, just the scene tags.
- Un-scened drums play under every combination above.

## UI

- Deck: one box per scope containing radio buttons for that scope's scenes; no scope label.
- Scene buttons are radio buttons rendered as flat lit tags: selected one lit, others plain.
- Edit: region `scene` is a combobox of existing scene strings plus free entry; scope is not shown or editable.
- No channel or group controls anywhere.

## YAML

- Region key order drops `channel`; `channels` block gone; `scene` still omitted when unset.
- Import ignores old `channel` values and old `channels` metadata; Save writes canonical YAML without them.
- Existing files: bare scenes keep playing together across categories that share them.

## Implementation

- Types (`src/api/src/types.ts`, `src/ui/src/data/types.ts`): drop `Channel`, `channels`, `Region.channel`.
- `drycellStore.ts`: stop importing `channels`; drop `channel` on canonicalize (so save removes it); region `REGION_ORDER` without `channel`.
- `engine.ts`: remove channel/group helpers and fallback logic; derive scopes from categories sharing scene values (transitive); `playLoops` gates on scene membership and scope selection.
- `Deck.tsx`: replace per-group scene rows with per-scope boxes, no labels; flat lit tag radio styling in CSS.
- `RegionEditor.tsx`: remove channel column; scene combobox.
- `FxEditor.tsx`: remove channel targets; effects target category only.
- Update `docs/data-format.md`, `docs/schema-example.yaml`, `DESIGN.md`, `docs/architecture.md`, `docs/decisions.md`, `USAGE.md`.
- Verify: typecheck and build in `src/api` and `src/ui`; headless check of scope derivation and scene gating on the example shapes above; manual browser check of playback and tag UI.

## TODO cleanup (at end)

- Remove from TODO.md once implemented: "No UI for group? ..." and "Category/channel/group scenes - 'group' label ...".
- Region hierarchy todo already reworded to drop channel; keep visual hierarchy item.
