# Context — Drycells Player

Product intent, domain model, and design rationale.

[USAGE](./USAGE.md) · [data format](./docs/data-format.md) · [schema example](./docs/schema-example.yaml) · [architecture](./docs/architecture.md) · [decisions](./docs/decisions.md) · [TODO](./TODO.md)

## What it is

A local browser tool for browsing, playing, and annotating **drycells** — one rendered audio file per song with all its parts laid out in sequence:

1. loops — drum layers, basslines, leads, chords, effects — each an integer number of bars, separated by silence
2. a tail of one-shot hits and samples

Drycells are recorded **dry**. Effects are not baked in; they are re-applied at playback from metadata. So the tool is both a loop browser and a re-wetting / performance surface.

It runs entirely on this machine: a small local Node server owns a folder of audio files and their sidecar YAML; the UI is a browser app served by Vite. The folder is configured via `DRYCELLS_DIR` (default `~/Music/Ableton/User Library/Samples/drycells`).

## Vocabulary

| term | meaning |
|---|---|
| **drycell** | one song: its audio file, sidecar, and metadata. The domain object. |
| **sidecar** | `<audio-filename>.drycell.yaml` next to the audio. Holds all metadata; 100% source of truth. |
| **region** | a time slice of the drycell: one loop or one-shot. `start` + `length` in beats. |
| **category** | metadata category: `drums · bass · lead · chords · sfx · hit · sample`. Colour + filter clue, not a lane. |
| **channel** | optional playback lane (voice). One clip per channel at a time; determined by the region itself when unset. |
| **group** | optional grouping on a channel; channels in a group share a scene timeline. Missing → default group. |
| **scene** | optional slug on a region, per group. Un-scened → universal fallback. |
| **effect unit** | independent multi-effects box (filter / delay / reverb), targeted at a category or a channel. |
| **perform param** | song-level macro knob (0–1) driving effect params via segment / range / curve. |
| **deck** | the player widget for a drycell: waveform, transport, scene selectors, perform knobs. |
| **slug** | the drycell's id (`acoustic-handshake`). |

## Playback model

### Timing — beats everywhere
Everything is in **beats**, including one-shots. A region has `start` + `length` (no `end`). The drycell holds `firstBeatSec` (seconds offset of beat 0.0, usually 0):

```
seconds = firstBeatSec + start * (60 / bpm)
```

### Channels — one clip at a time
A channel is a playback lane. **Effective channel** = `region.channel ?? region.id`, so a loop is its own channel until grouped. Within a channel, at most one clip plays.

### Scenes & groups
`channel.group` is optional; missing → one shared default group. A group's scenes are derived from the regions whose channel is in it (distinct `scene` values, in file/timeline order).

Per channel:

1. the scened clip matching the selected scene plays
2. else the un-scened clip (universal fallback) plays
3. else the channel is silent

Scenes selected per group combine independently. Default selection = first scene per group. Two regions with the same (channel, scene) form a variation set — one plays now, cycling/random later.

### Effects — independent targeted units
Effects are **independent effect units**, not derived from regions. Each unit has exactly one target key — `category: <name>` or `channel: <name>` — and any combination of `filter`, `delay`, `reverb` (presence = enabled).

A region's chain = units targeting its **category** (list order) → units targeting its **channel** (list order). Channel-less regions get category units only. Chain order is linear; reverb/delay are inserts with internal wet/dry; canonical order is `filter ⇒ delay ⇒ reverb`.

Effects are **static config** (not individually performable). While playing, parameter edits update the playing chains live; add/remove/retarget rebuilds chains and reconnects the playing sources.

### Perform params — song-level macros
The **only exposed controls** are `perform` macros: knobs (0–1) that map onto effect params (future: generic deck controls like level/mix, tempo). Each map entry owns a `segment` of the knob, driving a `range` with a `curve` (`linear | exp | log | invert`); off-segment, a target clamps at its segment end. A macro's `default` position applies on load; fx params not targeted stay at their static config.

### Transport
`Play` plays the enabled loops for the selected scenes, in sync (lit while playing; click again to stop). Clicking a region plays it solo (loops on `loop` regions); click again to stop. `disabled` regions are skipped by Play but remain auditionable.

## Data & metadata design

- **Sidecar YAML is the single source of truth.** Filenames are only hints (title / bpm / key — convention in [data-format](./docs/data-format.md)); no sidecar → provisional slug and empty state.
- **Lenient import / canonical export** — load accepts whatever's there (including legacy keys); save writes the canonical form: version header, canonical key order, quoting only when required.
- **Canonical key order** (required/standard first, optional/custom last):
  - drycell: `slug, title, bpm, key, firstBeatSec, tags`
  - region: `id, type, start, length, category, channel, scene, label, disabled` (unknown custom keys preserved last)
  - effect unit: target (`category` | `channel`), then `filter, delay, reverb`
- **`channel` collapse** — written iff `channel != region.id`; channels kept only when they carry `group`.
- **Categories** — seven values today: drums, bass, lead, chords, sfx, hit, sample (expand later — TODO).
- **Regions** are flat in file order today. A hierarchy / drag-drop channel-grouping UI is an open direction (TODO triage).
- **`disabled`** — flag on a region; skipped by Play, still auditionable; rendered as a pale grey strip.
- **Portability** — YAML text sidecar next to the audio; no database.

## Segmentation — Detect regions

Deterministic DSP, no ML. Parts always have silence gaps:

1. RMS energy-gap detection → candidate boundaries. Silence of **0.9 bar** (tempo-relative) = a boundary; segments shorter than 0.3 s are dropped.
2. classify + snap: `< 4 beats` → `oneshot` (raw length); otherwise `loop` snapped to the bar grid. Trailing silence trimmed.

`Detect regions` segments from the end of the last region onward (a full pass when empty) and appends the results **disabled**. Nothing is auto-written: the user reviews and edits, then `Save` writes the sidecar. `.asd` parsing is skipped (Live 12 format changed; mixed vintages).

## UI principles

- **Lean, data/content first, icons, minimal copy.** No filler prose, empty-state messages, or busybody status text. Edit UI behind a mode — the Edit button is lit while editing (`/edit` route), same layout as view with edit affordances added.
- **Direct manipulation** — waveform regions are clickable; edit table is the source for region fields (drag on timeline pending).
- **Song page** — waveform coloured per category (region labels bottom-left, speaker icon on the playing region), Play, per-group scene selectors, perform knobs.
- **Edit page** — same deck (live preview) + region grid (id, type, category, channel, start, length, scene, label; play / disable / delete; Detect regions, Add region, Save) + effects editor (target select, filter/delay/reverb rows with knobs).

### Theme — beige paper + C64 primaries, flat

- Light **beige paper** base (`#eae3d1`), surface `#f3edde`, ink `#3b3628`.
- **C64 primaries** for category colours — saturated, hue-distributed: drums orange, bass blue, lead red, chords green, sfx purple, hit cyan, sample yellow.
- **UI accent is a very dark warm brown** (not a category colour, not purple); error = C64 red, success = C64 green.
- **Very flat**: whitespace hierarchy; no boxes, borders, dividers, or shadows; **no opacity/translucency**; **no pastel tints**; **no grey text** — ink everywhere, muted only for table headings (which are lowercase).
- Fonts: `system-ui, Avenir, Helvetica, Arial, sans-serif` (Mantine 9). All colours tokenized (CSS vars + Mantine theme) so the palette is trivially re-jiggable.
- Filled icons preferred over outline (parked — TODO).
