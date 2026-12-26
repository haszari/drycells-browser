# Plan: effect buses, param defaults, deck init

## Goal

Effect units become persistent per-category buses owned by the deck, independent of
loop lifetime. Decks load fully initialised (defaults, perform positions, tempo).
Editor and playback consistency fixes.

## Locked decisions

- **D1** Add region copies everything from the last row except `id` and `start`
  (type, category, length, tail, scene, label); first region keeps the defaults.
- **D2** Bus topology swap is make-before-break: build + connect the new branch,
  rewire sources, ramp the old branch's output gain to 0, disconnect after the
  ramp. A reusable util, not inline per call site.
- **D3** One effect unit per target (category). Import keeps the first unit and
  warns on duplicates (no merge). Editor picker offers unused categories + the
  unit's own; Add effect picks the first unused category and is disabled when
  none is free. Engine identity is the category.
- **D4** Edit mode is a clean deck: controller recreated on edit enter/leave.
  Play stays available in edit mode.
- **D5** Tempo-dependent params are scheduled at the boundary time through one
  AudioParam write helper (`cancelScheduledValues` + `setValueAtTime`, ramp
  variants later). Delay time on tempo change lands at the boundary.
- **D6** One shared `FX_DEFAULTS` table (engine) used by engine fallbacks, editor
  new-kind defaults and knob fallbacks. Load applies static values then perform
  positions; every re-apply keeps that order. Perform-mapped params are owned by
  the knob position at runtime.

## Graph model

```
ctx.destination ← masterGain ← per-category bus (unit chain: filter→delay→reverb)
                                   ↑
                         copy gain / one-shot gain (routed by region.category)
```

- `DeckAudio` builds one bus per category with a unit, eagerly in `applyFx`
  (at load, before any loop). Categories without a unit route to `masterGain`.
- Loop copy and one-shot gains connect to the category bus input; loop lifetime
  never touches effect nodes. `updateRegion` re-routes an active loop on category
  change.
- Param writes address bus unit live handles by target; no loop iteration.
- Topology change rebuilds buses and retires the old ones with the swap util;
  param changes never rebuild.

## Commits

1. `docs: plan`
2. `fx: shared FX_DEFAULTS table (engine fallbacks, editor defaults, knob fallbacks)` (D6-1)
3. `editor: effect enable checkbox label is clickable`
4. `api: one effect unit per category (keep first, warn)` (D3 import)
5. `editor: effect target picker excludes used categories` (D3 UI)
6. `audio: effect units as persistent per-category buses + make-before-break swap` (D2 core)
7. `audio: param write helper; boundary-time delay retime on tempo change` (D5)
8. `deck: load initialises static + perform params, region reroute, tempo on load/join` (D6-2/3, tempo)
9. `editor: edit mode recreates the deck controller` (D4)
10. `editor: add region copies last row fields` (D1)
11. `docs: DESIGN / architecture / style-guide / D39`

Each commit: `npx tsc --noEmit` + `npm test` in `src/ui`; API tsc for commit 4.
Browser audio/visual still needs manual validation.
