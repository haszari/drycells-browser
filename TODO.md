# Todos

### IN PROGRESS / current
- [x] Synched playback & triggering - within deck: start/stop deck, switch scenes on phrase.
- [x] Trigger / untrigger each part individually, incl show hierarchy with scene groups, and hierarchy within drums, synth etc. Consider hardware mapping convention/defaults vs perform buttons (i.e. trigger groups) vs edit/author per region.
- [ ] test these a lot!

#### lil bugs


## To triage


## Song / deck

- Waveform view flattened to "loop", somehow combine multiple regions overlapped without mush.
- Playback + editing coexist — rename/relabel while playing must not stop audio; fx param tweaks update live; topology changes rebuild chains and reconnect (verify no glitches).
- Simple mix controls - part levels.
- MIDI control of performance params.
- Faders pre-effects. Maybe via buses for effects vs. main loop.

## Edit screen

- Region envelopes — fade in / fade out, including overlap tail (maybe outside region).
- Consistent/conventional fx param order, e.g. mix last.
- Pick up notes / loop start/stop not on start/end boundary.
- Region hierarchy — region list in file order is proving wrong; visual hierarchy + drag & drop still useful for e.g. effects.
- Conventional order for part categories (instruments) e.g. drums bass chord lead pad texture.
- Shared send effects - send effects on bus, send stab button(s) configurable per drycell. (Or within drycell but common mix bus)
- Key & tempo — editable in UI, so not 100% reliant on convention
- Play head(s) on waveform (subtle).
- Perform params editor — currently config-only (hand-edit YAML); knobs already render + drive fx.
- Edit autosave??
- Padded landscape groups (auto/default by category) → generative playback mode.
- Category guessing during segmentation (optional, AI).

## Global / general

- Multiple decks - perform with 2+ songs
- Filled icon set — preference for filled, not outline icons; may need a new icon set (parked).
- Keyboard shortcuts — play/stop, nav.
- Empty/loading states polish across screens.

## Playback / audio engine / performance

- Ableton Link sync.
- Multichannel hardware routing - deck parts (layers) pre-fx, fx bus, for live mixing on USB audio devices.
- MIDI clips.

## Engineering / build

- Standard tooling - tslint/eslint etc etc. Dedicated separate PR since will touch many files.
- Basic e2e tests and architecture docs so system is robust to changes.
- Production build + serve — API serves the built UI, one process (self-contained webapp).
- `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).

## Bugs / minor

- Responsive layout - reasonable on wide range of sizes.
- Touch friendly - large/reasonable hit targets.
- Effect config checkbox tiny click target. Clicking label should toggle (general UI principles - label is interactive + largest click target practical).
- Docs - document all yml fields meaningfully, with full example. Fence non-domain stuff like `version` in footer/bottom. 

## Big picture, wild, long term, aspirational

- Ableton 13 js plugin to load drycell meta => channel with drum rack, samplers, effects. (good test for routing model being "standard")
- Native macOS app in Swift + cpp / audio processing best practice core (JUCE?).
- Plugin - use this inside DAW.