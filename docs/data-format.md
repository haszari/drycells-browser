# Data format

A folder of audio files, one YAML sidecar per drycell.

## Folder
- Configured as `DRYCELLS_DIR` in `.env` (default `~/Music/Ableton/User Library/Samples/drycells`).
- Audio: `.wav`, `.aif`, `.aiff`, `.mp3` — anything the browser decodes. One file per drycell; all parts laid out in sequence.
- Sidecar: `<audio-filename>.drycell.yaml` next to the audio. It is the source of truth.
- The filename is only a hint (title / bpm / key) — used when no sidecar exists yet.
- No sidecar → drycell opens empty; saving writes one.

## Sidecar YAML
- `drycell` — slug, title, bpm, key, firstBeatSec, tags.
- `channels` — optional lane metadata (`group`). One clip sounds per channel.
- `effects` — independent effect units. Each targets a `category: <name>` or `channel: <name>`, and holds any of `filter`, `delay`, `reverb`.
- `regions` — flat list in file order: `id`, `type` (loop | oneshot), `start`, `length` (beats), `category`, `channel`, `scene`, `label`, `disabled`.
- `perform` — song-level macro knobs mapping to effect params.

## Rules
- Time is in **beats** everywhere; `seconds = firstBeatSec + start × 60 / bpm`.
- Scenes are per group; an un-scened region plays in every scene.
- Effects target a category (all regions of that category) then a channel (all regions on that channel), in file order.
- Lenient on import, canonical on export (key order, quoting only when required).

Annotated example: [schema-example.yaml](./schema-example.yaml) · rationale: [../CONTEXT.md](../CONTEXT.md)
