# Drycells Player — usage

## Index
- Browse the drycells: title, tempo, key, tags.
- Click a row to open the song page.

## Song page
- See the waveform, coloured per region category.
- Click a region to loop it on its own; click again to stop.
- Play — plays the enabled loops for the selected scenes, in sync. Click again to stop.
- Pick a scene per group — groups combine independently.
- Turn the perform knobs while playing.
- Edit — switch to the edit page (lit while editing).

## Edit page
- Regions table — id, type, category, channel, start, length, scene, label.
- Detect regions — auto-segments the audio: from the last region onward, or from the start when empty. Added disabled.
- Add region — new loop appended after the last region.
- Play a region to audition it; click again to stop.
- Disable a region — skipped by Play, still auditionable.
- Start — nudge ±1 bar or type a beat value.
- Length — double/half stepper or type a beat value.
- Save — writes the sidecar YAML. Leaving with unsaved changes asks to discard.
- Effects — add an effect unit, pick its target (category or channel), enable filter / delay / reverb and set params with the knobs.

Data format: [docs/data-format.md](./docs/data-format.md)
