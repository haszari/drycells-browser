# Todos

Living build tracker. Roughly by priority.

## Playback

- [ ] **Scene-aware playback** — pick a scene → its slugged loops + universal loops; exclude other scenes. Default "everything" scene = current play-all behavior.
- [ ] **Playback + editing coexist** — relabel/rename while playing must not stop audio; fx *param* tweaks update live. Graph-*topology* changes (add/remove fx, add/remove regions) use an **Apply** action: nice pause then regen graph (no crossfading between graphs).

## UI

- [ ] **Region drag on timeline** — direct manipulation of start/length (brief wanted this).
- [ ] **Tags editing** in UI — free-form now, controlled vocab later.
- [ ] **Perform params editor** — currently config-only (hand-edit YAML); knobs already render + drive fx.
- [ ] **Keyboard shortcuts** — play/stop, nav.

## Build / deploy

- [ ] **Production build + serve** — API serves the built UI, one process (self-contained webapp).
- [ ] **Multi-deck mixing** — combine decks (future).

## Deferred / optional

- [ ] `.asd` (Ableton) parsing as a segmentation hint (Live 12 format unsupported by known libs; mixed ages).
- [ ] Instrument guessing during segmentation.
- [ ] Filter/effect crossfade between graphs (explicitly out of scope per steer).
