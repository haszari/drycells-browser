# Todos

### Current priorities
- Test & polish macro knobs.

#### macros / perform params polish
- Mapped effect params … can't be adjusted on effect unit (i.e. like ableton)? Or add/mult mode? Show mapped range on knob and disabled? 
- Perform knob on deck vs. macro editor - moving either knob should move other - need bind/observability in code. Or just hide on deck?
- Add button needs to be aligned
- Table width excessively given to target dropdown, more even and/or more compact.
- Reverb … are params mappable? Do we need a nicer reverb?
- Visual / UI needs box to connect table to knob. Note can't use category colour, since knobs can map to multiple categories/intruments. 
- Is gear needed? e.g. just move knob to select one to edit.
- Dropdown for curve since is standard range. Maybe no need for curve, go back to lin exp, visual dropdown might be easier to use.
- Moving knob in editor is slow(er) than in deck?

#### Bugs to triage / prioritise if quick wins


- Macros: presets (e.g. cutoff knob — add from fx end with good defaults, then customise).
- Editor: can't see waveform when editing ~13th region, need to scroll up/down.
- Editor: authoring regions out of order in file (i.e. "fill" gap) is a little confusing. Seems fine but UI was designed with file order in mind.
- Editor: UI edits clobber manual yml edits (done in parallel). Merge?? load => merge => save? Or just document no.
- Engineering: type to select from dropdowns.
- Play: 2+ scenes + same label on category doesn't show scenes in trigger grid. Maybe not essential (scenes above) but inconsistent. e.g. Thicken kick
- Feature: arrange clips/triggers, and/or default load state (i.e. not always all things playing).
- Feature: fill "regions", with basic sequencer config (e.g. trigger at -3 beats every 8 bars).
- Music: Wet Paint wants effects that can target subset of drums. Is this possible in UI, do we want in yml? (hierarchy, fx buses/lanes)
- Music: Wet Paint needs reverb `send` param (not mix) for "rinsier at top" macro knob.
- Music: Shed Out wants pick-up notes for synth.
- Music: It Was Coming On is more complex: needs easier way to trigger combinations - arrange triggers.
- Music: It Was Coming On is more complex: needs exclusive/independent scene option, so can use same names for scenes of different parts e.g. `main` `lite` on bass, synth but can be freely mixed.


## Song / deck

- Waveform view flattened to "loop", somehow combine multiple regions overlapped without mush.
- Playback + editing coexist — rename/relabel while playing must not stop audio; fx param tweaks update live; topology changes rebuild chains and reconnect (verify no glitches).
- Simple mix controls - part levels.
- MIDI control of macro controls.
- Faders pre-effects. Maybe via buses for effects vs. main loop.

## Edit screen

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

## Global / general

- Filled icon set — preference for filled, not outline icons; may need a new icon set.
- Keyboard shortcuts — decks, edit, nav.
- Empty/loading states polish across screens.

## Playback / audio engine / performance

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
- Docs - document all yml fields meaningfully, with full example. Fence non-domain stuff like `version` in footer/bottom. 
- Docs - document workflow in simple terms; wave file => edit => play/part trigger => mix/jam. `scene` is confusing (I forgot). TLDR set scene when multiple alternate regions of same category that aren't supposed to play together, e.g. `beat1` `beat2`.
- Responsive layout - reasonable on wide range of sizes.
- Touch friendly - large/reasonable hit targets.

## Big picture, wild, long term, aspirational

- Ableton 13 js plugin to load drycell meta => channel with drum rack, samplers, effects. (good test for routing model being "standard")
- Cover art image per drycell, harvest "theme colours" for trigger buttons (UI and hardware).
- Native macOS app in Swift + cpp / audio processing best practice core (JUCE?).
- Plugin - use this inside DAW.