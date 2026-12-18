# Todos

Living build tracker. Grouped by user flow/screen first; global + engineering at the end.

## To triage

- Padded landscape groups (auto/default by category) → generative playback mode.
- Region hierarchy — region list in file order is proving wrong; visual hierarchy + drag & drop still useful for e.g. effects.
- Edit autosave??

## Edit screen

- No UI for group? need a way to specify group to control scenes scope (e.g. Like So bass + lead scenes); or scenes should be per-category to start, grouping is optional add-on
- All/more categories
- Key & tempo — editable in UI, so not 100% reliant on convention
- Smart default pos when add new region - silence detect or next to previous
- Smart default category when add region - same as last, canonical part order (drums bass chords lead pad texture)
- Tags - styles e.g. ambient | techno, fixed list.
- Perform params editor — currently config-only (hand-edit YAML); knobs already render + drive fx.
- Category guessing during segmentation (optional).

## List / index

- Sort by title/tempo/key.
- Metadata: released, yml "complete", rating, genre tags.
- Filter/sort by metadata.

## Song / deck

- Category/channel/group scenes - "group" label, e.g. `tops: drone | main | sparse` or `bass: main | lite`
- Playback of individual regions is not needed, it's only for editing. Deck should play back whole drycell, with control of scenes.
- Synched playback & triggering - within deck
- Region envelopes — fade in / fade out, including overlap tail (maybe outside region).
- Smooth looping — loop tail can overlap the next cycle.
- Playback + editing coexist — rename/relabel while playing must not stop audio; fx param tweaks update live; topology changes rebuild chains and reconnect (verify no glitches).
- Simple mix controls - part levels.
- Shared send effects - send effects on bus, send stab button(s) configurable per drycell. (Or within drycell but common mix bus)
- MIDI control of performance params.

## Global

- Filled icon set — preference for filled, not outline icons; may need a new icon set (parked).
- Keyboard shortcuts — play/stop, nav.
- Empty/loading states polish across screens.
- Multiple decks - perform with 2+ songs

## Playback / audio engine / performance

- Ableton Link sync.
- Multichannel hardware routing - deck parts (layers) pre-fx, fx bus, for live mixing on USB audio devices.
- MIDI clips.

## Engineering / build

- Test on a variety of material.
- Production build + serve — API serves the built UI, one process (self-contained webapp).
- `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).
