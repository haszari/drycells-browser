# Todos

Living build tracker. Grouped by user flow/screen first; global + engineering at the end.

## To triage

- Padded landscape groups (auto/default by category) → generative playback mode.
- Region hierarchy — region list in file order is proving wrong; hierarchy + drag & drop to assign regions to channel/group (revisit schema/UI).
- Edit autosave??
- Key & tempo — filename convention: documented / required?

## Index (browse)

- Sort / filter — sort by title/tempo/key; filter by tags once the vocab lands.
- Sidecar indicator + empty states — show which drycells have metadata vs unscaffolded.

## Song view (deck / player)

- Region envelopes — fade in / fade out, including overlap tail (maybe outside region).
- Smooth looping — loop tail can overlap the next cycle.
- Playback + editing coexist — relabel/rename while playing must not stop audio; fx param tweaks update live. Graph-topology changes (add/remove fx, add/remove regions) use an Apply action: pause then regen (no crossfading between graphs).
- Multi-deck mixing — combine decks (future).

## Edit screen

- Region drag on timeline — direct manipulation of start/length.
- Tags editing — free-form now, controlled vocab later.
- Perform params editor — currently config-only (hand-edit YAML); knobs already render + drive fx.
- Category guessing during segmentation (optional).

## Data / format

- Categories — expand the vocab beyond the current 7 (drum types, synth, sub, bass, …).
- Key & tempo — edit in the UI.

## Global (style / frame / nav)

- Filled icon set — preference for filled, not outline icons; may need a new icon set (parked).
- Keyboard shortcuts — play/stop, nav.
- Empty/loading states polish across screens.

## Engineering / build

- Test on a variety of material.
- Production build + serve — API serves the built UI, one process (self-contained webapp).
- `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).

## Non-goals (explicit)

- Filter/effect crossfade between graphs (use pause+regen instead).
