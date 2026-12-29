# Architecture

Technical architecture of the app.

## Overview

- Local Node server: Express and TypeScript (`src/api`). Owns the filesystem: scans `DRYCELLS_DIR`, reads and writes sidecars, serves audio. No File System Access API.
- Browser UI: Vite, React 19, Mantine 9, lucide-react, SCSS (`src/ui`). Talks only to the drycell object model; never sees paths or filenames.
- Audio: all client-side Web Audio (decode, loop, effects, macro controls). No server-side audio processing.
- Storage: audio folder and one YAML sidecar per drycell. No database.
- Config: repo-root `.env` (gitignored) and `.env.example`.

## Repo layout

```
README.md  USAGE.md  DESIGN.md  TODO.md  AGENTS.md
docs/       data-format.md  schema-example.yaml  architecture.md  standards.md  decisions.md
src/api/    Express + TS: server, config, routes, lib (drycellStore, filename, yamlSidecar), types
src/ui/     Vite + React: pages, components, audio engine, data client, styles
```

Key UI files:

- `src/ui/src/audio/engine.ts`: scene helpers, `mapKnob`, `decodeBuffer`, `computePeaks`; `audioEngine.ts`: `DeckAudio`
- `src/ui/src/audio/effects/`: effect chain (`chain.ts`) and per-effect modules (`level.ts`, `filter.ts`, `delay.ts`, `reverb.ts`) + `reverb/freeverb.ts` and `params.ts`
- `src/shared/effects.ts`: canonical effect definitions, defaults, tweakability, presets and target helpers shared by API and UI
- `src/ui/src/audio/segment.ts`: `detectNextOnset`, `snapToBar`
- `src/ui/src/components/`: `Deck`, `Knob`, `MappedParamKnob`, `RegionEditor`, `FxEditor`, `MacroEditor`, `PillToggle`, `PillRadio`, `TagField`, `Tag`, `IconButton` (Knob geometry/interaction shared via `knobMath.ts`/`knobInteraction.ts`)
- `src/ui/src/pages/`: `IndexPage`, `DrycellPage`, `TwoDeckPage`, `ConfigPage`
- `src/ui/src/data/`: type mirror, fetch client, react-query client, macro mapping helpers (`macroMappings.ts`), category colours/blend (`categories.ts`)
- `src/ui/src/index.scss` (tokens and global flat theme), `src/ui/src/styles/theme.ts` (Mantine theme)

Key API files:

- `src/api/src/server.ts`: app setup (`/api/health`, `/api/drycells`)
- `src/api/src/config/env.ts`: loads `.env`, exports `drycellsDir`, `apiPort`
- `src/api/src/routes/drycells.ts`: endpoints
- `src/api/src/lib/categoryConfig.ts`: reads user `drycells.config.yml` or fallback `src/api/src/config/drycells.config.yml` (colour table + categories) per request
- `src/api/src/lib/drycellStore.ts`: index, load/save, `canonicalize` (import expand, export collapse, canonical key order)
- `src/api/src/lib/filename.ts`: filename to title/bpm/key hints
- `src/api/src/lib/yamlSidecar.ts`: lenient parse, canonical stringify

## Config, ports, dev

- `.env`: `DRYCELLS_DIR`, `API_PORT` (dev 7615), `UI_PORT` (dev 7614), `PROD_API_PORT` (8615), `PROD_UI_PORT` (8614).
- Vite dev server proxies `/api` to `http://localhost:$API_PORT`.
- API routes are namespaced under `/api` so SPA routes and API calls do not collide on reload.
- Scripts: API `npm run dev` (tsx watch), `npm run build` (tsc); UI `npm run dev` (vite), `npm run build` (tsc and vite build).

## API

- `GET /api/health`: `{ ok, dir }`
- `GET /api/config`: `{ colours, categories, tags }` read fresh from `drycells.config.yml` with built-in defaults
- `PUT /api/config`: writes the user `drycells.config.yml` (colours table + ordered category → colour name)
- `GET /api/drycells`: index items `{ id, title, bpm, key, rating, tags, hasSidecar, yml }`; `yml` = sidecar exists with 1+ region
- `GET /api/drycells/:id`: canonical drycell object
- `PUT /api/drycells/:id`: body is a drycell; writes the canonical sidecar
- `GET /api/drycells/:id/audio`: audio bytes, Range-supported (`sendFile`)

`id` is the index slug: sidecar songs claim their authored slug first, then sidecar-less files (the plain drycell file before its variants); a taken slug is disambiguated with the filename's distinguishing bits (`foundation-slab-drumhits`), numbers (`-2`, `-3`) only as a last resort. Route responses carry the resolved index slug in `drycell.slug`, so the audio URL derived from it always resolves to the same file.

## Data model and transform (drycellStore)

`Drycell` (v3): `{ version, drycell { slug, title, bpm, key, firstBeatSec, tags }, effects, regions, macros }`.

- One effect unit per category: `canonicalize` keeps the first unit for a category and logs a warning for duplicates (no merge).
- Import is lenient: legacy region `instrument` maps to `category`; legacy effect `instrument` maps to `category`; removed `channel` region values, `channels` blocks and channel-targeted effect units are dropped; missing region/effect params resolve from shared defaults at runtime/UI; empty or untargeted effect units are dropped (empty kind blocks like `delay: {}` are valid and mean enabled at defaults).
- Export is canonical: regions are emitted in canonical key order with unknown custom keys last, minus removed keys.
- Canonical key orders:
  - drycell: `slug, title, bpm, key, firstBeatSec, tags`
  - region: `id, type, start, length, category, scene, label, disabled`
  - effect unit: `category`, then `level, filter, delay, reverb`; level `fader, gain`; filter/prefilter `mode, cutoff, q, mix`; delay `send, feedback, time, filter, wet`; reverb `send, decay, character, filter, wet`
- YAML: lenient parse with the `yaml` package; stringify with `indent: 2`, `lineWidth: 0` (plain unless quoting is required).
- Filename hints (`filename.ts`): bpm regex `(\d+(\.\d+)?)\s*bpm`; key is the last remaining token matching `^[A-G](#|b)?(maj|m)?$`; descriptors stripped (`drycell(l)`, `semi drycell`, `drum hits`, `drumhits`, `vocal sample`, `stem`, `samples only`, `beat`). Sidecar values always win.

## Audio engine (`engine.ts`)

- Shared `AudioContext` and decoded `AudioBuffer` cache per URL (avoids re-decoding on StrictMode remount).
- Engine is framework-agnostic and isolated from React: a Zustand vanilla `createStore` holds transport and deck state; React observes it through selector subscriptions. Commands enter as a typed `EngineAction` union via `dispatch(action)`; state leaves via `getState()`/`subscribe()`. Multiple decks are the target shape (`{ transport, decks[] }`); one deck is the MVP.
- Transport: shared beat clock (`{ tempo, anchorTime, beat0 }`) exposing `nowBeat()` from `ctx.currentTime`. Runs while at least one deck is playing; stops when all decks stop; beat 0 anchors at cold start. Tempo is global (50–200 bpm, `setTransportTempo`); changes while playing are two-phase: audio re-tempo scheduled ahead at the next phrase boundary, clock re-anchor (beat preserved) once it passes.
- Scheduler (lookahead): a worker `setInterval` (200 ms) posts a tick; the engine schedules future audio up to `now + 300 ms` (~100 ms lookahead) at exact `AudioContext.currentTime`. Sparse events only — loop-copy starts and phrase-boundary transitions. Each tick recomputes beat from the clock, so an external clock (Ableton Link) can drive it later.
- Trigger model: each trigger unit (deck, scene, category, part) carries `triggered` (requested) and `playing` (sounding). At each phrase boundary the engine applies `playing := triggered` as a diff — start newly-in-scene regions, stop newly-out-of-scene regions; shared regions keep looping. Five UI states derive from the two booleans (idle / willPlay / playing / willStop, plus `selected` for dormant-on toggles) and an `inert` hint for units that cannot sound now.
- Song load is all-or-nothing. A drycell load whose slug differs from the deck's current song is a full reset (`resetDeck`): audio unloaded and reloaded (stale load resolves ignored via `loadSeq`), triggers/scenes/knobs/transitions cleared, `loaded` false. A load with the same slug is a metadata re-apply (live edits keep performer state and audio). The `Deck` component is keyed by drycell slug so its local knob state resets with the song.
- A loaded deck is fully live: on every load (new song and re-apply) the runtime tempo is applied (`setTargetTempo(clock.tempo)`), then static effect values, then macro knob positions (mapped params are knob-owned), then active loop regions are updated (`updateRegion`). `setTransportTempo` while stopped and a deck joining a running transport also apply the current tempo and macro positions.
- Loops are overlapping copies, not `AudioBufferSourceNode.loop`: each copy plays body `[start, start+length)` then tail `[start+length, start+length+tail)`, and the next copy starts at the loop point. Envelope: 5 ms linear fade-in per copy body; tail fades out at its end (50 ms / 15% / 1 beat by tail length); 15 ms linear stop fade. Solo audition (edit-only) runs one region through the same copy scheduler, immediate and non-quantized.
- Time-stretch: each deck has a source tempo (its audio's bpm, default sidecar) and a target tempo (the global tempo). Copies set `playbackRate = target / source`; buffer offsets use source, wall durations use target. The single-deck page sets target = source (native tempo).
- Phrase: `phraseBeats(d, limits)` = clamp(longest loop `length`, min, max); limits come from `/api/config` (`phrase: { min, max }`, defaults 4/32).
- `DeckAudio` (per-deck engine):
  - `load(url)` decodes the buffer and computes `peaks` (2000 columns, max absolute value per column) for the waveform.
  - Effect units are persistent per-category buses, one unit per category (identity `category:<name>`), built eagerly in `applyFx` at load — independent of whether any loop is playing. Each unit is a linear chain: level (fader × ±24 dB gain), filter (Biquad wet/dry crossfade; `off` bypass), delay (parallel wet-send with prefilter → DelayNode/feedback loop → wet), reverb (parallel wet-send with prefilter → convolution IR bank with two crossfaded ConvolverNodes → wet; Freeverb module remains alternate engine). Categories without a unit route to `masterGain`.
  - Loop copies and one-shots connect their gain to their category's bus input; `updateRegion(region)` updates an active loop's region data and re-routes it when the category changes. Loop and one-shot lifetime never touches effect nodes.
  - `applyFx(effects)` compares a topology signature (unit targets and enabled effect kinds) with the last one. Topology change builds the replacement bus graph first (make-before-break), reconnects playing copies, then retires the old buses via `retireBranch` (output gain ramped to silence over `BUS_SWAP_FADE_SEC`, disconnected after the ramp). Param-only changes never rebuild.
  - Defaults live in `src/shared/effects.ts`: API canonicalization, engine fallbacks, FX editor and macro presets all read the same definitions. Sparse yml blocks resolve defaults identically in engine and editor; empty kind blocks (`delay: {}`) mean enabled at defaults.
  - `setFxParamByTarget(target, kind, param, value, at?)` applies live to the bus unit, with or without loops playing; `at` schedules on the audio clock. Nested prefilter params use the `filter.<param>` path (e.g. `delay.filter.cutoff`). The controller's `moveKnob`/`applyMacros(deck, at?)` maps macros through segment, range and curve (`mapKnob`: `curve` is -10..+10, mapped as `t^(10^(-curve/10))` — 0 linear, negative slow→fast, positive fast→slow; clamps outside the segment) onto these targets.
  - The controller's `setDeckMacros(deck, macros)` applies targeted macro-definition updates: updates `deck.macros`, reconciles `deck.knob` (keeps live positions, adds new slugs at default, drops removed slugs), and skips audio work when only `default` values changed. Mapping or slug changes (including `disabled`) re-apply static effects then macros, restoring static values for removed/disabled mappings without reloading the drycell; `applyMacros` skips disabled mappings.
- Macros are direct manipulation mappings, one mapping per effect param across all macros (`canonicalize` drops duplicate targets). Live macro positions are observable in `EngineState.macroKnobs[deckId]`: `moveKnob` publishes a lightweight macro-position-only store update (no deck snapshot rebuild) in addition to `loadDeck`/`resetDeck`/`setDeckMacros`. FxEditor subscribes per deck and computes mapped effective values/inverse redirect from shared math helpers; mapping range `disabled`/pending changes apply atomically through DrycellPage draft updates.
  - All AudioParam writes go through `setParamAt` (`cancelScheduledValues` + `setValueAtTime`); direct `.value =` writes are ignored once a param has automation events. Tempo-dependent params (delay `time`) are re-derived by `setTargetTempo(bpm, at)`; the controller passes the phrase boundary time (with `applyMacros(deck, boundaryTime)`), so the retime lands at the boundary. Future tempo ramps add ramp variants to the same helper.
  - Per-region gain: -6 dB (`REGION_GAIN`). Immediate stop/dispose ramps out over 15 ms, leaves tails ringing; `dispose` cuts sources, drops buses and disconnects `masterGain`.
- Scene helpers: `sceneGroups(d)` derives scene groups from enabled loop regions only (categories sharing a scene value collapse transitively, scenes in file order); `sceneSelection(d, selected)` picks the selected scene per scene group with first-scene fallback; `defaultSelection(d)` returns first scene per scene group; `scenesToPlay(d, selected)` filters loops: un-scened always, scened when matching their scene group's selection.

## Realtime scheduling

Principles for the audio engine's timing and triggering, learned building this. They govern future work too (Ableton Link, MIDI, playheads, multi-deck).

- **Commit before you render.** A transition (start/stop/tempo) is a single decision with a deadline: it must be applied before its audio enters the lookahead horizon — the point where a boundary copy is first scheduled. It is also applied no earlier than the request, so changes before the boundary overwrite the *requested* state instead of needing undo. The commit point sits between those two, as late as possible without letting the render outrun the decision.
- **Functional core, imperative shell.** Pure scheduling decisions (which copies to schedule, which to stop, boundary math) live in pure modules with no clock reads and no Web Audio — `transport.ts`, `loopScheduler.ts`. The imperative shell (`audioEngine.ts`, `deckController.ts`) applies those decisions to real nodes and state. Tests drive the core headlessly under a virtual clock (`test/`).
- **Schedule ahead, don't cancel.** A loop stop marks a `stopAt` boundary; `advanceCopies` refuses to schedule at/after it. Never "schedule copies then cancel them" — that leans on `AudioBufferSourceNode.stop()` semantics and on the order of two code paths. Prefer "don't schedule what you'd have to cancel".
- **Lookahead, not reaction.** The worker tick only decides what to queue; audio is placed at exact `AudioContext.currentTime` within a horizon (tick interval + margin). A transition or copy is scheduled before its time, never after it has passed.
- **Commit the stop at its render deadline.** When a stop is requested and the boundary is already inside the lookahead horizon, the region's `stopAt` is set and its already-scheduled boundary copy is muted immediately (`reconcileEarlyStops` → `markStop`); otherwise the stop stays deferred to the boundary tick. Inside the horizon a boundary copy may already be rendered, and a late commit can't un-sound it; outside it, deferring keeps the decision reversible (a re-trigger needs no undo) and `stopAt` is recomputed at tick time so a tempo re-anchor can't stale it. A still-future stop is undone by `resume` when a later action re-includes the region.
- **Tempo changes are two-phase, like transitions.** A pending tempo change schedules the *audio* ahead (re-tempo at the exact boundary time: old copies fade at the boundary, fresh copies with the new tempo/durations start at it) the moment the boundary enters the lookahead window; the clock re-anchor (`anchorTime = boundaryTime, beat0 = boundaryBeat` — beat preserved) happens only once the boundary passes. Re-anchoring after the fact is safe: it maps beat→time identically for everything past the boundary. Never apply a tempo change reactively on the tick that notices the boundary — that restarts loops from a past time.
- **Beats are the grid, wall time is the apply.** Phrase boundaries and trigger boundaries are beat values (tempo-independent grid); but once a transition is scheduled, its state apply (`playing := triggered`) is keyed on wall-clock time (`applyAt = boundaryTime`), not beats — a tempo re-anchor remaps beat→time and would apply a beat-keyed transition at the wrong moment.
- **One grid, widely spaced boundaries.** Every boundary (tempo, source tempo, trigger transitions) lands on the same phrase grid, and consecutive boundaries are ≥ phrase apart — far beyond the lookahead horizon. Consequences to preserve: a pending stop always applies before a later tempo boundary enters the horizon, and a transition scheduled within the horizon cannot straddle a re-anchor at a *different* boundary. `retempo` still refuses to resurrect loops with a stop marked (`stopAt`) as an invariant.
- **Two clocks.** The JS tick (worker `setInterval`) and the audio clock (`ctx.currentTime`) are distinct. The tick may jitter; audio does not — a late tick is absorbed by the lookahead, never by shifting audio.
- **Capture the boundary at request time.** A 200 ms tick overshoots a phrase boundary; recomputing `nextBoundary(beat)` each tick skips it. Store the pending boundary when the trigger is requested (`pendingBoundary`), then apply when `beat` reaches it.
- **Trigger hierarchy.** Deck > scene > category > part. A subordinate trigger schedules a transition only while its parent is wanted-playing (`selectScene` gates on `deck.deckTriggered`); a region sounds iff deck playing ∧ category triggered ∧ part triggered ∧ (un-scened ∨ its group's selected scene matches) — `regionsToPlay` is the single pure filter. Category/part toggles are checkboxes (dormant mute-map edits while stopped, quantized while playing); `soundingUnits` derives the scene-filtered sounding sets that back `playing` in the snapshot.
- **Derived state lives in the engine.** Deck, scene, category and part visual state (`playing` / `willPlay` / `willStop` / `selected` / `idle`, plus the `inert` hint) is computed once in `buildDeckState` and exposed pre-computed; the UI maps it to styles and never re-derives from primitive flags.
- **One source per copy.** `AudioBufferSourceNode` plays once; every loop iteration is a fresh node (never `loop = true`). `stop()` is last-call-wins and a stop before start means the source never plays — don't use these for control flow.
- **Inject time for determinism.** The engine reads time via an injectable `now()` and `ctx`, so tests advance a virtual clock and assert the exact event sequence.

## Smart add (`segment.ts`)

`detectNextOnset(data, sampleRate, bpm, firstBeatSec, fromSec)` and `nextOnsetBeat(url, bpm, firstBeatSec, fromSec)`:

- RMS over 1024-sample frames; threshold `max(maxRms * 0.01, 1e-4)`; skips the sound before the first silence gap and the gap itself, then returns the first onset beat (2 dp). Null when the remainder is silent.
- `fromSec` offsets the analysis (end of the last region, or 0 when empty).
- `snapToBar(beat)` rounds to the nearest 4-beat bar. Add region snaps the onset (or the last region's end when null) and appends a region copying everything from the last row except `id` and `start` (type, category, length, tail, scene, label; first region uses defaults); nothing is written until Save.

## UI

- Routes (`ApiApp`): `/` index table; `/drycells/:id` song page; `/drycells/:id/edit` edit mode (`DrycellPage` checks `location.pathname`); `/config` category config page (`ConfigPage`). Nav: icon-only top bar, home + decks left, config (gear) right.
- IndexPage: icon column headers (title, tempo, key, yml, rating, style tags), click-to-sort, 5-star cells, yml check/cross, tag cloud filter at bottom; the title is a `<Link>` and the row click navigates the same URL (cmd/ctrl-click new tab, shift-click new window); react-query key `['drycells']`.
- DrycellPage: react-query key `['drycell', id]`; edit mode holds one working copy (`draft: Drycell | null`, structured-cloned on entering edit, nulled on exit) — view mode reads `data` directly, the draft is never a display source; `liveDrycell = draft ?? data` feeds the deck; Save PUTs the draft and invalidates; leaving edit kills any soloed region playback. The meta line holds title, bpm/key, rating (interactive in edit, static in view), tags (TagField in edit, static pills in view). The Edit button is a route link when not editing; in edit mode it is the soft done action. Edit mode is a clean deck: the controller is recreated on entering and leaving edit (the old one is disposed, stopping audio); Play remains available in edit. Draft changes generally re-dispatch `loadDeckDrycell`; macro changes are excluded from that effect and dispatched separately as `setDeckMacros`, so macro knob interaction does not reload the drycell. Edit-session `lastTouchedTarget` (reset on drycell/mode change) feeds Add macro/mapping defaults; combined draft patches keep category rewrites and disable-freezing atomic across effects+macros.
- Deck: targeted props (`regions`, `bpm`, `firstBeatSec`, `macros`) rather than the whole drycell. `DeckWaveform` owns the canvas ref/draw/resize effect and region overlay; its draw effect depends only on drawn inputs (`loaded`, `regions`, `bpm`, `firstBeatSec`, `categoryConfig`, `controller`), so unrelated edits do not redraw the waveform. `DeckMacros` owns the local macro knob positions and dispatches `moveDeckMacroKnob` itself, so knob drags rerender only the macro row. `showMacros` (default true) hides the deck macro row in edit mode; the macro editor is the single macro control there. Rest of deck: canvas waveform with gaps muted and peaks coloured per region category (disabled regions pale grey); bar gridlines; region overlay buttons (click plays or toggles, label bottom-left, speaker icon when playing); Play button (lit when playing, disabled when there is no playable loop); segmented scene pill radios per derived scene group inline with Play, outer-corner rounding only, group label always shown (`~` as `other`), single-scene groups shown as plain text; trigger grid under the transport row (table columns: category toggles + part pills with scene sub-captions — single-scene parts and single-part categories are disabled pills, inert units dim); macro knobs right-aligned in the transport row (with the two-deck level knob). Waveform region click solos only in edit mode. Decoding happens on load; draws after mount, on resize and on drawn-input changes; edits apply live.
- Knob: flat SVG rotary — one surface circle with a thin border and an ink dot marking position; no % ring or needle. Fixed box: width is the dial `size`; caption content never widens it (long labels clip; space+unit use 60% font). Caption spans the full knob box; the value edit input overlays the caption at full box width, so editing never changes the footprint. Vertical drag (Shift for fine), wheel, arrow keys, Home/End, double-click resets to default; optional `log` mapping, `unit`, `decimals`, `size`, `format`, and `mode: 'value'` (the caption is the formatted value itself — used for the global tempo readout); `role="slider"`. `onChange` fires live on every move/step; optional `onChangeEnd` fires once when an interaction finishes. A transient local drag value keeps pointer moves from rerendering the parent.
- RegionEditor: grid table where header and rows share one `grid-template-columns`; tokens `--re-inset`, `--re-stepper`, `--re-gap` on `.RegionEditor`; headings align with cell content, the length heading offset is derived from stepper, gap and inset. Columns: play, disable, id, type, category, start (arrows step 4 beats), length (stepper doubles/halves), scene (combobox of existing scenes), label, delete. Rows tinted by category; disabled rows pale grey. Actions: Add region (below the rows), Save (unsaved marker).
- FxEditor: flat list of effect units, each coloured by its target category; changing a unit's category rewrites every macro target prefix `category:<old>.` → `category:<new>.` atomically with the effects draft; target select offers the unit's own category plus unused ones (one unit per category); Add effect picks the next free category used by regions (else any free category) and is disabled when none is free. Effect blocks stack in canonical order level → filter → delay → reverb. Shared `PillToggle` enables level/delay/reverb (`[ level ]`); shared `PillRadio` is the filter enable control (`[ lo | band | hi | off ] filter`, `off` removes the block) and is reused for nested delay/reverb prefilters. Params render from shared definitions in display order, wet last for delay/reverb (mix last for filter); knob size is 48px for tweakable 1 and ~90% (43px) for 2/3 with scaled captions and bottoms aligned; nested prefilter controls are small and hidden while the parent effect is off. Edits are sparse: enabling a block writes minimal presence, editing writes only that param. Enabled mapped params render as interactive `MappedParamKnob` (effective value clamped to the spec, one mapped-range arc, label at rest / effective value while adjusting, touch/typed edits inverse-mapped to the owning macro's live position and committed to its default); unmapped params use regular `Knob`/`EnumKnob` and report touches for Add defaults. Disabled mappings leave params static/editable.
- MacroEditor: row of macro knobs driven by live observable positions (with fallback default; slug label + % flash) with Add macro on the right (disabled when no free numeric target exists); each knob has a gear icon that toggles its panel — a slug text field and a mapping table (enabled checkbox, curve, start pos, end pos, target, min, max knobs at 70% size (34px), delete) with Add mapping below. Knob `onChange` auditions live via `moveDeckMacroKnob`; `onChangeEnd` persists the default into the draft once. Open macro's knob/gear tab and panel share a flat blended colour from its enabled mappings' unique target categories (equal weight; exact category colour for one; surface for none). The panel is keyed by the committed slug, with the slug input holding a local draft that commits on blur/Enter and reverts invalid/empty/duplicate input. Targets come from shared definitions ordered by tweakable 1→2→3, unit order level→filter→delay→reverb, top-level before nested prefilter, param display order; prefilter targets list only when prefilter mode != off. Targets already used by any mapping stay in position but render disabled/greyed for other rows; adding never picks a taken target. New mappings use target preset range/curve and segment `[0,1]`; retargeting same param key preserves range/curve/segment, different key takes new preset range/curve and keeps segment (`changeMappingTarget`); tweakable 3 falls back to full range/curve 0. Default Add target chain: last touched free param → top param of last enabled unit → filter cutoff → first free target; disabled when all taken. Disabling a mapping first stamps the currently applied effective value into the static param so audio does not jump; the static knob becomes editable; re-enabling re-overrides it. Disabled rows remain editable and still reserve their target. Deleting a mapping confirms; deleting the last mapping deletes the macro.
- Tag: one tag component + `.Tag` SCSS base for content tags; `variant: display | filter | removable` is behaviour only (standard accent fill; filter off pale-grey → ink hover → accent selected). Size override via `--tag-size` (index cloud sets it per tag count). `TagPills`, `TagField` and the index tag cloud use it.
- Vocabularies (`ConfigPage`): the config defines two allowed-label lists — region categories (colour-grouped; terms live in colour boxes and are dragged between them) and style tags (one group, no colour). Both use `VocabPill` (inline-editable definition chip: `tone: category | tag`; categories neutral + draggable, tag names use the tag colour scheme; remove control is the shared `IconButton`) and `.VocabSuggestion` for unrecognised labels found in sidecars. Definition editing — separate from the content `Tag` component.
- Theme and CSS (`index.scss`, `styles/theme.ts`): beige paper and dark-brown accent as CSS vars and the Mantine theme; category colours come from `/api/config` at runtime, unknown categories use the UI fallback colour via `data/categories.ts`. Global rules: inputs borderless and transparent; sections are controlled semantically per component (`SelectField` takes orthogonal `mode: field | cell` and `align: left | right`, chevron always on the side opposite the text, styling via `.SelectField--*` classes; NumberInputs pass `hideControls`) — no global section show/hide hacks; modals flat.

## Verification

- `npx tsc --noEmit` in `src/api` and `src/ui`.
- `npm run build` in `src/ui`.
- Headless checks for logic: `tsx` scripts against `canonicalize` (collapse, key order, legacy renames), `detectNextOnset` (synthetic gaps), `mapKnob` (macro curve), and `macroMappings.test.ts` (inverse/effective math, default target chain, target uniqueness, category rewrite, retarget preservation, sparse writes, color blend, canonical disabled/duplicate handling).
- `test/effects.test.ts`: shared effect defaults/target order/presets, native effect chain/Freeverb graph params, canonicalization sparse export.
- One-time migration script: `src/api/scripts/migrate-effects.ts` (`npm run migrate:effects` in `src/api`, `--dry-run` first).
- Deterministic scheduler tests: `npm test` in `src/ui` runs the pure loop scheduler (`test/loopScheduler.test.ts`) and the real `DeckAudio` against a fake AudioContext and virtual clock (`test/fakeAudio.ts`) — the engine reads time via injectable `now()`/`ctx`, so tests step it by hand.
- Dev logging: `debugLog` (`src/ui/src/audio/debug.ts`) logs engine events in dev builds only.
- Audio playback, knob feel and pointer interactions need manual browser validation.
