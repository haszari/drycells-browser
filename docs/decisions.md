# Decisions

Settled during kickoff grill. Living log — append, don't rewrite history.

## D1 — Metadata format & layout
- **YAML**, one sidecar per drycell, named `<audio-filename>.drycell.yaml`, sat next to the source file.
- **Lenient import / canonical export**: load accepts whatever's there; save writes canonical form (version header, quoted strings, stable key order).
- Round-trip safety via `yaml` npm package Document API (preserve comments + key order). Never `parse`→mutate→`stringify`.
- `version` field in every sidecar.

## D2 — Runtime / file access
- **Local Node server** (CrateCaddy pattern). Browser-agnostic — no File System Access API, no Chromium lock-in.
- File layer abstracted behind a small interface so the app can grow into a stronger webapp later.
- Server reads the drycells folder and writes sidecars next to the WAVs.

## D3 — Region model
- Time in **beats everywhere**, including one-shots.
- Each region: `start` (beats) + `length` (beats). **No `end`.**
- `type: loop | oneshot` — loops stay on the grid; oneshots play once.
- `instrument` closed vocab `drums | bass | lead | chords | fx | hit | sample` (more later).
- `label` free-form, quoted.
- Drycell-level: `bpm`, `key`, `firstBeatSec` (seconds offset of beat 0.0 in the audio; default `0.0`).
- Time map: `seconds = firstBeatSec + start * (60/bpm)`; `duration = length * (60/bpm)`.

## D4 — Scene grouping
- `scene: <slug>` optional field on a region.
- Loose/optional — a grouping affordance, not a hard compatibility matrix.
- Absent `scene` → universal, plays with everything.
- Same `scene` slug → the loops group/co-launch together.
- Used only when needed to group part loops.

## D5 — Effects chain (per instrument)
- Effects are **per instrument**, shared by every region of that instrument.
- `instruments.<name>.fx` = map keyed by **kind** (one of each kind max — no `id`).
- Block order in the map = chain order (linear serial; `yaml` lib preserves key order).
- Reverb/delay are **inserts** with internal wet/dry (`mix`), not global sends. No modular routing.
- v1 kinds: `delay | reverb | filter`.
- Later kinds: `chorus | phaser | sat | dist | bitcrush | gater | tremolo` (gater/tremolo = rhythmic or audio-dependent envelope).

## D6 — Regions flat
- `regions` = flat list in **file/timeline order** (segmentation ground truth).
- Each region carries `instrument:` to link to the shared instrument fx.
- Group-by-instrument is a UI view/filter, not schema nesting.

## D7 — Perform params (song-level macros)
- `perform` = drycell/song-level list of macro knobs (0–1).
- Each: `id`, `name`, `default` (normalized 0–1), `map[]`.
- Each map entry: `target` (`instrument.fx.<kind>.<param>`), `segment` (knob slice), `range` (param value range), `curve`.
- One macro can drive several params across the chain (segmented).
- Curves v1: `linear | exp | log | invert`.
- Off-segment: target clamps at its segment end value.

## D8 — Instrument vocab
- Rename `fx` instrument type → `sfx` (reserve `fx` for the chain key).
- Provisional vocab: `drums | bass | lead | chords | sfx | hit | sample` (finalise later).

## D9 — Initial segmentation (draft markers)
- Deterministic DSP, no ML. Parts always have silence gaps between them.
- **Stage 1: silence/energy-gap detection** → candidate boundaries.
- **Stage 2: bar-grid snap** using `bpm` + `firstBeatSec` (parts are integer bars).
- Spectral-flux fallback not needed for v1 (always silence).
- Draft = regions with `start` + `length` (beats) only. `instrument`/`type`/`label`/`scene` left empty.
- No instrument guessing, no `.asd` parsing (Live 12 format unsupported, mixed ages).
- Drafts shown in edit mode; **user confirms → writes sidecar**. Never auto-write to source.
