# Context

Product intent, domain model and design rationale for the app.

[USAGE](./USAGE.md) · [data format](./docs/data-format.md) · [schema example](./docs/schema-example.yaml) · [architecture](./docs/architecture.md) · [decisions](./docs/decisions.md) · [TODO](./TODO.md)

## What it is

A local browser tool for browsing, playing and annotating drycells. A drycell is one rendered audio file per song with all its parts laid out in sequence:

- loops (drum layers, basslines, leads, chords, effects), each an integer number of bars, separated by silence
- a tail of one-shot hits and samples

Drycells are recorded dry. Effects are not baked in; they are re-applied at playback from metadata. The app is a loop browser and a re-wetting/performance surface.

The app runs locally: a Node server owns the audio folder and its sidecar YAML files; the browser UI is served by Vite. The audio folder path comes from `DRYCELLS_DIR` (set in `.env`; default `~/Music/Ableton/User Library/Samples/drycells`).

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

- The YAML sidecar next to each audio file is the source of truth. Filenames are hints only (title, bpm, key). No sidecar means provisional slug and empty drycell.
- Lenient import, canonical export. Field list, key order and collapse rules live in [data-format](./docs/data-format.md).
- Categories today: drums, bass, lead, chords, sfx, hit, sample.
- Regions are flat in file order today. Hierarchy and drag-drop channel grouping are open (TODO triage).
- Audio files and sidecars live together in one folder (`DRYCELLS_DIR`); no database.

## Segmentation

Deterministic DSP, no ML. Parts always have silence gaps: energy-gap detection finds candidate boundaries and a bar-grid snap aligns loops to the tempo. Detect regions continues from the end of the last region and appends results disabled; nothing is auto-written, so regions are reviewed and edited before Save.

Algorithm detail is in [architecture](./docs/architecture.md); how to run it is in [USAGE](./USAGE.md).

## UI principles

- Lean, data and content first, icons, minimal copy. No filler prose, empty-state messages or status text.
- Edit is a mode: the Edit button is lit while editing (`/edit` route), with the same layout as view plus edit affordances.
- Direct manipulation: waveform regions are clickable; the edit table edits region fields (timeline drag pending).
- Per-page actions are documented in [USAGE](./USAGE.md).

### Theme

- Beige paper base (`#eae3d1`), surface `#f3edde`, ink `#3b3628`.
- C64 primaries for category colours, saturated and hue-distributed: drums orange, bass blue, lead red, chords green, sfx purple, hit cyan, sample yellow.
- UI accent is a very dark warm brown, separate from category colours. Error is C64 red, success C64 green.
- Very flat: whitespace hierarchy; no boxes, borders, dividers or shadows; no opacity or translucency; no pastel tints; no grey text. Ink everywhere, muted only for table headings (which are lowercase).
- Fonts: `system-ui, Avenir, Helvetica, Arial, sans-serif` (Mantine 9). Colours are tokens in CSS vars and the Mantine theme.
- Filled icons preferred over outline (parked in TODO).
