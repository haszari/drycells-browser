# Build plan

Final plan after kickoff grill. Schema + all decisions live in [`decisions.md`](./decisions.md) and [`schema-example.yaml`](./schema-example.yaml) — those are authoritative.

## Shape

- **Local Node server** (browser-agnostic) + **Vite/React/Mantine** UI. No database, no File System Access API.
- One domain object: the **drycell**. Sidecar YAML is 100% source of truth; audio is a representation of it. Server hides files/paths behind the object model.
- UI: beige-paper + soft-C64 palette, very flat (whitespace hierarchy, no boxes/lines).

## Phases

### Phase 0 — Skeleton
- Monorepo-lite: `src/api/` (Express + TS) and `src/ui/` (Vite + React 19 + Mantine 9 + lucide + SCSS), mirroring CrateCaddy structure.
- `.env` / `.env.example` with `DRYCELLS_DIR`, `API_PORT`, `UI_PORT`.
- Mantine theme + CSS tokens baked (D17), flat styling (no borders/shadows).

### Phase 1 — API: drycell object model
- `GET /drycells` — scan `DRYCELLS_DIR`, parse filenames → `title/bpm/key` hints, load sidecars, build index.
- `GET /drycells/:id` — full drycell (metadata + instruments + regions + perform).
- `GET /drycells/:id/audio` — serve audio bytes, Range-supported.
- `PUT /drycells/:id` — update → write canonical sidecar (lenient import / canonical export).
- `id` = song slug from sidecar; provisional from filename when absent.

### Phase 2 — UI: index → song page
- Index table: title / tempo / key / tags (CrateCaddy-style).
- Song page = state + **deck widget** (reusable; playback + perform controls). Edit UI behind a mode toggle.

### Phase 3 — Audio engine (deck)
- Decode once per drycell (client) → buffer + waveform peaks (same decode).
- Loop regions on the bar grid; play scenes; per-instrument fx chain (reverb/delay/filter, linear, per-effect `mix`).
- Song-level perform macros drive fx params (segment/range/curve mapping).

### Phase 4 — Segmentation (draft markers)
- Silence/energy-gap detection + bar-grid snap (`bpm` + `firstBeatSec`).
- Drafts = `start`/`length` only, shown in edit mode; user confirms → writes sidecar. No auto-write, no `.asd`.

### Phase 5 — Polish
- Tags controlled vocab, direct manipulation on timeline (drag boundaries), keyboard, empty states, prod ports/build.

## Stack (locked)

- UI: Vite 7 + React 19 + Mantine 9 + lucide-react + SCSS + `@tanstack/react-query`
- API: Express + TypeScript, `yaml` (eemeli) for round-trip sidecar
- Audio: Web Audio (ConvolverNode reverb, DelayNode, BiquadFilterNode), client decode
- Segmentation: deterministic DSP (energy envelope + grid snap), no ML
