# Todos

### Current priorities
- Thorough testing - test with a wide range of material and log bugs.
- Polish / bugfix pass.
- Performance params.

#### Bugs to triage
- Perform params: normalised or true range (confusing with Hz etc).
- Perform params: no need to show knob value (different knob mode). Or maybe not… e.g. Hz fine tuning
- Perform params: knobs should be under waveform e.g. on right.
- Perform params: linear or exponential or lin exp - consistent naming (in yml).
- Perform params: does exp work with flipped Hz ranges, do we need inverted exp? Or curve param? Future control points UI.
- Perform params: "presets" e.g. cutoff knob, add from fx end with good defaults, then customise.
- Play: effects not smooth on loop transitions? Maybe not using single instance of effects i.e. bus, re-instantiate each loop?
- Editor: effects target selector should be left-aligned.
- Editor: effects target selector has chevron. This means we have arbitrary hacks to override Mantine, rather than semantic component modes/types (should be same as others). Chevron is useful here, should probably be left-aligned mode (we need that elsewhere too).
- Editor: Delay default time 3/16.
- Editor: (or effects??) Add new region (same colour diff category), preview edit player has same effect applied?
- Editor: can't see waveform when editing ~13th region, need to scroll up/down.
- Editor: authoring regions out of order in file (i.e. "fill" gap) is a little confusing. Seems fine but UI was designed with file order in mind.
- Editor: UI edits clobber manual yml edits (done in parallel). Merge?? load => merge => save? Or just document no and impl UI for perform (where it hurts)
- Engineering: type to select from dropdowns.
- Play: perform params => fx aren't initialised on load, needs standard init. Need to load then twiddle knob when click play to reset. Can't do before hit play (fx not loaded?).
- Play: 2+ scenes + same label on category doesn't show scenes in trigger grid. Maybe not essential (scenes above) but inconsistent. e.g. Thicken kick
- Play: Single category scenes have no label in scenes view. e.g. Mivova pad
- Play: play button should not be enabled if no yml/regions, or should play file as is. 
- Decks: set tempo, load a deck, it plays song tempo (out of sync). Should apply tempo on load.
- Editor: Add buttons should be below item rows, or should add at top.
- Editor: Remove `Detect regions` feature, smart add is better.
- Global: home + decks on left, gear on right, better icon for each.
- Feature: arrange clips/triggers, and/or default load state (i.e. not always all things playing).
- Feature: fill "regions", with basic sequencer config (e.g. trigger at -3 beats every 8 bars).
- Music: Wet Paint wants effects that can target subset of drums. Is this possible in UI, do we want in yml? (hierarchy, fx buses/lanes)
- Music: Wet Paint needs reverb `send` param (not mix) for "rinsier at top" perform knob.
- Music: Shed Out wants pick-up notes for synth.
- Music: It Was Coming On is more complex: needs easier way to trigger combinations - arrange triggers.
- Music: It Was Coming On is more complex: needs exclusive scene option, so can use same names for scenes of different parts e.g. `main` `lite` on bass, synth but can be freely mixed.


## Song / deck

- Waveform view flattened to "loop", somehow combine multiple regions overlapped without mush.
- Playback + editing coexist — rename/relabel while playing must not stop audio; fx param tweaks update live; topology changes rebuild chains and reconnect (verify no glitches).
- Simple mix controls - part levels.
- MIDI control of performance params.
- Faders pre-effects. Maybe via buses for effects vs. main loop.

## Edit screen

- Consistent/conventional fx param knob order, e.g. mix last, main tweak param first. 
- Pick up notes / loop start/stop not on start/end boundary.
- Conventional order for part categories (instruments) e.g. drums bass chord lead pad texture.
- Visual region hierarchy - routing, conventional part order, effects inline (alongside file-based order), likely combine with part trigger customisation (trigger button "mapping").
- Shared send effects - send effects on bus, send stab button(s) configurable per drycell. (Or within drycell but common mix bus)
- Key & tempo — editable in UI, so not 100% reliant on convention
- Play head(s) on waveform (subtle).
- Perform params editor — currently config-only (hand-edit YAML); knobs already render + drive fx.
- Edit autosave??
- Padded landscape groups (auto/default by category) → generative playback mode.
- Category guessing during segmentation (optional, AI).
- Region envelopes — customise fade in / fade out.

## Global / general

- Filled icon set — preference for filled, not outline icons; may need a new icon set (parked).
- Keyboard shortcuts — play/stop, nav.
- Empty/loading states polish across screens.

## Playback / audio engine / performance

- Ableton Link sync.
- Multichannel hardware routing - deck parts (layers) pre-fx, fx bus, for live mixing on USB audio devices.
- MIDI clips/drycell using same playback UI.

## Engineering / build

- Standard tooling - tslint/eslint etc etc. Dedicated separate PR since will touch many files.
- Basic e2e tests and architecture docs so system is robust to changes.
- Production build + serve — API serves the built UI, one process (self-contained webapp).
- `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).

## Bugs / minor

- List: tags at bottom use random different style/colours/
- Edit: Effect config checkbox tiny click target. Clicking label should toggle (general UI principles - label is interactive + largest click target practical).
- Edit: Effect params don't apply after adding if region is playing (typical scenario). Need to stop/start to adjust effects.
- Edit: going in or out of edit screen should stop? Or … better support for "quick edit" while playing e.g. region rename, change rating/stars?
- Components: keyboard selection in dropdowns (arrows).
- Docs - document all yml fields meaningfully, with full example. Fence non-domain stuff like `version` in footer/bottom. 
- Docs - document workflow in simple terms; wave file => edit => play/part trigger => mix/jam. `scene` is confusing (I forgot). TLDR set scene when multiple alternate regions of same category that aren't supposed to play together, e.g. `beat1` `beat2`.
- Responsive layout - reasonable on wide range of sizes.
- Touch friendly - large/reasonable hit targets.

## Big picture, wild, long term, aspirational

- Ableton 13 js plugin to load drycell meta => channel with drum rack, samplers, effects. (good test for routing model being "standard")
- Cover art image per drycell, harvest "theme colours" for trigger buttons (UI and hardware).
- Native macOS app in Swift + cpp / audio processing best practice core (JUCE?).
- Plugin - use this inside DAW.