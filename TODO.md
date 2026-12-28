# Todos

### Current priorities
- Test & polish macro knobs.

#### macros / perform params polish
- Default new mapping target to last touched/adjusted effect param (instead of list position / first tweakable-1).

#### Bugs to triage / prioritise if quick wins



## Song / deck

- Play: 2+ scenes + same label on category doesn't show scenes in trigger grid. Maybe not essential (scenes above) but inconsistent. e.g. Thicken kick
- Waveform view flattened to "loop", somehow combine multiple regions overlapped without mush.
- Playback + editing coexist — rename/relabel while playing must not stop audio; fx param tweaks update live; topology changes rebuild chains and reconnect (verify no glitches).
- Simple mix controls - part levels.
- MIDI control of macro controls.
- Faders pre-effects. Maybe via buses for effects vs. main loop.
- Move decks into list view; load button on row, loads into first available stopped deck.

## Edit screen


- Editor: can't see waveform when editing ~13th region, need to scroll up/down.
- Editor: authoring regions out of order in file (i.e. "fill" gap) is a little confusing. Seems fine but UI was designed with file order in mind.
- Editor: UI edits clobber manual yml edits (done in parallel). Merge?? load => merge => save? Or just document no.
- Consistent/conventional fx param knob order, e.g. mix last, main tweak param first. 
- Pick up notes / loop start/stop not on start/end boundary.
- Conventional order for part categories (instruments) e.g. drums bass chord lead pad texture.
- Visual region hierarchy - routing, conventional part order, effects inline (alongside file-based order), likely combine with part trigger customisation (trigger button "mapping").
- Shared send effects - send effects on bus, send stab button(s) configurable per drycell. (Or within drycell but common mix bus)
- Key & tempo — editable in UI, so not 100% reliant on convention
- Play head(s) on waveform (subtle).
- Edit autosave??
- Padded landscape groups (auto/default by category) → generative playback mode.
- Guess category when adding region(s) (optional, AI).
- Region envelopes — customise fade in / fade out.
- Going into or out of edit should preserve trigger etc settings. (?) maybe not, since we want to set defaults, and going in/out should not reset defaults (to whatever was playing).
- Save trigger setup as default/startup state (i.e. not all on).

## Global / general

- Filled icon set — preference for filled, not outline icons; may need a new icon set.
- Keyboard shortcuts — decks, edit, nav.
- Empty/loading states polish across screens.

## Playback / audio engine / performance

- Feature: arrange clips/triggers, and/or default load state (i.e. not always all things playing).
- Feature: fill "regions", with basic sequencer config (e.g. trigger at -3 beats every 8 bars).
- Ableton Link sync.
- Multichannel hardware routing - deck parts (layers) pre-fx, fx bus, for live mixing on USB audio devices.
- MIDI clips/drycell using same playback UI.

## Engineering / build

- Standardise id/slug naming in yml (regions use `id`; drycells and macros use `slug`).
- Standard tooling - tslint/eslint etc etc. Dedicated separate PR since will touch many files.
- Basic e2e tests and architecture docs so system is robust to changes.
- Production build + serve — API serves the built UI, one process (self-contained webapp).
- `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).

## Bugs / minor
- Components: keyboard selection in dropdowns (arrows).
- Components: type to select from dropdowns.
- Docs - document all yml fields meaningfully, with full example. Fence non-domain stuff like `version` in footer/bottom. 
- Docs - document workflow in simple terms; wave file => edit => play/part trigger => mix/jam. `scene` is confusing (I forgot). TLDR set scene when multiple alternate regions of same category that aren't supposed to play together, e.g. `beat1` `beat2`.
- Responsive layout - reasonable on wide range of sizes.
- Touch friendly - large/reasonable hit targets.

## song-specific needs, wants, use cases
- Music: Flying Sauces bass cuts off weirdly when stop. Likely because not 32 long, is too long so cuts off wrong (in middle). Test by bumping up min phrase length (and debug-phrase-o-meter?).
- Music: Wet Paint wants effects that can target subset of drums. Is this possible in UI, do we want in yml? (hierarchy, fx buses/lanes)
- Music: Shed Out wants pick-up notes for synth.
- Music: It Was Coming On is more complex: needs easier way to trigger combinations - arrange triggers.
- Music: It Was Coming On is more complex: needs exclusive/independent scene option, so can use same names for scenes of different parts e.g. `main` `lite` on bass, synth but can be freely mixed.


## Big picture, wild, long term, aspirational

- Ableton 13 js plugin to load drycell meta => channel with drum rack, samplers, effects. (good test for routing model being "standard")
- Cover art image per drycell, harvest "theme colours" for trigger buttons (UI and hardware).
- Native macOS app in Swift + cpp / audio processing best practice core (JUCE?).
- Plugin - use this inside DAW.