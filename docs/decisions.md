# Decisions

Implementation decision record. Historical, append-only. Superseded entries are marked. Current truth lives in DESIGN.md, docs/data-format.md and docs/architecture.md.

## D1: Metadata format & layout
- YAML, one sidecar per drycell, named `<audio-filename>.drycell.yaml`, sat next to the source file.
- Lenient import / canonical export: load accepts whatever's there; save writes canonical form (version header, quoted strings, stable key order).
- Round-trip safety via `yaml` npm package Document API (preserve comments + key order). Never `parse`→mutate→`stringify`.
- `version` field in every sidecar.

## D2: Runtime / file access
- Local Node server (CrateCaddy pattern). Browser-agnostic: no File System Access API, no Chromium lock-in.
- File layer abstracted behind a small interface so the app can grow into a stronger webapp later.
- Server reads the drycells folder and writes sidecars next to the WAVs.

## D3: Region model
- Time in beats everywhere, including one-shots.
- Each region: `start` (beats) + `length` (beats). No `end`.
- `type: loop | oneshot`: loops stay on the grid; oneshots play once.
- `instrument` closed vocab `drums | bass | lead | chords | fx | hit | sample` (renamed `category`, `fx`→`sfx`; D8, D24).
- `label` free-form, quoted.
- Drycell-level: `bpm`, `key`, `firstBeatSec` (seconds offset of beat 0.0 in the audio; default `0.0`).
- Time map: `seconds = firstBeatSec + start * (60/bpm)`; `duration = length * (60/bpm)`.

## D4: Scene grouping
- `scene: <slug>` optional field on a region.
- Loose/optional: a grouping affordance, not a hard compatibility matrix.
- Absent `scene` → universal, plays with everything.
- Same `scene` slug → the loops group/co-launch together.
- Used only when needed to group part loops.

## D5: Effects chain (per instrument); superseded by D23
- Effects are per instrument, shared by every region of that instrument.
- `instruments.<name>.fx` = map keyed by kind (one of each kind max, no `id`).
- Block order in the map = chain order (linear serial; `yaml` lib preserves key order).
- Reverb/delay are inserts with internal wet/dry (`mix`), not global sends. No modular routing.
- v1 kinds: `delay | reverb | filter`.
- Canonical/default order: `filter ⇒ delay ⇒ reverb`. UI emits this order; YAML block order is authoritative (no UI reorder).
- Later kinds: `chorus | phaser | sat | dist | bitcrush | gater | tremolo` (gater/tremolo = rhythmic or audio-dependent envelope).

## D6: Regions flat (under review: region hierarchy in TODO triage)
- `regions` = flat list in file/timeline order (segmentation ground truth).
- Each region carries `instrument:` to link to the shared instrument fx.
- Group-by-instrument is a UI view/filter, not schema nesting.

## D7: Perform params (song-level macros)
- `perform` = drycell/song-level list of macro knobs (0–1).
- Each: `id`, `name`, `default` (normalized 0–1), `map[]`.
- Each map entry: `target`, `segment` (knob slice), `range` (param value range), `curve`.
- One macro can drive several params across the chain (segmented).
- Curves v1: `linear | exp | log | invert`.
- Superseded by D37: curve names are `lin | exp | log`; `invert` dropped (flip `range` instead).
- Off-segment: target clamps at its segment end value.
- fx are static config only, not individually performable. Perform macros are the only exposed controls.
- Future perform targets include generic deck controls (per-instrument level/mix, tempo), not just `instrument.fx.<kind>.<param>`.

## D8: Instrument vocab (later renamed `category`; D24)
- Rename `fx` instrument type → `sfx` (reserve `fx` for the chain key).
- Provisional vocab: `drums | bass | lead | chords | sfx | hit | sample` (finalise later).

## D9: Initial segmentation (draft markers)
- Deterministic DSP, no ML. Parts always have silence gaps between them.
- Stage 1: silence/energy-gap detection → candidate boundaries.
- Stage 2: bar-grid snap using `bpm` + `firstBeatSec` (parts are integer bars).
- Spectral-flux fallback not needed for v1 (always silence).
- Draft = regions with `start` + `length` (beats) + `type` smart-guessed from length (< 4 beats → `oneshot`, else `loop`). `instrument`/`label`/`scene` left empty.
- No instrument guessing, no `.asd` parsing (Live 12 format unsupported, mixed ages).
- Drafts shown in edit mode; user confirms → writes sidecar. Never auto-write to source.
- Refined: gap threshold 0.9 bar (tempo-relative); detected regions `disabled: true` by default; Detect regions appends from the end of the last region (full pass when empty).
- Superseded by D37: Detect regions removed; smart add (next onset + bar snap) is the only region add.

## D10: API / domain model
- One collection: the drycell. Sidecar metadata *is* the drycell; audio is a representation of it.
- No raw-file endpoints; the server hides paths/filenames/sidecar files behind the object model.
- Endpoints (now under `/api`): `GET /drycells` (index), `GET /drycells/:id` (detail), `PUT /drycells/:id` (update → canonical sidecar), `GET /drycells/:id/audio` (Range-supported bytes).

## D11: Config
- `.env` (gitignored) + `.env.example` (committed). `DRYCELLS_DIR`, `API_PORT`, `UI_PORT`, prod counterparts.

## D12: Nav & player
- Landing = index table → song page per drycell (nav).
- Song page = current state + scaffold/edit + a deck widget: playback + perform controls.
- Deck is a generic reusable component; later multiple decks combine to mix.

## D13: id scheme
- `id` = song slug (e.g. `acoustic-handshake`), stored in the sidecar, editable with care.
- No sidecar → provisional slug from filename title.

## D14: Source of truth
- YAML sidecar is 100% canonical. Filename is just a filename, hints only, used to seed first scaffold.

## D15: Tags
- `tags: []` on drycell, free-form now; controlled "strong-ish" vocab for genre tags later.
- Implement field + display now.

## D16: Ports
- Dev: UI 7614 / API 7615. Prod: UI 8614 / API 8615. Configurable via env. Different first digit from CrateCaddy (5).

## D17: Theme (beige paper + soft C64, flat); palette revised, see DESIGN Theme
- Light beige paper base, soft/pale Commodore 64 palette for accents + instrument lanes.
- Very flat: whitespace hierarchy, no boxes/lines/shadows. Spacing separates; no borders, no drop shadows.
- Fonts + Mantine styling stay CrateCaddy (`system-ui/Avenir`, Mantine 9).
- All colours tokenized (CSS vars + Mantine theme) so the set is trivially re-jiggable later.
- Reference tokens:
  - `--bg #eae3d1` (beige paper), `--surface #f3edde`, `--ink #3b3628`, `--muted #8b8270`, `--accent #6f7fb8`, `--error #c06050`, `--success #7fa06a`.
  - Instrument lanes: drums `#c19a6b`, bass `#7d8cb8`, lead `#c07a6a`, chords `#8fae86`, sfx `#a68bb0`, hit `#b86a5a`, sample `#8fb6b4`.

## D18: Channel vs instrument (fx keying); fx keying superseded by D23
- `region.instrument` = metadata category only (colour + filter clue), not a lane.
- `region.channel` = optional playback lane; one clip per channel at a time.
- fx keyed by channel (`channels[channel].fx`), not instrument.
- Single scope: channel. "Common"/shared fx = a future drycell-level bus (deferred).

## D19: Effective channel
- `region.channel ?? region.id`: a loop is its own channel until grouped.
- Rename: software migrates the fx key; YAML hand-renames must update both.

## D20: Import/export transform (expand/collapse)
- Import = expand: fill implicit channel (`r.channel ?? r.id`); materialise channels (missing = empty/dry).
- Export = collapse: write `channel` iff `channel != region.id`; write a channels entry only if it has fx or group.
- Deterministic + lossless.

## D21: Future: keyed buses (deferred)
- Buses placed anywhere (channel, instrument, drycell). Similar runtime complexity, more flexible, more complex files.

## D22: Scene/group model
- `channel.group` optional; missing → a single shared "default" group.
- A group's scenes are derived (not declared): the distinct `scene` values on regions whose channel is in that group.
- `region.scene` optional; un-scened → universal (the channel's fallback clip).
- Per channel: scened clip matching the selected scene wins → else the un-scened clip → else silent.
- Multiple regions with the same (channel, scene) = a variation set (one plays now; cycle/random later).
- Default selection = first scene per group (first in file/timeline order).

## D23: Effects as independent targeted units (unit shape amended; D25)
- Effects are independent multi-effects boxes, not derived from regions. Fixes the auto-generated-channel bug (R2/R3).
- Each unit: `{ id, target, fx }`. `target` = `instrument:<name>` or `channel:<name>`.
- `fx` = the same chain shape (filter/delay/reverb, enable/disable by presence).
- Region chain = units targeting `instrument:<its instrument>` (list order) → units targeting `channel:<its channel>` (list order).
- Channel-less region → instrument-targeted units only.
- `channels` holds lane metadata only (`group`, future level/mute).
- Perform target = `instrument:<name>.fx.<kind>.<param>` or `channel:<name>.fx.<kind>.<param>`.
- Future: units become more flexible (visual/graphic routing): same box shape, more connection options.

## D24: Rename instrument → category; canonical metadata order
- `region.instrument` → `region.category` (vocab unchanged: drums/bass/lead/chords/sfx/hit/sample).
- Effect target keys: `category:<name>` | `channel:<name>`. Legacy `instrument` accepted on import (lenient).
- Canonical key order on export: required/standard first, optional/custom later:
  - `drycell`: `slug, title, bpm, key, firstBeatSec, tags`
  - `region`: `id, type, start, length, category, channel, scene, label, disabled` (unknown/custom keys preserved, last)
  - effect unit: target (`category` | `channel`), then `filter, delay, reverb`

## D25: Later refinements (implementation pass)
- Effects flattened: no unit `id`, no `fx:` nesting; effect kinds are direct keys beside the target key (`category` | `channel`); empty/untargeted units dropped; legacy `instrument` target accepted on import.
- Chain order canonical: `filter ⇒ delay ⇒ reverb` (UI emits it; YAML order preserved).
- Engine: per-source chain built at play time (category units then channel units); per-region gain −6 dB; 15 ms fade in/out; `masterGain` reaps chains on dispose; tails ring out on stop.
- Detection: 0.9-bar tempo-relative gap; oneshots < 4 beats else bar-snapped loops; drafts `disabled: true`; ripple from last region.
- UI: Edit is a route (`/drycells/:id/edit`); Edit button lit while editing (no "Done"); Play stays Play (lit); clicking the playing region stops it; minimal copy (no count, empty-state lines, status text, section caps); no grey text (muted only for table headings, lowercase); flat solid (no opacity/pastel/borders); dark-brown UI accent; category colours saturated + hue-distributed; filled icon preference parked in TODO.
- Region editor: grid table with shared column template and `--re-inset` / `--re-stepper` / `--re-gap` tokens; headings aligned to cell content.
- Filename hint convention documented in `docs/data-format.md`.

## D26: Remove channel; derive scene scopes
- Regions no longer carry `channel`; the `channels` map is removed; effects target category only.
- `scene` is an optional plain string with no syntax. Un-scened regions always play.
- Scope is derived at play time: categories sharing a scene value collapse into one scope, transitively; disjoint scene values give independent scopes. Never authored, serialized or labelled.
- Each scope has one selected scene (default first in file order); selections combine independently.
- Old `channel` values, `channels` blocks and channel-targeted effect units are ignored on import and dropped on save.
- Deck scene controls are flat lit tag radio buttons.
- Disabled and one-shot regions contribute no scenes; solo region click is edit-mode only.
- Scene controls render as segmented pills per scope inline with Play: outer-corner 4px rounding only, lit accent / dormant surface; scope label on the left only when more than one scope. Play and Edit share the same on/off colouring.
- Superseded by D37: the scene-group label is always shown (single-category groups included).

## D27: Folder category config
- Defaults live in source at `src/api/src/config/drycells.config.yml`; a `drycells.config.yml` in `DRYCELLS_DIR` replaces them entirely (no merge).
- Read fresh per request via `GET /api/config`, so browser reload picks up edits; missing file falls back to built-in defaults.
- All configured categories are available in UI selects in config order; default new region/effect category is first configured.
- Unknown categories found in sidecars stay valid at runtime, appended to options, and use a UI fallback colour as a fix hint (no fallback entry in config).
- `/config` page edits categories and colour assignments and saves the user `drycells.config.yml` via `PUT /api/config`; starts from built-in defaults when no user file exists.
- Category referencing an unknown colour name uses the UI fallback.

## D28: Home metadata, sorting, style tags
- `drycell.rating` (0–5) added to metadata; canonical drycell key order `slug, title, bpm, key, rating, firstBeatSec, tags`.
- Index items add `rating` and `yml` (sidecar exists and has 1+ region).
- Config adds `tags` (known style tags, empty by default); unrecognised sidecar tags stay valid and are offered as suggestions; config page edits known tags and suggests unrecognised ones.
- Edit screen tag field sits right of the deck play row: type-to-select suggestions, pills with X.
- Home list columns are icon headers, sortable by any column; style tag cloud below filters by all selected tags.

## D29: Loop playback model — tail, phrase, transport, triggering
- Region `length` = loop body. New optional `tail` (beats) = ring-out past the loop point (`start + length`); absent = 0; region span = `length + tail`. Loops stop using `AudioBufferSourceNode.loop` because Web Audio skips audio past `loopEnd` on wrap — the tail is the reason.
- Phrase = trigger-quantization grid: longest loop `length` in the drycell, clamped to min 4 beats (1 bar) / max 32 beats (8 bars); overridable per folder in `drycells.config.yml` (`phrase: { min, max }`). A control boundary, not a rendering boundary — never used to slice regions or add fades/restarts.
- Transport = shared tempo clock, one per page (multiple decks in future). Runs while at least one deck is playing; stops when all decks stop; beat 0 anchors at cold start.
- Deck = player unit: playing or paused (main Play button). Play/pause is a deck-level trigger toggle, quantized to the next phrase boundary; cold start (transport stopped) is immediate. No immediate stop this iteration (unmount/dispose stays immediate).
- Trigger model: every triggerable unit (deck, scene, category, part) has two booleans — `triggered` (requested) and `playing` (sounding). Each phrase boundary applies `playing := triggered`. Five derived UI states: idle, willPlay (pulsing, definitely plays at the boundary), playing (lit), willStop (pulsing dim, definitely stops at the boundary), selected (dormant on for toggle units). Untrigger before the boundary cancels silently.
- Transitions are diffs, not restarts: at a boundary only newly-in-scene regions start and newly-out-of-scene regions stop; shared regions keep looping (no re-attack of the drums on a scene change).
- Trigger units are a general abstraction (deck ⊃ scene group/scene ⊃ category ⊃ part); deck, scene, category and part units are all instantiated. Pickup notes, stop-pos and playheads are deferred.

## D30: Audio engine scheduler — lookahead, overlapping copies
- Lookahead scheduler (kytaime-style): worker `setInterval` 200 ms tick, ~100 ms lookahead (schedule to `now + 300 ms`); audio scheduled at exact `AudioContext.currentTime`. Each tick recomputes beat from the clock, so it re-syncs to external tempo and self-corrects drift (the Ableton Link seam).
- Loops are overlapping copies: each copy plays body `[start, start+length)` then tail `[start+length, start+length+tail)`, next copy starts at the loop point. No `AudioBufferSourceNode.loop`.
- Fade envelope: 5 ms linear fade-in on each copy's body (anti-click at re-attack, transient-preserving); tail fades out at its end only, linear — 50 ms if tail < 1 beat, 15% of tail if 1 beat–1 bar, 1 beat if > 1 bar — hardcoded now, per-region authored later; 15 ms linear fade-out for immediate stop/dispose.
- Engineering timing values (tick, lookahead, fade lengths) are hardcoded defaults with env override, not in the drycell config. Domain params (phrase min/max) go in `drycells.config.yml`.

## D31: Engine↔UI contract — Zustand, actions-as-data
- Engine is framework-agnostic and isolated from React: a Zustand vanilla `createStore` holds transport and deck state; React observes through selector subscriptions.
- Commands enter as a typed `EngineAction` discriminated union via `engine.dispatch(action)` (actions-as-data): one choke point, serializable for future worker/MIDI/Link routing, loggable. State out via `getState()`/`subscribe()`; a component re-renders only when its own slice changes.
- Two command classes: discrete triggers (play/scene/stop, quantized) vs live params (perform knobs, immediate). Knobs dispatch on the fast path — drag value stays component-local, the engine sets the `AudioParam` synchronously, knob position never enters the polled snapshot.
- Multiple decks are the target shape (`{ transport, decks[] }`); a single deck is the MVP.

## D32: Rename scene scope → scene group
- The derived grouping of categories that share scene values is now a "scene group" (was "scene scope"); its identifier is `sceneGroupId`. Musically it reads as a group of parts that switch together via scenes. Internal code/markup term; not UI-facing yet.

## D33: Realtime scheduling principles
- Functional core, imperative shell: pure scheduling decisions (`transport.ts`, `loopScheduler.ts`) separated from Web Audio side effects (`audioEngine.ts`). Tests drive the core headlessly.
- Loops stop by marking a `stopAt` boundary; the scheduler never schedules a copy at/after it. No "schedule-then-cancel" — avoids `AudioBufferSourceNode.stop()` semantics and tick-ordering fragility.
- Lookahead scheduling (worker tick + horizon) with a captured `pendingBoundary` per trigger; boundaries apply when the beat reaches them, never recomputed per tick (a tick overshoots and skips them).
- Trigger hierarchy: deck > scene > part; a subordinate trigger gates on the parent's `triggered` state. Derived state (deck and scene `visual`) is computed once in the engine and exposed pre-computed — the UI never re-derives from raw flags.
- Time is injected (`now()`, `ctx`) so scheduling is deterministic and testable under a virtual clock (`src/ui/test/`).

## D34: Two-deck tempo model — global tempo + source tempo (always synced)
- Global tempo = the transport clock tempo (50–200 bpm); the one speed control. Every deck time-stretches to it.
- Per-deck source tempo = the audio's recorded bpm (default sidecar, editable); drives the stretch ratio (`playbackRate = global / source`). Buffer offsets use source; wall durations use global.
- Decks are always synced to the clock. A free-running deck (own speed + sync toggle) would need per-deck grids and a sync state — deliberately avoided.
- Tempo changes (global or source) are quantized like triggers: pending until the next phrase boundary, where the clock re-anchors (beat preserved) and decks re-schedule (`retempo`).
- Link-compatible: the transport clock is the seam; under Ableton Link it is driven externally and the global tempo control reflects Link's tempo. Fully dynamic (ramped/continuous) tempo is deferred — it needs more complex audio processing.

## D35: Part triggering — category/part toggles as a command layer
- A part is a playable loop region (`type != oneshot`, not disabled), grouped by `category`; display label is `region.label ?? id`. Hierarchy: deck → scene group → category → part, plus un-scened categories as their own rows.
- The panel shows all parts of a category, across scenes: commands map independent of scene data — "trigger hats" must exist even when the current scene has no hats. Parts that cannot sound now (scene not selected, category off) are dimmed (`inert`) but still toggleable.
- Toggles are always applicable: dormant while the deck is stopped (mute-map pre-configuration for the standard build-up flow — start with a subset, add parts live), quantized to the phrase boundary while playing.
- On load every category/part is triggered; re-applies reconcile (existing keys keep the performer's choice, new keys default on). `willPlay` shows only when the unit would actually sound at the boundary — a gated part shows `selected` + inert instead.
- Visual states renamed armed→`willPlay`, stopping→`willStop` (they mean "definitely plays/stops at the boundary"). Future: editor-time mapping of which triggers the deck exposes (hardware mapping).
- Part identity (rev 1 play-test): parts are keyed by `label ?? id`, not region id. Regions sharing a label are one musical part across scenes — one toggle gates all of them, the scene selection picks which region sounds. Unlabeled regions are each their own part (label them in the editor to unify).
- Rev 2 (play-test, overrides the D35 "inert parts stay clickable" rule): parts confined to a single scene are not triggers — they render as informational labels and the scene pill is the boss. Clicking such a part while another scene plays only edits a mute map entry that cannot sound, which read as broken. Scene-independent parts (un-scened, or label-spanning) stay clickable; category toggles always work across scenes. Fully synced part+scene clicks (part click also selects its scene) were considered and rejected as too stateful.

## D36: Stop commit point — commit before you render
- A transition (start/stop/tempo) is a single decision with a deadline: apply it before its audio enters the lookahead horizon (where a boundary copy is first scheduled), and no earlier than the request (so changes before the boundary overwrite requested state, never undo). Scheduling ahead and deciding late are the same commitment, not two principles.
- Stop race (play-test): a stop applied only at the boundary tick could land after the boundary copy — already rendered in the lookahead — had started, leaking its transient. Fix: `reconcileEarlyStops` commits the stop immediately (`markStop`: set `stopAt` + mute the boundary copy) only once the boundary is inside the lookahead horizon; outside it the stop stays deferred to the boundary tick (reversible, and `stopAt` is recomputed at tick time so a tempo re-anchor can't stale it). `resume` un-does a still-future stop when a later action re-includes the region.

## D37: UI bugfix batch — editor cleanups, play gates, scene labels, SelectField, curve names, nav
- Remove Detect regions: smart add (next onset after the last region, bar-snapped) is the only region add. `detectRegions`/`draftRegions` removed (supersedes D9). Add buttons (region, effect) sit below their item rows.
- Delay default time 3/16 (`timeBeats: 0.75`) in the editor defaults and engine fallback.
- Play is disabled when there are no playable loops (`type != oneshot`, not disabled) — the exact set Play can sound.
- Scene-group labels are always shown (single-category groups included; `~` → `other`), superseding D26's "only when more than one scope".
- SelectField takes two orthogonal options: `mode: field | cell` (stand-alone form control vs inline grid cell — compact chevron section) and `align: left | right`. The chevron always shows, on the side opposite the text; the input reserves that side via the section padding (Mantine's per-side padding is restored by wrapper `data-with-*-section` selectors; the old input-level selector never applied). Effects target selector is `field`/left. No inline text-align overrides.
- Perform curve names: `lin | exp | log`; `invert` dropped (direction = flipped `range`). No lenient aliases; existing sidecar data migrated (`curve: linear` → `curve: lin`), supersedes D7 curves. *(Curve model superseded by D44: numeric -10..+10, with lin/exp/log as import aliases.)*
- Nav: icon-only top bar — home (`Disc3`) + decks (`Turntable`) left, config (`Settings`) right.
- Perform knobs sit right-aligned in the transport row (with the two-deck level knob), directly under the waveform.

## D38: Slug ownership + full deck reset on song load
- Slug identity: sidecar-authored songs claim their authored slug first, then sidecar-less files (the plain drycell file before its variants); a taken slug is disambiguated with the filename's distinguishing bits (`foundation-slab-drumhits`, `manas-beat`), numbers (`-2`) only as a last resort. Route responses carry the resolved index slug in `drycell.slug` (GET and PUT), so the audio URL derived from it always resolves to the same file. Fixes wrong-audio loads where sidecar-less drumhits/beat files stole a song's slug.
- Loading a different song (drycell slug change) is a full deck reset (`resetDeck`): audio unloaded (`DeckAudio.unload`) and reloaded with a `loadSeq` stale-resolve guard; triggers, scenes, knobs, pending transitions cleared; `Deck` component keyed by slug so local knob state resets; deck picker guards out-of-order `fetchDrycell` responses. Same-slug loads remain metadata re-applies (live edits keep performer state and audio).

## D39: Effect buses, param defaults, deck init
- Effect units are persistent per-category buses, one unit per category, instantiated with the deck in `applyFx` independent of loops. Loop copies and one-shots route into their category's bus (no unit → master). Changing a region's category re-routes live; loop lifetime never touches effect nodes.
- Topology change is make-before-break (`retireBranch`): build the replacement bus graph, rewire copies, ramp the old bus output to 0 over 30 ms, disconnect after the ramp. Param-only changes never rebuild.
- One effect unit per target: import keeps the first unit and warns on duplicates (no merge); editor pickers offer unused categories only; engine identity is the category.
- Defaults: one `FX_DEFAULTS` table in `engine.ts` (editor new-kind values, knob fallbacks, engine fallbacks for partial yml). Deferred yml completion is out of scope.
- Load order invariant: static yml/default values apply, then perform knob positions override mapped params; mapped params stay knob-owned on metadata re-apply. Loaded decks also get the runtime tempo; tempo changes while stopped and a joining deck apply it too.
- AudioParam writes go through `setParamAt` (`cancelScheduledValues` + `setValueAtTime`); tempo-dependent params (delay timeBeats) are re-derived at the boundary time via `setTargetTempo(bpm, at)` + `applyPerform(deck, at)`. Future tempo ramps add ramp variants to the same helper.
- Edit mode is a clean deck: the controller is recreated on entering/leaving edit; Play remains available in edit. Add region copies everything from the last row except id and start (type, category, length, tail, scene, label).
- Effect enable checkbox labels toggle (whole label click target).

## D40: One tag component for content tags
- One `Tag` component + `.Tag` SCSS base for every content tag (index rows, song meta, deck header, edit tag field, index tag cloud). Standard look is the dark token pill (`--accent` fill, `--bg` text); the style guide's plain-text/pale-grey tag schemes were wrong and are corrected.
- Variants are behaviour: `display` (static), `removable` (edit field: X, click removes), `filter` (index cloud: neutral off `--pale-grey`/ink → hover ink → selected accent). Ad-hoc tag classes removed.
- The tag cloud keeps count-based size via the `--tag-size` custom property; every other tag uses the default 0.8em.
- Config page known/unrecognised tag lists are definition editing, not content tags — out of scope, unchanged.

## D41: Config page vocabulary pills (not tags)
- The config page's editable lists (categories, known style tag names) are definition editing, not content tags. Renamed `.CategoryPill`/`.TagPill`/`.CategoryPill-input`/`.TagSuggestion`/`.ConfigTags*` to `.VocabPill` (+ `--drag` for draggable categories), `.VocabPill-input`, `.VocabSuggestion`, `.ConfigVocab*`. Same look and behaviour as before.

## D42: Vocabulary semantics — categories and style tags
- The config defines two vocabularies (lists of allowed labels): region categories (colour-grouped, terms live in colour boxes and are dragged between them) and style tags (one group, no colour). Both share one definition chip, `VocabPill` (inline-editable input + remove), and `VocabSuggestion` for unrecognised labels found in sidecars.
- Category terms stay neutral surface pills (their group carries the colour); style tag terms use the content-tag colour scheme (`VocabPill--tag`: accent fill, page text). Visual distinction from the song tag editor is the inline-editable definition field vs the selectable content chip.
- Content tags remain the `Tag` component (`display | filter | removable`).

## D43: Tag cloud filter uses the standard tag fill
- Index tag cloud filters share the standard dark tag fill (accent bg, page text) — same colours as every other tag; selected filters invert (surface fill, ink text), hover accent-ink. D40/D42's neutral pale-grey off state was wrong: it left the cloud looking different from all other tags.

## D44: Perform params → macro controls; numeric curve -10..+10
- Rename `perform` → `macros`, `PerformParam` → `Macro`, `PerformMapEntry` → `MacroMapping`. Per macro: `slug` (was `id`; `name` dropped — slug is the label), `default`, `mappings` (was `map`). Per mapping: `target`, `segment`, `range`, `curve`.
- Lenient import accepts the legacy shape (`perform`, `id`/`name`, `map`) and migrates on export; supersedes D7's field names.
- Curve is now a continuous number `-10..+10` (`t^(10^(-curve/10))`: 0 linear, negative slow→fast, positive fast→slow). `lin`/`exp`/`log` are kept as import aliases only (`lin`→0, `exp`→-3, `log`→+3), superseding D37's curve-name rule (D37 said no lenient aliases; the user asked to keep these three as aliases).
- Macros are edited in a new `MacroEditor` below `FxEditor` in edit mode: a row of knobs (slug label, % value flash) + Add macro; gear icon per knob toggles the slug field and mapping table (curve, start pos, end pos, target, min, max, delete; Add mapping). Add macro targets the last effect param by default; deleting the last mapping deletes the macro (confirmed).
- FX param metadata (labels, ranges, steps, units, macro-targetable params) is extracted to a shared `data/fxParams.ts` table, consumed by both `FxEditor` and `MacroEditor`.
- Note for later: standardise id/slug naming across yml (regions use `id`, drycells and macros use `slug`).

## D45: Macro editor polish — live/persist split, targeted macro sync, Deck boundaries, knob box
- Macro editor knob: `onChange` stays the live audio path (dispatch `moveDeckMacroKnob` on every move, no draft/page update while dragging). `onChangeEnd` persists the macro `default` into the draft once per gesture end (form state for Save, not liveness). Knob keeps a transient local drag value so pointer moves rerender only the knob.
- Targeted engine sync: `setDeckMacros` action updates `deck.macros`, reconciles `deck.knob` and skips audio work for default-only changes; mapping/slug changes re-apply static effects then macros. `DrycellPage`'s `loadDeckDrycell` effect excludes `draft.macros`; macro draft changes use the targeted effect instead of replaying the whole drycell.
- Macro slug editing: `MacroPanel` is keyed by the committed slug; the slug input holds local draft text and commits on blur/Enter (Escape/invalid reverts). No slug/`key` mutation per keystroke.
- Deck boundaries: `Deck` takes targeted props (`regions`, `bpm`, `firstBeatSec`, `macros`) instead of the whole `Drycell`. `DeckWaveform` owns the canvas/draw/resize effect (deps on drawn inputs only); `DeckMacros` owns local knob positions and dispatches `moveDeckMacroKnob`. `showMacros` hides deck macro knobs in edit mode (macro editor is the single macro control there).
- Knob standard box: dial size is the minimum box width; caption and value edit input span the full box width; edit input overlays the caption (no footprint change). Duplicate `.Knob-input` CSS removed.
- Non-macro draft edits (regions, effects and other fields) still use the existing whole-draft `loadDeckDrycell` live-reload path; other editors keep their current props.

## D46: Effects redesign — shared definitions, per-effect modules, Freeverb, pills, macro presets
- Shared `src/shared/effects.ts` is the single source for effect kinds/order (`level → filter → delay → reverb`), param specs/defaults, tweakability, mapping presets and target ordering; API canonicalization and migration use it too (API tsconfig/build paths adjusted for shared compile).
- Effects are implemented as per-effect modules under `src/ui/src/audio/effects/` (`level`, `filter` incl shared prefilter module, `delay`, `reverb`, `freeverb`, `chain`, `params`). Routing: level fader×±24dB pre-effects; filter wet/dry crossfade (`off` bypass); delay/reverb parallel wet-send (`out = in + (in*send → prefilter → effect) * wet`) with prefilter module and Freeverb-style native-node reverb (8 comb/4 allpass per channel, decay→RT60 feedback, character→density/texture).
- Sparse persistence: canonical export preserves only authored params (no default filling), allows empty effect blocks (`delay: {}`), orders present keys canonically; defaults resolve from shared definitions in engine/UI/macro targets. One-time migration script (`src/api/scripts/migrate-effects.ts`) rewrote existing sidecars (`timeBeats→time`, `size→character`, macro targets); old effect keys are unsupported.
- UI: shared `PillToggle` / `PillRadio` components (`src/ui/src/components/`) replace effect checkboxes; filter/prefilter mode pill-radio includes `off` (top-level off removes filter block); configurable knob sizes 46px (tweakable 1) / 32px (70%, tweakable 2/3) with bottoms aligned.
- Macro targets: ordered tweakable 1→2→3, unit type order, top-level before nested prefilter, display order; nested prefilter targets only when prefilter mode != off. Presets: cutoff [200,12000] curve -5; q [0.7,8] curve 0; decay [0.1,20] curve 0; feedback and all 0–1 controls [0,1] curve 0. New mappings use preset range+curve and segment [0,1]; retargeting same param key preserves range/curve/segment, different key takes new preset range+curve and keeps segment; tweakable 3 fallback full range/curve 0. Default Add macro/mapping target = first tweakable-1 target (future: last touched effect param).

## D47: Delay/reverb output param renamed mix → wet
- Delay/reverb top-level output amount is `wet` (prefilter/filter module keeps its wet/dry `mix`); canonical yml keys/order, engine, UI labels, macro target presets and tests updated. One-time migration script renames existing sidecars and macro targets (`delay.mix → delay.wet`, `reverb.mix → reverb.wet`); sidecars migrated.

## D48: Macro-owned effect knobs disabled; reverb level protection
- Effect params targeted by a macro mapping render disabled (no drag/wheel/key/edit) in FxEditor; macro ownership stays per D39/D45 until a fuller mapped-param UX lands.
- Reverb Freeverb output gain is compensated against comb feedback (sqrt(1-g²) relative to reference 0.84) so long decay values do not build up into runaway level; numeric params are clamped to their defined ranges at application time; migration clamps out-of-range macro mapping ranges. `wet` max 1 prevents out-of-spec macro mappings from exploding gain.

## D49: Reverb beef-up / extended diffusion
- Freeverb core extended to 12 damped combs + 6 allpass diffusers per channel (from 8+4), brighter damping (12 kHz dense → 6 kHz sparse) for a more white-noise tail; decay compensation reference raised to 0.98 so 50%+ decay values build into large hall tails instead of being attenuated. Allpass DC gain ~1 kept; damping Q remains -6 dB (stable, no positive feedback).

## D50: Active reverb switched to convolution IR bank
- `src/ui/src/audio/effects/reverb/irBankConvolution.ts`: lazy cached stereo IRs (4 character profiles plate/room/hall/cathedral × decay bands 0.3/1/3/8 s, 8 s cap), normalized dense noise wash with profile pre-delay/damping/attack; two ConvolverNodes with linear 200 ms gain crossfade on band/profile change; ConvolverNode normalize false (manual IR energy normalization).
- `reverb/index.ts` builds IR-bank convolution directly; Freeverb sits alongside as a dormant standalone module, direct-tested only.
- IR bank limits: decay bands quantized, max 8 s; revisit after listening (more bands/FDN/Dattorro if needed).

## D51: Reverb decay range 8 s + internal echo delay above 50%
- Decay param range was 0.1–8 s (default 8 s); superseded by D52 (normalized 0–1).
- Convolution reverb adds an internal 4-beat tempo-synced feedback delay on the wet path: above 50% decay (≈4.05 s), echo gain ramps to 0.8 and feedback to 0.25, extending long-decay tails into a large echoey hall/snare wash; short decays unchanged.

## D52: Reverb decay normalized 0–1 (shown as %)
- `reverb.decay` param is now 0–1 (UI shows 0–100%, default 1/100%) instead of seconds; maps to convolution IR bank (max 8 s) and echo amount above 50%. `decay` preset range `[0,1]`, curve 0.
- Legacy yml decay seconds >1 migrated once to normalized `/8` clamp (`migrate-effects.ts`); Wet Paint 0.1 preserved as 0.1 (~10%). Freeverb alternate engine converts normalized decay ×8 to seconds internally.


## D53: Macro UX — direct manipulation mappings, mapped knobs, category colour link
- Model is direct manipulation (Ableton-style), not modulation: each effect param has at most one mapping across all macros. Canonicalization drops duplicate targets; the mapping target dropdown keeps taken targets in order but renders them muted/disabled; Add macro/mapping never picks a taken target. Disabled mappings still reserve their target until deleted.
- Mappings gain sparse `disabled?: boolean` (canonical mapping key order `target, segment, range, curve, disabled`); `applyMacros` skips disabled mappings and `macrosSig` includes disabled so toggling re-applies static effects then enabled macros. Disabling a mapping first stamps the currently applied macro-effective value into the static effect param (combined draft update) so audio does not jump; the param becomes static/editable, and re-enabling re-overrides it.
- Add target default chain: last touched macro-targetable effect param if free → top param in the last enabled effect unit → filter cutoff → first free target; Add macro and Add mapping share it. Last-touched is tracked in DrycellPage edit session (`FxEditor` reports knob/EnumKnob/prefilter adjustments) and reset on drycell/mode change.
- Enabled mapped effect params render as separate `MappedParamKnob` (shares dial geometry, interaction hook and CSS with `Knob`; regular Knob has no mapped logic): pale-grey body, ink dot, one dim mapped-range arc at dot path, about 2px narrower than the dot (~4.8px at base size) in softened muted grey, live effective value permanently in caption (label in title/aria). Touch/wheel/key/typed edits inverse-map param value to the owning macro position and dispatch live `moveDeckMacroKnob`, committing macro default on gesture end; static yml value is untouched. Macro positions are observable in `EngineState.macroKnobs[deckId]`, published by lightweight updates on `moveKnob` and reconciled on load/reset/setDeckMacros; FxEditor and MacroEditor subscribe so both directions move live.
- Changing an effect unit's category atomically rewrites all macro mapping target prefixes `category:<old>.` → `category:<new>.` preserving kind/param path, segment, range, curve, disabled (`rewriteMacroTargetCategory`, combined draft patch). Region category edits/config renames do not migrate macros.
- Open macro's knob+gear tab and edit panel share one flat fill blended in HSL hue space from unique target categories of its enabled mappings, weighted equally; one category uses its exact configured colour, none uses surface; ink text on fill. Mapping row min/max controls are regular `Knob`s at 70% of full size (34px) with value captions.
- Mapping retarget rule factored into `changeMappingTarget`: same param key preserves range/curve/segment/disabled, different key applies target preset range/curve and keeps segment/disabled. Mapping helpers live in `src/ui/src/data/macroMappings.ts`.


## D54: Fixed knob width, compact units, mapped caption behaviour
- Knob box width is fixed to dial `size` (48px regular): captions never widen it. Overlong labels clip inside the caption; the space + unit in value readouts render at 60% font so wide values (`20.00 kHz`) fit. Applies to `Knob`, `MappedParamKnob` and mapping row range knobs.
- `MappedParamKnob` caption matches regular Knob: param label at rest, effective value flashes while adjusting (label retained in aria/title). The earlier permanently-shown effective value is superseded.
- Cutoff formatting supplies number + dynamic unit separately (`formatCutoff` + `cutoffUnit`) so the kHz/Hz switch uses the compact unit styling.


## D55: Mapped knob dot reflects macro effective value during drag
- `MappedParamKnob` has no local drag value override (`useKnobInteraction` `localDrag: false`): pointer movement sends desired param value through inverse mapping to the macro position, and the dot/readout are always the reflected effective macro value (clamped to the mapped arc/spec). Previously the transient local drag value let the dot follow pointer units outside the mapped range arc until release.


## D56: Deck macro knobs shown in edit as MappedParamKnob; always show %
- Deck macro row is visible in edit mode too: `DrycellPage` passes `macrosMapped={editMode}`; `DeckMacros` renders `MappedParamKnob` in edit (pale body, full 0–100% mapped arc, interactive, still dispatches `moveDeckMacroKnob`) and regular `Knob` in play/deck mode.
- Both deck macro knob variants use persistent `%` captions (`mode="value"`); `MappedParamKnob` now supports `mode: 'label' | 'value'` matching `Knob`.
- `DeckMacros` reads observable `macroKnobs[deckId]` instead of local state, so deck knobs, MacroEditor knobs and mapped effect knobs stay in sync live.


## D57: Deck macro caption stays label-first
- Deck macro knobs keep normal label-at-rest / value-while-adjusting captions (slug label; value formatted as % when shown). D56's permanent-value caption is superseded; `MappedParamKnob` retains the `mode` option but deck knobs use default label mode.


## D58: Mapped range arc drawn as centered circle dash
- The mapped range arc is no longer an SVG arc `path` computed from endpoints/flags; it is a `<circle>` centered on the knob with `r = dotPathR` (derived directly from knob size via `knobGeometry`), drawn with `strokeDasharray` over the 270° sweep and rotated to `START_ANGLE`. This keeps the arc concentric and exact from first mount; the old SVG arc `path` used a large-arc threshold of `span > 0.5` rather than `> 2/3` (180° of the 270° sweep), so spans like the default cutoff preset selected the wrong arc center and looked misaligned until changed. SVGs include explicit `viewBox` sizing for reliable scaling.


## D59: Global beige component fill + coloured box surrounds
- Every UI component defaults to page beige (`--bg`) background and dark ink (`--ink`) text, globally in `index.scss`: Mantine inputs/selects/checkboxes/sections/dropdowns, subtle/transparent Mantine buttons, ActionIcons, plus raw controls (IndexSort, RatingStar, TagField input/options, Knob edit input, IconButton, VocabPill input). Controls are no longer transparent. Filled accent buttons/selected states keep their accent fills.
- Regions: category-coloured rows are flush-stacked (no gaps or per-row radii) with vertical padding so the fill neatly surrounds the beige controls; a single wrapper rounds the whole table's outer corners (top/bottom rows) via 4px radius + overflow hidden; disabled rows remain pale grey.
- Macro editor: panel and tab share 4px-rounded outer corners, uniform tab padding with the gear contained inside, beige controls throughout (slug input, mapping rows, Add mapping), and contrast-safe text on colour: `contrastColor()` (WCAG luminance against theme `--surface` vs `--ink`) drives column headings, open-knob caption, and config colour-box names via `--macro-contrast`.
- Effects unchanged structurally; their beige blocks already match the default component fill.


## D60: Region start/length steppers are single beige roundrects
- Start and length custom stepper groups render one shared beige `--bg` roundrect (4px radius, overflow hidden) with the number input and arrow ActionIcons flush inside; arrow buttons stretch to the field height (length's two arrows split it vertically), no gaps or separate button boxes.


## D61: Standard control fill 70% beige
- Standard component fill is `--control-bg: color-mix(in srgb, var(--bg) 70%, transparent)`. Inputs, selects, dropdowns, checkboxes, subtle/transparent buttons, ActionIcons, raw controls and the region stepper roundrect use it, so coloured boxes (region rows, macro panel/tab, effect unit headers, config colour boxes) show through slightly. Input sections are transparent overlays on the input fill; the combined region stepper wrapper carries the 70% fill with children transparent to avoid double blending. Hover states remain `--surface`.


## D62: All standard controls use ink fg on control fill
- ActionIcons (including the effects unit trashcan) use the same ink `--ink` foreground and `--control-bg` fill as all other controls; the effects delete icon's inherited error colour was removed. Standard/delete icons are no longer coloured by semantic error unless part of a filled confirm action.


## D63: Macro editor tab disclosure + shared table defaults
- Macro editor replaces the gear with a plain filled disclosure triangle (`Play` filled) at the top-left of each macro knob/tab, rotating 90° when open; transparent icon button, no box/border, equal top/left offset from the colour edge, 24px square hit target, ink on closed tabs and contrast-safe ink on open coloured tabs.
- Open macro panel removes its top-left radius while the first macro is open (tab-following corner rounding).
- Region and macro editor tables share global `.DataTable-head`/`.DataTable-row`/`.DataTable-th` defaults and `--table-*` tokens derived from the region table: inset 0.375rem, gap 0.4em, cell-x 0.55em, head-y 0.2em, head-gap 0.35em, row-y 0.4em. Component classes only set grid columns and special cells; macro headings use `--table-head-color: var(--macro-contrast)`.


## D64: Macro panel sits flush under the tab row
- `.MacroEditor-panel` has `margin-top: 0` so the open tab/knob and editor panel are snug; the old vertical connector strip is removed (tab and panel share the fill directly). Tab corner rounding still follows the open position.


## D65: CompactKnob for mapping min/max table cells
- New `CompactKnob`: renders as a beige value field matching table inputs (formatted value/unit, right aligned). Click-drag uses the shared knob interaction hook to adjust the value and overlays a normal-size 48px `Knob` centred on the field (absolute, no layout space, pointer-events none, value caption); double-click enters inline numeric editing (detected on second pointerdown because the shared knob hook preventDefaults pointerdown; Enter commits, Escape/blur cancels). Used for macro mapping min/max cells instead of inline 70% knobs.


## D66: Flush table-head variation for same-background tables
- `.DataTable-head--flush` sets `margin-bottom: 0` and `padding-bottom: 0` for tables whose header and rows share one background box (macro editor inside the coloured panel). Region editor keeps the default `.DataTable-head` bottom gap because its header sits outside the coloured row box.


## D67: Standard knob gap + flush macro tabs
- Global `--knob-gap: 0.675em` matches the large-knob gap in the effects editor; FxEditor `--fx-gap`, `Deck-macros` gaps and macro editor knob rows use it.
- Macro editor tab wrappers sit flush (`gap: 0`) with horizontal padding `calc(var(--knob-gap) / 2)`, so tab boxes touch but knob-dial spacing equals the standard large-knob gap. Add macro button gets half a gap left margin and is bottom-aligned to the knob content (flex-end with the tab vertical padding as bottom margin).


## D68: Macro box colour includes disabled mappings
- MacroEditor's blended colour categories come from every mapping (enabled and disabled); toggling a mapping's enabled checkbox does not change the tab/panel colour. Only removing all mappings falls back to surface.


## D69: Compact left-aligned editor boxes + reorganized macro columns
- Macro mapping table columns: enable, target (~180px), min, max (larger 96px columns, centred CompactKnob fields), curve, start pos, end pos, trash. Slug field width ~180px (11.25rem).
- Region, effect and macro coloured boxes hug content width and align left: `.RegionEditor`/`.FxEditor-unit`/`.MacroEditor`/`.MacroEditor-panel` use `width: fit-content; max-width: 100%`; region label column fixed 140px so rows remain aligned; macro table width max-content.


## D70: Edit-mode deck Play stops row solos
- `DrycellPage.togglePlay` calls `controller.soloStop()` and clears `soloing` before dispatching deck trigger/untrigger, so pressing the deck Play button in edit stops any soloed region-row player first; deck and row playback never overlap.


## D71: Popup menus use solid beige background
- Select/Popover/Combobox/Autocomplete dropdowns and TagField suggestions use solid paler beige `--surface` (same as Play button) + ink so open menus are opaque, legible and visibly distinct from the default `--bg` page.


## D72: New regions leave label and scene blank
- Add region still copies type, category, length and tail from the last row, but label and scene are not copied and default to blank; first region keeps loop defaults. Supersedes D39's copy-all-except-id/start rule for those two fields.


## D73: Popups align flush to the control edge
- SelectField passes `comboboxProps` with `position: bottom-start` (left-aligned fields) or `bottom-end` (right-aligned fields) and `offset: 0`; the scene Autocomplete uses `bottom-start` + `offset: 0`; TagField suggestions sit at `top: 100%` with matching left/right edges. All popups open flush against the control edge rather than centred with a gap.


## D74: Noise-impulse convolution core parked as third option
- Added `reverb/noiseImpulseConvolution.ts`: one `ConvolverNode` with a procedurally generated stereo noise IR (exponential envelope `(1-i/n)^max(decaySeconds,0.3)` over white noise smoothed by a one-pole lowpass `last += 0.25*(noise-last)`), length `clamp(decaySeconds*size+0.5, 0.5, 8)` seconds, regenerated on decay/character changes. Normalized current params map decay 0–1 → 0–8 s and character → `size`.
- Standalone dormant module alongside the active reverb path (not imported by `reverb/index.ts`); direct module tests verify graph, length formula and IR regeneration.


## D75: Technique-based reverb core names
- The three reverb cores are named by technique, not chronology: `ir-bank-convolution` (`reverb/irBankConvolution.ts`, active), `freeverb` (`reverb/freeverb.ts`, dormant standalone), and `noise-impulse-convolution` (`reverb/noiseImpulseConvolution.ts`, dormant standalone). Only the active core is imported by `reverb/index.ts`; dormant modules are compiled/typechecked and direct-tested but not bundled into the app.


## D76: Component library page + two-tone pill fixes
- Component library page at `/components` lists each shared/primitive component under its own `H2` with editable/usable variants (knobs, pills, selects, inputs, checkbox, buttons, icons, rating, tags, tag field, vocab pills); linked as the last item on the Config page.
- TagField input uses the same `--surface` fill as its box (no darker control rectangle).
- VocabPill input and remove IconButton are transparent/inherit fg, giving two-tone pills: dark accent body with page-colour text/x for tag vocabulary, beige body with ink text/x for category vocabulary on colour boxes.


## D77: VocabPill focus outlines the whole control
- `.VocabPill:focus-within` draws the single focus outline around the whole pill; its inner input and remove IconButton suppress their own focus outlines so editing/removing never shows a border around just the text field or icon.
