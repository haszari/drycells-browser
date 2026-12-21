# Todos

### Current priorities
- Thorough testing - test with a wide range of material and log bugs.
- Polish / bugfix pass.
- Performance params.

### To triage


## Song / deck

- Waveform view flattened to "loop", somehow combine multiple regions overlapped without mush.
- Playback + editing coexist — rename/relabel while playing must not stop audio; fx param tweaks update live; topology changes rebuild chains and reconnect (verify no glitches).
- Simple mix controls - part levels.
- MIDI control of performance params.
- Faders pre-effects. Maybe via buses for effects vs. main loop.

## Edit screen

- Consistent/conventional fx param knob order, e.g. mix last.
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