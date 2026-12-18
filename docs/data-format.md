# Data format

A folder of audio files, one YAML sidecar per drycell.

## Folder
- Configured as `DRYCELLS_DIR` in `.env` (default `~/Music/Ableton/User Library/Samples/drycells`).
- Audio: `.wav`, `.aif`, `.aiff`, `.mp3` — anything the browser decodes. One file per drycell; all parts laid out in sequence.
- Sidecar: `<audio-filename>.drycell.yaml` next to the audio. It is the source of truth.
- The filename is only a hint (title / bpm / key) — used when no sidecar exists yet.
- No sidecar → drycell opens empty; saving writes one.

## Filename convention (hints)
- `bpm` — anywhere in the name: `<number>bpm` (e.g. `126bpm`, `134.69bpm`, `123 bpm`).
- `key` — the last remaining word, matching `^[A-G](#|b)?(maj|m)?$` case-insensitive (e.g. `Dm`, `F#m`, `G#m`, `Fmaj`, `Am`).
- Descriptors stripped from the title: `drycell` / `drycelll`, `semi drycell`, `drum hits` / `drumhits`, `vocal sample`, `stem`, `samples only`, `beat`.
- `title` — what's left after stripping.
- Example: `Acoustic Handshake drycell 126bpm Dm.wav` → title `Acoustic Handshake`, bpm `126`, key `Dm`.
- The sidecar wins whenever it exists — these hints only seed an unsaved drycell.

## Sidecar YAML
- `version` — 3.
- `drycell` — slug, title, bpm, key, firstBeatSec, tags.
- `channels` — optional lane metadata (`group`). One clip sounds per channel.
- `effects` — independent effect units. Each targets a `category: <name>` or `channel: <name>`, and holds any of `filter`, `delay`, `reverb`.
- `regions` — flat list in file order: `id`, `type` (loop | oneshot), `start`, `length` (beats), `category`, `channel`, `scene`, `label`, `disabled`.
- `perform` — song-level macro knobs mapping to effect params.

## Rules
- Time is in **beats** everywhere; `seconds = firstBeatSec + start × 60 / bpm`.
- Scenes are per group; an un-scened region plays in every scene.
- Effects target a category (all regions of that category) then a channel (all regions on that channel), in file order.
- `disabled: true` regions are skipped by Play but can still be auditioned.
- `channel` is omitted when it equals the region's `id`.
- Lenient on import, canonical on export (key order, quoting only when required).

Annotated example: [schema-example.yaml](./schema-example.yaml) · rationale: [../CONTEXT.md](../CONTEXT.md)
