# Plan: Macro editor polish (2026-12-29)

Fix four issues in the macro editor on the edit screen: knob responsiveness,
slug field focus loss, knob size change while editing a value, and duplicate
macro knobs in edit mode. Includes the standard knob box/value-field sizing.

## 1. Macro knob responsiveness

### Current behaviour

A pointer move on a macro editor knob runs the whole page/draft path:

- `MacroEditor.knobChange` patches the macro `default` into the draft
  (`patchMacro` → `DrycellPage.setDraft({ ...draft, macros })`).
- `setDraft` re-renders `DrycellPage` and every editor child (`RegionEditor`,
  `FxEditor`, `MacroEditor`, `Deck`, mapping-table inputs).
- `DrycellPage`'s load effect (`useEffect(..., [id, controller, data, draft])`)
  dispatches `loadDeckDrycell` with the entire new draft on every move.
- `loadDeck` re-applies full deck metadata: triggers/scene reconciliation,
  phrase, timing, tempo retime, `applyFx` (static params for every unit),
  `applyMacros`, `updateRegion` for every region, `updateStore`.
- `Deck`'s draw effect depends on the whole `drycell`, so the waveform canvas
  redraws per move; `Deck`'s macro-sync effect updates local knob state per move.

The deck knob avoids this: it keeps a local `knob` map and only dispatches
`moveDeckMacroKnob` (the D31 live-param fast path), re-rendering `Deck`.

### Target behaviour

Two separate paths:

- **Live path (during a gesture):** the knob owns a transient drag value and
  updates only itself; every move dispatches `moveDeckMacroKnob` directly to
  the engine. No page/draft state update, no `loadDeckDrycell`, no page render
  while dragging. Audio is live on every move.
- **Persistence path (gesture end):** the knob calls `onChangeEnd` once; the
  macro editor writes the final `default` into the draft so Save persists it.
  This is a normal form-state update for Save (one page render), not the audio
  path.

Macro definitions are synced to the engine through a targeted command instead
of replaying the whole drycell:

- Add `DeckAction` `{ type: 'setDeckMacros'; deckId; macros }`.
- Controller `setDeckMacros`:
  - update `deck.macros`;
  - reconcile `deck.knob`: keep live positions for existing slugs, add new
    slugs at their default, drop removed slugs;
  - if only `default` values changed, do no audio application (defaults are
    load-time values; live positions already arrived via `moveDeckMacroKnob`);
  - if slugs or mappings changed (target, segment, range, curve), re-apply
    static effects then macros (same resulting values as the current metadata
    re-apply, without reloading the drycell/regions/triggers).
- `DrycellPage`:
  - keep `loadDeckDrycell` for song/metadata/regions/effects changes; its
    dependencies exclude `draft.macros`;
  - add a `draft.macros` effect that dispatches `setDeckMacros`;
  - `MacroEditor` knob `onChange` only dispatches `moveDeckMacroKnob`
    (`onMoveKnob`), `onChangeEnd` patches the draft default once.

## 2. Slug field focus loss

### Current behaviour

`MacroEditor` renders the macro panel with `key={openMacro.slug}`, and
`setSlug` mutates the macro slug (and `open`) on every `onChange`. Each typed
character changes the React key → panel and `TextInput` unmount/remount → focus
is lost after one character. Partial or duplicate slugs are also silently
ignored.

### Target behaviour

- Extract a top-level `MacroPanel` component, keyed by `macro.slug` (stable
  while typing; switching macros resets local state).
- The slug input keeps local draft text; `onChange` updates only that text.
- Commit the rename on blur or Enter; Escape reverts; validate trimmed
  non-empty and unique at commit (invalid input reverts to the current slug).
- On valid commit, update the macro slug in the draft and the `open` reference
  together; macro label and knob update after commit.

## 3. Knob footprint and value editing

### Current behaviour

`.Knob` is an auto-width inline-flex column. Double-clicking its caption swaps
the caption for `<input class="Knob-input">`. The input's intrinsic width
(default HTML input size) contributes to the flex container's max-content
width, so the knob grows while editing. Caption width otherwise comes from
label/value text (min 3.5em). `.Knob-input` is defined twice in `index.scss`
(second block overrides the first).

### Target behaviour (standard Knob component behaviour)

- Give the knob a standard box: the dial `size` (default 46px) is the box's
  minimum width; caption content may widen the box if a label/unit needs it.
  Every knob uses this same footprint; no per-usage size overrides.
- The caption area spans the full knob box width. The value/label and the value
  edit input both use the whole caption box width (centred), not the width of
  the current draft text. The edit input is therefore as wide as the available
  knob box, always.
- While editing, keep the caption grid in place (label/value spans hidden via
  visibility) to define the footprint and overlay the input across the full
  caption box (`inset: 0; width: 100%; min-width: 0; box-sizing: border-box`).
  The knob width never changes between display and edit.
- Consolidate the duplicated `.Knob-input` CSS blocks.

API:

- Keep `onChange` firing live on every move/step.
- Add optional `onChangeEnd?: (v: number) => void`, fired once when an
  interaction finishes: pointer release if the value changed, and after each
  discrete change (keyboard, wheel, typed value commit, double-click reset).
- Keep a transient drag value in `Knob` while a pointer drag is active
  (`displayed = dragValue ?? value`), clearing it at drag end. Existing
  consumers that pass only `onChange` keep working unchanged.

## 4. Deck boundaries, targeted props and single macro knob in edit mode

### Current behaviour

- `Deck` takes the whole `Drycell` aggregate (`drycell` prop) but only uses
  `drycell.bpm`, `drycell.firstBeatSec`, `drycell.regions` and `drycell.macros`.
  Any drycell field edit creates a new aggregate reference.
- Macro knob positions live in `Deck` (`knob`/`knobRef` state), so moving a deck
  macro knob rerenders the entire `Deck` subtree (waveform overlays, transport,
  scene groups, trigger grid).
- The canvas draw code, resize listener and region overlay live in `Deck`
  alongside everything else, and the draw effect depends on the whole
  `drycell` object, so unrelated edits (macros, fx, rating, tags) redraw the
  waveform.
- In edit mode, `Deck` and `MacroEditor` both render macro knobs from different
  state (`Deck` local `knob` map vs draft `macro.default`), with no binding.

This is under-decomposed rather than a case for blanket `React.memo`: state is
held too high (macro knobs in `Deck`), props are too coarse (whole aggregate),
and the canvas effect subscribes to more data than it draws.

### Target behaviour

- Replace `Deck`'s `drycell: Drycell` prop with the slices it uses: `regions`,
  `bpm`, `firstBeatSec`, `macros` (update `DrycellPage` and `TwoDeckPage` call
  sites). `Deck` no longer receives effects/meta/tags/rating it does not use.
- Extract `DeckWaveform`: owns the canvas ref, draw function, resize listener
  and region overlay buttons. Props: `regions`, `bpm`, `firstBeatSec`,
  `categoryConfig`, `controller`, `loaded`, `soloEnabled`, `soloing`,
  `onPlayRegion`. Its draw effect depends only on its drawn inputs (`loaded`,
  `regions`, `bpm`, `firstBeatSec`, `categoryConfig`), so the canvas redraws
  only when drawn data changes.
- Extract `DeckMacros`: owns the local knob map/ref and dispatches
  `moveDeckMacroKnob` itself (takes `id`, `controller`, `macros`). A knob drag
  rerenders only this small subtree, not the rest of the deck. Rendered only
  when `showMacros && macros.length > 0`, so entering edit mode unmounts it and
  drops local knob state naturally.
- Add `showMacros?: boolean` (default `true`) to `Deck`; `DrycellPage` passes
  `showMacros={!editMode}`, `TwoDeckPage` keeps the default. In edit mode only
  `MacroEditor` renders macro knobs.
- `Deck` remains the orchestrator (transport row, pulse, trigger grid) and keeps
  its `deckState` subscription for play/scene/category state; knob moves do not
  update the engine store, so they do not rerender `Deck`. No `React.memo`
  wrapper on `Deck` and no callback-stability churn: isolation comes from moving
  local state into `DeckMacros`, narrowing props, and narrowing the draw effect.

## Commits

1. Knob: standard box, full-width value field, `onChange`/`onChangeEnd`, single
   `.Knob-input` rule (`Knob.tsx`, `index.scss`). Update style-guide.
2. Targeted macro sync + live knob drag decoupling (`deckActions.ts`,
   `deckController.ts`, `DrycellPage.tsx`, `MacroEditor.tsx`). Update
   architecture/decisions.
3. Slug editing fix via `MacroPanel` (`MacroEditor.tsx`).
4. Deck props/boundaries: narrow `Deck` props, extract `DeckWaveform` and
   `DeckMacros`, add `showMacros` (`Deck.tsx`, `DrycellPage.tsx`,
   `TwoDeckPage.tsx`). Update architecture/style-guide.
5. Docs: architecture, style-guide, decisions (new ADR), any TODO cleanup.

## Verification

- `npx tsc --noEmit` in `src/api` and `src/ui`.
- `npm test` in `src/ui`; add a `setDeckMacros` controller test: default-only
  change applies no audio; mapping change re-applies; knob slugs reconcile.
- `npm run build` in `src/ui`.
- Manual browser:
  - edit mode: no macro knobs near deck; editor macro knob moves smoothly,
    audio changes live while dragging, waveform does not redraw during drag;
    Save persists last position; reload applies saved % defaults;
  - view/decks: deck macro knob moves smoothly and rerenders only the macro row;
    waveform redraws only on region/timing/category changes;
  - slug field: typing/backspace/Enter/Escape keeps focus; valid rename commits;
    empty/duplicate reverts;
  - double-click value edit in MacroEditor and FxEditor: box never changes
    width; input spans the full knob box; Enter commits, Escape cancels.

## Not in this iteration

- Audio-engine changes (including reverb impulse regeneration).
- `loadDeckDrycell` behaviour for non-macro draft edits: regions, effects and
  other fields keep their existing whole-draft live-reload path. Only macro
  changes are moved to the targeted `setDeckMacros` path.
- Broad component/memo refactor of the other editors (`RegionEditor`,
  `FxEditor`): they keep aggregate/callback props and rerender on page renders;
  after the live-drag fix there is no per-move page render.
