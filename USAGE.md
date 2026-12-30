# Usage

## Index

- Browse drycells: title, tempo, key, yml complete, rating (5 stars), style tags; click column icons to sort; undecodable files are hidden (AIFF is skipped in Chromium; use WAV for maximum compatibility) and duplicate titles get a filename variant suffix.
- Tag cloud at the bottom filters by selected tags (all must match).
- Click a row (or the title link) to open the song page; cmd-click opens it in a new tab.

## Song page

- Waveform coloured per region category; a region's tail shows as a faded continuation of the region colour, and a triangle on the selected region's outline.
- Play plays the enabled loops for the selected scenes, in sync. Click again to stop; the stop lands on the next phrase boundary and the Play button pulses while pending. A cold start (nothing playing) is immediate. Play is disabled when there are no playable loops.
- Scene tag pills switch each derived scene group; changes land on the next phrase boundary — the incoming scene pulses (willPlay), the outgoing one pulses dim (willStop). Scene groups combine independently; each group is labelled on the left. Scene triggers are ignored while a stop is pending.
- The trigger grid under the transport row toggles each category (instrument) and its parts: category pill first, part pills after. Regions sharing a label are one part across scenes — the toggle gates all of them and the scene selection picks which region sounds; unlabeled regions are each their own part. Toggling while stopped pre-configures the mute map (the deck starts with the chosen subset); while playing, changes land on the next phrase boundary. Re-triggering a category with every part off enables one part automatically (the first that can sound in the current scene) so the toggle always does something. Parts that cannot sound in the current scene are dimmed but still toggleable — their scene is not selected, or their category is off.
- Turn macro knobs while playing (applied immediately).
- Edit mode: click stars next to bpm/key to rate (0–5); style tag field on the play row (right-aligned) with suggestions, pills and remove X.
- Pencil icon next to the title enters edit mode (lit while editing); it is a link, so cmd-click opens edit in a new tab. Entering or leaving edit resets the deck (playback stops, clean state).

## Two decks

- `/decks` shows two decks side by side. Each has a drycell picker (disabled while the deck is playing — stop the deck to load; picking a different drycell resets the deck and loads its audio), the standard deck (waveform, Play, scene pills, macro knobs) and a level fader.
- A global tempo control (50–200 bpm) sits above the decks. Both decks time-stretch to it (`playbackRate = global / source`), so they stay in sync on one beat grid.
- Decks share one clock: the first to play anchors beat 0, the second joins at the next phrase boundary; the transport stops when the last deck stops.
- Global tempo changes land on the next phrase boundary, like scene changes.

## Edit page

- Regions table: id, type, category, start, length, tail, scene, label.
- Add region: new region after the last one, at the next onset after it (bar-snapped), copying the last row's type, category, length, tail, scene and label.
- Click a waveform region or its play button to audition it; click again to stop.
- Disable a region: skipped by Play, still auditionable.
- Start: nudge one bar back or forward, or type a beat value.
- Length: double/half stepper, or type a beat value.
- Save: top right, writes the sidecar YAML; Cancel left of Save abandons edits (confirms when dirty).
- Effects: add an effect unit (one per category; the picker offers unused categories); enable level, delay or reverb with their pill toggle, or choose a filter mode with the filter pill radio (off bypasses); nested delay/reverb prefilters use the same filter pill radio; set params with the knobs (tweakable 1 full size, 2/3 small). Param edits are sparse: only changed values are saved.
- Macros: below effects, a row of macro knobs (each shows its slug; % value flashes while turning) with Add macro on the right. Each macro's disclosure triangle (top-left) opens a colored box linking the knob to its slug field and mapping table: enabled checkbox, curve, start pos, end pos, target, min/max compact fields (drag shows a knob; double-click to type), delete; Add mapping adds a row. Each effect param can belong to only one mapping; params already mapped stay in the target list but are greyed/disabled. New macros/mappings default to the last effect param you touched; if none, the top param in the last enabled effect unit; otherwise filter cutoff; otherwise the first free target. Changing target to a different param type applies its preset range/curve, same param type keeps values, segment unchanged; targets are ordered by tweakability then effect order. Disabling a mapping keeps its stored value as the static param value so there is no jump; re-enabling applies the macro again. Changing an effect unit's category rewrites its macro targets to follow the unit. Deck macro knobs show their slug label at rest and `%` value while adjusting, and can be turned in play, decks and edit; in edit they use the mapped-knob look with a full 0–100% arc. Mapped effect knobs show a pale body, dim range arc, and label at rest (effective value flashes while moving); touching them turns the controlling macro. Deleting a mapping confirms; deleting the last one deletes the macro.

Data format: [docs/data-format.md](./docs/data-format.md)

## Config

- Colour boxes give each colour a drop zone; category pills are dragged between boxes or the loose area below; Add category sits below; Save top right.
- Style tags: edit known tags as pills; unrecognised sidecar tags appear below and can be added.
- Save writes `drycells.config.yml` in the drycells folder; starts from built-in defaults when no user file exists.
