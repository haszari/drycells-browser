# Context — Drycells Player

Domain language and design rationale. Written up from the kickoff grill.
Companion docs: [README](./README.md) (brief), [decisions](./docs/decisions.md) (terse log), [plan](./docs/plan.md) (build phases), [schema-example](./docs/schema-example.yaml) (canonical sidecar).

## What a drycell is

A **drycell** is one rendered audio file containing all the parts of a song, laid out in sequence:

1. loops — drum layers, basslines, leads, chords, effects — each an integer number of bars, separated by silence
2. a tail of one-shot hits and samples

It is recorded **dry**. Effects are not baked in; they are re-applied at playback time from metadata. So the tool is both a loop browser and a re-wetting/performance surface.

The files live in `~/Music/Ableton/User Library/Samples/drycells/` (configurable). Filenames already carry `title`, `drycell`, `bpm`, `key` — but the filename is **only a hint**. The sidecar YAML is the single source of truth.

## Vocabulary

| term | meaning |
|---|---|
| **drycell** | one song, one audio file, its metadata sidecar, its audio. The domain object. |
| **sidecar** | `<audio-filename>.drycell.yaml` next to the audio. Holds all metadata. 100% source of truth. |
| **region** | a time slice of the drycell: one part/loop/hit. `start` + `length` in beats. |
| **channel** | playback lane (voice). One clip per channel at a time. Owns the fx chain. Optional — unset → the loop is its own channel. |
| **category** | metadata category: `drums · bass · lead · chords · sfx · hit · sample`. Colour + filter clue, not a lane. |
| **group** | optional grouping of channels that share a scene timeline. Missing → default group. |
| **scene** | optional slug on a region; per-group. Un-scened → universal. |
| **fx** | per-channel effect chain (reverb/delay/filter), linear, each with internal `mix`. |
| **perform param** | song-level macro knob (0–1) that drives fx params via segment/range/curve mapping. |
| **deck** | the generic player widget for a drycell: playback + perform controls. Later, multiple decks mix. |
| **slug** | the drycell's id (`acoustic-handshake`), editable with care. |

## Design rationale

### Metadata format — YAML sidecar
Hand-edited and annotated (comments like "this is the bridge bass"), so YAML beats JSON for ergonomics. Risks (implicit typing, round-trip comment loss, parser variants) are removed by rules:

- **Lenient import / canonical export** — read accepts whatever is there; save always writes the canonical form (version header, quoted strings, stable key order).
- `yaml` npm package **Document API** for round-trip, preserving comments and key order.
- `version` field in every sidecar.

### Architecture — local Node server
Browser-agnostic by choice. File System Access API is Chromium-only; a local server (CrateCaddy pattern) works everywhere and leaves room to grow into a stronger webapp. The server owns the filesystem; the UI talks to a **drycell object model** and never sees paths or filenames.

### Timing — beats everywhere
Drycells are musical loops; everything is in **beats**, including one-shots. A region has `start` + `length` (no `end`). The drycell holds `firstBeatSec` (seconds offset of beat 0.0, usually 0) so beats map to sample time:

```
seconds = firstBeatSec + start * (60/bpm)
```

### Regions — flat, in file order
File/timeline order is the ground truth of a drycell: segmentation emits markers in file order, and the browse view is "what's in this file, in order". Nesting regions under categorys would reorder them away from the file. Grouping-by-category is a UI view, not schema.

### Channels own fx
Effects are a property of the **channel** (voice), shared by every region on that channel. `channels.<name>.fx` is a map keyed by kind — one of each kind max, so the kind *is* the identifier. Block order = chain order (linear serial, no modular routing). Reverb/delay are inserts with internal wet/dry, not global sends. A channel-less region is its own channel (effective channel = `region.channel ?? region.id`), so per-loop fx is the default.

### Perform params — song-level macros
Fx are **static config only** — not individually performable. The fx chain just lists effects with fixed settings. The **only exposed controls** are `perform` macros — knobs (0–1) that map onto fx params (and, in future, generic deck controls: per-category level/mix, tempo). A macro can own a *segment* of the knob and drive a target over a *range* with a *curve* — so one knob can be "filter cutoff for 0–50%, reverb time for 50–100%". Off-segment, a target clamps at its segment end. A perform macro that targets an fx param owns it from load (its `default` position applies); fx params not targeted by any macro stay at their static config.

### Scene — per-group
`scene: <slug>` is optional and per-group. A channel's optional `group` ties it to a set of channels sharing a scene timeline; missing group → a single default group. Per channel: the scened clip matching the selected scene plays → else the un-scened (universal) clip → else silent. Multiple clips with the same (channel, scene) form a variation set (one plays now; cycle/random later).

### Segmentation — minimal DSP
Parts always have silence gaps, so the first pass is deterministic, no ML:

1. silence/energy-gap detection → candidate boundaries
2. bar-grid snap using `bpm` + `firstBeatSec` (parts are integer bars)

Draft output is `start`/`length` only; category/type/label left empty. Drafts are shown in edit mode and only written after the user confirms — never auto-written to source. `.asd` (Ableton) parsing is skipped: Live 12 changed the format and files span mixed ages.

### API — one collection
The drycell is the domain object; the sidecar *is* the drycell and audio is a representation of it. No raw-file endpoints:

```
GET  /drycells           index
GET  /drycells/:id       detail
PUT  /drycells/:id       update → canonical sidecar
GET  /drycells/:id/audio audio bytes (Range-supported)
```

### Theme — beige paper + soft C64, flat
Light beige-paper base, soft/pale Commodore 64 colours for accents and category lanes. Very flat: whitespace hierarchy, no boxes/lines/shadows. Fonts and Mantine styling stay CrateCaddy (`system-ui/Avenir`, Mantine 9). All colours tokenized (CSS vars + Mantine theme) so the set is trivially re-jiggable.

## Schema

Canonical shape — see [schema-example.yaml](./docs/schema-example.yaml) for the full annotated version.

```yaml
version: 3
drycell:
  slug: acoustic-handshake
  title: Acoustic Handshake
  bpm: 126
  key: Dm
  firstBeatSec: 0.0
  tags: []
channels:
  bass:
    group: rhythm
effects:
  - category: drums
    reverb: { mix: 0.30, decay: 2.5, size: 0.70 }
  - channel: bass
    filter: { mode: lowpass, cutoff: 2000, q: 1.0 }
regions:
  - id: bass-verse
    type: loop
    start: 0.0
    length: 16
    category: bass
    channel: bass
    scene: verse
perform:
  - id: tone
    name: Tone
    default: 0.5
    map:
      - target: category:drums.reverb.decay
        segment: [0.0, 0.5]
        range: [0.5, 4.0]
        curve: exp
      - target: channel:bass.filter.cutoff
        segment: [0.5, 1.0]
        range: [200, 12000]
        curve: linear
```
