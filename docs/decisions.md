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
