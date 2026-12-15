# Drycells Player

Local browser tool for browsing, listening to, and annotating **drycells** — one rendered audio file per song containing all its parts (drum layers, basslines, leads, chords, effects) as loops, plus one-shot hits/samples at the tail.

Each drycell is recorded **dry**. Effects are re-applied at playback time from metadata, so the tool is both a loop browser and a re-wetting/performance surface.

→ [USAGE.md](./USAGE.md) for using the app. [docs/data-format.md](./docs/data-format.md) for the folder + sidecar format. [CONTEXT.md](./CONTEXT.md) for domain language + design rationale. [docs/plan.md](./docs/plan.md) for build phases. [docs/decisions.md](./docs/decisions.md) for the decision log.

## Run (dev)

```bash
# terminal 1 — API (scan + serve drycells + write sidecars)
cd src/api && npm install && npm run dev        # http://localhost:7615

# terminal 2 — UI
cd src/ui && npm install && npm run dev          # http://localhost:7614
```

Config: copy `.env.example` to `.env` (points at `DRYCELLS_DIR`). Open http://localhost:7614.

## What it does

1. **Browse** the drycells folder. Each drycell shows as a song with its parts laid out on a timeline.
2. **Listen** — loop any part, or play a **pattern** (a set of parts that belong together, e.g. bass loop A + chord loop B) in sync, with wet effects (reverb, delay) and performance controls (filter, envelope) applied per part.
3. **Annotate** — mark regions in each drycell: what each part is, how long it loops, which parts go together, and what effects/controls it needs.
4. **Edit** — lightweight edit UI behind a mode toggle, saved to a sidecar file next to the audio.

## The metadata problem

A drycell is one continuous audio file. The tool's real job is to encode, next to each file, what's *inside* it:

- **Regions / markers** — time ranges identifying each part (drum loop at 0:00, bassline at 0:16, …), with instrument/part type and loop length in bars.
- **Patterns** — which loops are meant to play together ("bass loop X goes with chord loop Y").
- **Effects** — wet effects to re-apply on playback (reverb, delay) and performance controls (filter, envelope), per part.

Metadata lives in a **standard text sidecar file** next to each drycell, not embedded in the audio (see [Open questions](#open-questions)).

## Initial segmentation

Minimal AI / audio processing to draft the first pass of markers for the user to refine:

- Onset/transient detection from the decoded audio (Web Audio / offline decode) to propose region boundaries.
- Optional: parse Ableton `.asd` analysis files (warp markers / transients) that already sit next to many drycells.
- Optional: use the existing "visual guide" / "key" PNGs as human ground truth.

Draft markers are just that — drafts. The user confirms/corrects in edit mode.

## UI principles

Lean, data/content first, icons, minimal UI copy, direct manipulation, edit UI behind a mode. Follow [CrateCaddy](https://github.com/haszari/cratecaddy) (Mantine, same fonts/styling), but with a new cool grey/beige retro colour scheme.

- **Browse mode** is the default: list of drycells → timeline of parts → play/loop/solo/pattern. Mostly icons, no prose.
- **Edit mode** is behind a toggle: region boundaries draggable on the waveform, part type/pattern/effects editable, saved to the sidecar.

## References

- [padded-landscape](https://github.com/haszari/padded-landscape) — the ancestor: Web Audio loop browser, per-part metadata (`id/snip/part/instrument/fileUrl/length/bpm/key`), onset/peak detection for markers.
- [CrateCaddy](https://github.com/haszari/cratecaddy) — the UI/stack reference: Vite + React + Mantine + lucide-react icons, data-first dark UI.

## Stack (proposed)

- **UI**: Vite + React 19 + Mantine 9 + lucide-react + SCSS (mirror CrateCaddy)
- **Audio**: Web Audio API (decode, loop, convolver reverb, delay, biquad filter, envelopes) — no server, fully local
- **Data**: sidecar text metadata per drycell; a small local index built by scanning the folder
- **Segmentation**: onset detection in-browser (offline decode → energy/transient analysis)

## Layout of the drycells folder

`~/Music/Ableton/User Library/Samples/drycells/` — ~40 drycells plus:

- `.asd` — Ableton analysis files (warp markers / transients) on many drycells
- `.reapeaks` — Reaper peak files (few)
- `*.png` — human "visual guide" / "key" maps showing the part layout, on a subset

Filenames already carry `title`, `drycell`, `bpm`, `key` (e.g. `Acoustic Handshake drycell 126bpm Dm.wav`).

## Open questions

See the grill. Key unresolved decisions:

1. Sidecar format: JSON vs YAML/TOML; one sidecar per drycell vs a single manifest; filename convention.
2. Region granularity: bars/beats vs raw seconds; how loop length and start/end are represented.
3. Pattern model: named patterns? overlapping membership? how playback syncs parts of different loop lengths.
4. Effects model: fixed set (reverb/delay/filter/envelope) vs arbitrary Web Audio node graph; wet/dry mix and parameter ranges.
5. Segmentation source priority: onset detection vs `.asd` parse vs PNG guides.
6. Scope of "local": read-only browse + sidecar writes vs full edit; whether the source folder itself is written, or a copy.
7. Palette: exact grey/beige retro tokens.
