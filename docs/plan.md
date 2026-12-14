# Build plan (draft — subject to grill)

## Phase 0 — Skeleton
Vite + React 19 + Mantine 9 + lucide-react + SCSS, mirroring CrateCaddy structure (`src/ui/`, `Providers`, `shell/`, `styles/`). Dark theme, grey/beige retro palette (tokens TBD). Local-only, no server — scan folder via a local dev server endpoint or File System Access API.

## Phase 1 — Browse + listen (no metadata yet)
- Scan drycells folder → index (filename → title/bpm/key parsed from name).
- Web Audio engine: decode, play/stop, loop a region, seek.
- Timeline view: waveform (from decoded buffer), playhead, click-to-play a region.
- No effects yet, no edit. Prove the listening loop end-to-end.

## Phase 2 — Metadata sidecar (schema + read/write)
- Define sidecar schema (format + location from grill Q1).
- Load/save sidecars; edit UI behind a mode toggle.
- Region model: start/end, part type, loop length (bars/beats), pattern membership.

## Phase 3 — Segmentation (draft markers)
- Onset detection (`@audio/onset`) on decode → propose region boundaries.
- Optional `.asd` parse (Live ≤10 files only) as secondary hint.
- User confirms/corrects draft markers in edit mode.

## Phase 4 — Wet FX + performance controls
- Per-part effects from metadata: reverb (convolver), delay (delay+feedback), filter/envelope (biquad + gain ADSR).
- Pattern playback: sync multiple parts of differing loop lengths.
- FX controls live on the playback surface; stored values in sidecar.

## Phase 5 — Polish
- Palette finalised, keyboard shortcuts, empty states, direct manipulation on waveform (drag boundaries).

## Research notes
- `.asd`: binary; warp markers/onsets/tempo inside; Live 12 format unsupported by existing libs. Treat as optional hint.
- Onset: `@audio/onset` spectralFlux + peakPick, in-browser, no weights.
- Wet FX: ConvolverNode (IR reverb) / DelayNode + feedback / BiquadFilterNode, dry/wet split gains.
