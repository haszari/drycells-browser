# Todos

Living build tracker. Grouped by user flow/screen first; global + engineering at the end.

## To triage

- Padded landscape groups (auto/default by category) → generative playback mode.
- Region hierarchy — region list in file order is proving wrong; hierarchy + drag & drop to assign regions to channel/group (revisit schema/UI).
- Edit autosave??

## List / index 

- Sort by title/tempo/key.
- Metadata: released, yml "complete", rating, genre tags. 
- Filter/sort by metadata.

## Song / deck 

- Region envelopes — fade in / fade out, including overlap tail (maybe outside region).
- Smooth looping — loop tail can overlap the next cycle.
- Playback + editing coexist — relabel/rename while playing must not stop audio; fx param tweaks update live. Graph-topology changes (add/remove fx, add/remove regions) use an Apply action: pause then regen (no crossfading between graphs).
- Multi-deck mixing — combine decks (future).
- Simple mix controls - part levels.
- Shared send effects - send effects on bus, send stab button(s) configurable per drycell. (Or within drycell but common mix bus)
- MIDI control of performance params.

## Edit screen

- Key & tempo — editable in UI, so not 100% reliant on convention
- Tags - styles e.g. ambient | techno, fixed list.
- Perform params editor — currently config-only (hand-edit YAML); knobs already render + drive fx.
- Category guessing during segmentation (optional).

## Global

- Filled icon set — preference for filled, not outline icons; may need a new icon set (parked).
- Keyboard shortcuts — play/stop, nav.
- Empty/loading states polish across screens.

## Playback / audio engine / performance
- Ableton Link sync.
- Multichannel hardware routing - deck parts (layers) pre-fx, fx bus, for live mixing on USB audio devices.
- MIDI clips.

## Data / format

- Categories — expand the vocab beyond the current 7 (drum types, synth, sub, bass, …).
- Key & tempo — edit in the UI.


## Engineering / build

- Test on a variety of material.
- Production build + serve — API serves the built UI, one process (self-contained webapp).
- `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).
