# Context: Drycells Player

Product intent, domain model and design rationale.

[USAGE](./USAGE.md) · [data format](./docs/data-format.md) · [schema example](./docs/schema-example.yaml) · [architecture](./docs/architecture.md) · [decisions](./docs/decisions.md) · [TODO](./TODO.md)

## What it is

A local browser tool for browsing, playing and annotating drycells. A drycell is one rendered audio file per song with all its parts laid out in sequence:

- loops (drum layers, basslines, leads, chords, effects), each an integer number of bars, separated by silence
- a tail of one-shot hits and samples

Drycells are recorded dry. Effects are not baked in; they are re-applied at playback from metadata. Drycells Player is a loop browser and a re-wetting/performance surface.

Drycells Player runs locally: a Node server owns the audio folder and its sidecar YAML files; the browser UI is served by Vite. The audio folder path comes from `DRYCELLS_DIR` (set in `.env`; default `~/Music/Ableton/User Library/Samples/drycells`).

## Vocabulary

- drycell: one song: its audio file, sidecar and metadata. The domain object.
- sidecar: `<audio-filename>.drycell.yaml` next to the audio. Holds all metadata; source of truth.
- region: a time slice of the drycell: one loop or one-shot. `start` and `length` in beats.
- category: metadata category: drums, bass, lead, chords, sfx, hit, sample. Colour and filter clue, not a lane.
- channel: optional playback lane. One clip per channel at a time; when unset the region is its own channel.
- group: optional grouping on a channel; channels in a group share a scene timeline. Missing means the default group.
- scene: optional slug on a region, per group. Un-scened means universal fallback.
- effect unit: independent multi-effects box (filter, delay, reverb) targeted at a category or a channel.
- perform param: song-level macro knob (0-1) driving effect params via segment, range and curve.
- deck: player widget for a drycell: waveform, transport, scene selectors, perform knobs.
- slug: the drycell id (`acoustic-handshake`).

## Playback model

### Timing

Everything is in beats, including one-shots. A region has `start` and `length` (no `end`). The drycell holds `firstBeatSec` (seconds offset of beat 0.0, usually 0):

```
seconds = firstBeatSec + start * (60 / bpm)
```

### Channels

A channel is a playback lane. Effective channel is `region.channel ?? region.id`, so a loop is its own channel until grouped. Within a channel at most one clip plays.

### Scenes and groups

`channel.group` is optional; missing means one shared default group. A group's scenes are derived from the regions whose channel is in it: distinct `scene` values in file/timeline order.

Per channel:

- the scened clip matching the selected scene plays
- else the un-scened clip (universal fallback) plays
- else the channel is silent

Scenes selected per group combine independently. Default selection is the first scene per group. Two regions with the same (channel, scene) form a variation set: one plays now, cycling/random later.

### Effects

Effects are independent effect units, not derived from regions. Each unit has one target key, `category: <name>` or `channel: <name>`, and any combination of `filter`, `delay`, `reverb` (presence means enabled).

A region's chain is units targeting its category (list order) then units targeting its channel (list order). Channel-less regions get category units only. The chain is linear; reverb and delay are inserts with internal wet/dry; canonical order is filter, delay, reverb.

Effects are static config, not individually performable. While playing, parameter edits update playing chains live; add/remove/retarget rebuilds chains and reconnects the playing sources.

### Perform params

The only exposed controls are `perform` macros: knobs (0-1) mapping onto effect params (future: generic deck controls like level, mix, tempo). Each map entry owns a `segment` of the knob, driving a `range` with a `curve` (`linear | exp | log | invert`); outside its segment a target clamps at the segment end. A macro's `default` position applies on load; effect params not targeted stay at their static config.

### Transport

Play plays the enabled loops for the selected scenes, in sync (lit while playing; click again to stop). Clicking a region plays it solo (looping on `loop` regions); click again to stop. Disabled regions are skipped by Play but remain auditionable.

## Data and metadata

- Sidecar YAML is the source of truth. Filenames are hints only (title, bpm, key; convention in [data-format](./docs/data-format.md)). No sidecar means provisional slug and empty state.
- Lenient import, canonical export: load accepts legacy keys; save writes the canonical form with version header, canonical key order, and quoting only when required.
- Canonical key order, required/standard first, optional/custom last:
  - drycell: `slug, title, bpm, key, firstBeatSec, tags`
  - region: `id, type, start, length, category, channel, scene, label, disabled` (unknown custom keys preserved last)
  - effect unit: target (`category` or `channel`), then `filter, delay, reverb`
- `channel` is written only when it differs from `region.id`; channels entries exist only when they carry `group`.
- Categories today: drums, bass, lead, chords, sfx, hit, sample. Expand later.
- Regions are flat in file order today. Hierarchy and drag-drop channel grouping are open (TODO triage).
- `disabled` on a region: skipped by Play, still auditionable, rendered as a pale grey strip.
- YAML text sidecars sit next to the audio; there is no database.

## Segmentation

Deterministic DSP, no ML. Parts always have silence gaps:

- RMS energy-gap detection finds candidate boundaries. Silence of 0.9 bar (tempo-relative) is a boundary; segments shorter than 0.3 s are dropped.
- classify and snap: under 4 beats is a `oneshot` with raw length; otherwise a `loop` snapped to the bar grid. Trailing silence is trimmed.

Detect regions segments from the end of the last region onward (a full pass when empty) and appends results disabled. Nothing is auto-written: review and edit the regions, then Save writes the sidecar. `.asd` parsing is skipped (Live 12 format changed; mixed vintages).

## UI principles

- Lean, data and content first, icons, minimal copy. No filler prose, empty-state messages or status text. Edit UI is a mode: the Edit button is lit while editing (`/edit` route), same layout as view with edit affordances added.
- Direct manipulation: waveform regions are clickable; the edit table edits region fields (timeline drag pending).
- Song page: waveform coloured per category (region labels bottom-left, speaker icon on the playing region), Play, per-group scene selectors, perform knobs.
- Edit page: same deck (live preview), region grid (id, type, category, channel, start, length, scene, label; play, disable, delete; Detect regions, Add region, Save), effects editor (target select, filter/delay/reverb rows with knobs).

### Theme

- Beige paper base (`#eae3d1`), surface `#f3edde`, ink `#3b3628`.
- C64 primaries for category colours, saturated and hue-distributed: drums orange, bass blue, lead red, chords green, sfx purple, hit cyan, sample yellow.
- UI accent is a very dark warm brown, separate from category colours. Error is C64 red, success C64 green.
- Very flat: whitespace hierarchy; no boxes, borders, dividers or shadows; no opacity or translucency; no pastel tints; no grey text. Ink everywhere, muted only for table headings (which are lowercase).
- Fonts: `system-ui, Avenir, Helvetica, Arial, sans-serif` (Mantine 9). Colours are tokens in CSS vars and the Mantine theme.
- Filled icons preferred over outline (parked in TODO).
