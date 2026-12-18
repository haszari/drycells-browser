# Data format

A folder of audio files, one YAML sidecar per drycell.

## Folder

- Configured as `DRYCELLS_DIR` in `.env` (default `~/Music/Ableton/User Library/Samples/drycells`).
- Audio: `.wav`, `.aif`, `.aiff`, `.mp3`; anything the browser decodes. One file per drycell with all parts in sequence.
- Sidecar: `<audio-filename>.drycell.yaml` next to the audio. It is the source of truth.
- The filename is only a hint (title, bpm, key), used when no sidecar exists yet.
- No sidecar means the drycell opens empty; saving writes one.

## Filename convention (hints)

- bpm: anywhere in the name as `<number>bpm` (e.g. `126bpm`, `134.69bpm`, `123 bpm`).
- key: the last remaining word, matching `^[A-G](#|b)?(maj|m)?$` case-insensitive (e.g. `Dm`, `F#m`, `G#m`, `Fmaj`, `Am`).
- Descriptors stripped from the title: `drycell` / `drycelll`, `semi drycell`, `drum hits` / `drumhits`, `vocal sample`, `stem`, `samples only`, `beat`.
- title: what remains after stripping.
- Example: `Acoustic Handshake drycell 126bpm Dm.wav` gives title `Acoustic Handshake`, bpm `126`, key `Dm`.
- The sidecar wins whenever it exists; hints only seed an unsaved drycell.

## Sidecar YAML

- `version`: 3.
- `drycell`: slug, title, bpm, key, firstBeatSec, tags.
- `effects`: independent effect units. Each targets a `category: <name>` and holds any of `filter`, `delay`, `reverb`.
- `regions`: flat list in file order: `id`, `type` (loop or oneshot), `start`, `length` (beats), `category`, `scene`, `label`, `disabled`.
- `perform`: song-level macro knobs mapping to effect params.

## Rules

- Time is in beats everywhere: `seconds = firstBeatSec + start * 60 / bpm`.
- Scenes are plain strings; un-scened regions always play.
- Scene scope is derived at play time, never written: categories sharing a scene value collapse into one scope, transitively.
- Categories with disjoint scene values form independent scopes, each with one selected scene (default first in file order).
- Effects target a category (all regions of that category), in list order.
- `disabled: true` regions are skipped by Play but can still be auditioned.
- Old `channel` region values and the `channels` block are ignored on import and dropped on save.
- Lenient on import, canonical on export (quoting only when required).

## Canonical key order (export)

- drycell: `slug, title, bpm, key, firstBeatSec, tags`
- region: `id, type, start, length, category, scene, label, disabled` (unknown custom keys kept last)
- effect unit: `category`, then `filter, delay, reverb`

Annotated example: [schema-example.yaml](./schema-example.yaml)
