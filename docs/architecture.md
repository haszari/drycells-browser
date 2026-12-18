# Architecture

Technical architecture for Drycells Player. Product intent & domain model: [CONTEXT.md](../CONTEXT.md); format: [data-format.md](./data-format.md); standards: [standards.md](./standards.md); history: [decisions.md](./decisions.md).

## Overview

- **Local Node server** — Express + TypeScript (`src/api`). Owns the filesystem: scans `DRYCELLS_DIR`, reads/writes sidecars, serves audio. Browser-agnostic (no File System Access API).
- **Browser UI** — Vite + React 19 + Mantine 9 + lucide-react + SCSS (`src/ui`). Talks only to the drycell object model; never sees paths or filenames.
- **Audio** — all client-side Web Audio (decode, loop, effects, perform macros). No server-side audio processing.
- **Storage** — audio folder + one YAML sidecar per drycell. No database.
- **Config** — repo-root `.env` (gitignored) / `.env.example`.

## Repo layout

```
README.md  USAGE.md  CONTEXT.md  TODO.md  AGENTS.md
docs/       data-format.md  schema-example.yaml  architecture.md  standards.md  decisions.md
src/api/    Express + TS: server, config, routes, lib (drycellStore, filename, yamlSidecar), types
src/ui/     Vite + React: pages, components, audio engine, data client, styles
```

Key UI files:

- `src/ui/src/audio/engine.ts` — `DrycellDeck`, scene helpers, `mapKnob`, `decodeBuffer`, `computePeaks`
- `src/ui/src/audio/segment.ts` — `detectRegions`, `draftRegions`
- `src/ui/src/components/` — `Deck`, `Knob`, `RegionEditor`, `FxEditor`
- `src/ui/src/pages/` — `IndexPage`, `DrycellPage`
- `src/ui/src/data/` — types mirror, fetch client, react-query client
- `src/ui/src/index.scss` (tokens + global flat theme), `src/ui/src/styles/theme.ts` (Mantine theme)

Key API files:

- `src/api/src/server.ts` — app setup (`/api/health`, `/api/drycells`)
- `src/api/src/config/env.ts` — loads `.env`, exports `drycellsDir`, `apiPort`
- `src/api/src/routes/drycells.ts` — endpoints
- `src/api/src/lib/drycellStore.ts` — index, load/save, `canonicalize` (import expand / export collapse + canonical key order)
- `src/api/src/lib/filename.ts` — filename → title/bpm/key hints
- `src/api/src/lib/yamlSidecar.ts` — lenient parse, canonical stringify

## Config, ports, dev

- `.env`: `DRYCELLS_DIR`, `API_PORT` (dev 7615), `UI_PORT` (dev 7614), `PROD_API_PORT` (8614), `PROD_UI_PORT` (8615).
- Vite dev server proxies `/api` → `http://localhost:$API_PORT`.
- API routes are namespaced under `/api` (fixes SPA/API collisions on reload).
- Scripts: API `npm run dev` (tsx watch), `npm run build` (tsc); UI `npm run dev` (vite), `npm run build` (tsc + vite build).

## API

| method | path | notes |
|---|---|---|
| GET | `/api/health` | `{ ok, dir }` |
| GET | `/api/drycells` | index: `id, title, bpm, key, tags, hasSidecar` |
| GET | `/api/drycells/:id` | canonical drycell object |
| PUT | `/api/drycells/:id` | body = drycell; writes canonical sidecar |
| GET | `/api/drycells/:id/audio` | audio bytes, Range-supported (`sendFile`) |

`id` = sidecar slug; fallback = slugified filename title; duplicate slugs get `-2`, `-3` suffixes.

## Data model & transform (drycellStore)

`Drycell` (v3): `{ version, drycell { slug, title, bpm, key, firstBeatSec, tags }, channels, effects, regions, perform }`.

- **Import = expand** — effective channel = `region.channel ?? region.id` (done in the engine); legacy `instrument` accepted and mapped to `category`; legacy effect `instrument:` mapped to `category:`; missing fields defaulted; empty/untargeted effect units dropped; empty channels dropped.
- **Export = collapse** — omit `region.channel` when `=== region.id`; keep a channels entry only if it has `group`; effects keep one target key (`category` wins if both present); region emitted in canonical key order with unknown/custom keys preserved last.
- Canonical key orders — drycell: `slug, title, bpm, key, firstBeatSec, tags`; region: `id, type, start, length, category, channel, scene, label, disabled`; effect unit: target (`category` | `channel`) then `filter, delay, reverb`.
- YAML: parse lenient (`yaml` Document), stringify with `indent: 2, lineWidth: 0` (plain unless quoting required).
- Filename hints (`filename.ts`): bpm regex `(\d+(\.\d+)?)\s*bpm`; key = last remaining token matching `^[A-G](#|b)?(maj|m)?$`; descriptors stripped (`drycell(l)`, `semi drycell`, `drum hits`, `drumhits`, `vocal sample`, `stem`, `samples only`, `beat`). Sidecar values always win.

## Audio engine (`engine.ts`)

- **Shared AudioContext** + decoded `AudioBuffer` cache per URL (avoids re-decode on StrictMode remount).
- **`DrycellDeck`**:
  - `load(url)` → buffer + `peaks` (2000 columns RMS-less max-abs) for the waveform.
  - `applyDrycell(d)` — topology signature (unit targets + effect kinds) compared against last; if changed, rebuilds chains of currently-playing sources and reconnects them; then applies params live via `AudioParam`s. Reverb IR regen only when decay/size actually change. Nothing stops.
  - **Per-source chain** — chain is built at play time for each source: units targeting its category (list order) then its channel (list order). Each unit is a linear chain: filter (Biquad), delay (DelayNode + feedback gain + wet gain; `timeBeats` converted using bpm), reverb (ConvolverNode with generated impulse — decay/size, one-pole smoothed tail), each with dry pass-through + wet gain (`mix`).
  - **Per-region gain**: −6 dB (`REGION_GAIN`), 15 ms linear fade in on start; `stop()` ramps out 15 ms, leaves chains connected so reverb/delay tails ring, reaps via per-deck `masterGain.disconnect()` on dispose.
  - `playRegion(r)` — solo audition: loops `loop` regions between `start`/`start+length`, plays `oneshot` once.
  - `playLoops(d, selectedScenes, bpm, firstBeatSec)` — scene-gated: per channel, matching scened clip → else un-scened cluster → else silent; skips `disabled` and `oneshot`; all start at `currentTime + 0.05` in phase.
  - `setPerform(perform, knob)` — maps each knob through `segment`/`range`/`curve` (`mapKnob`; linear / exp = t² / log = √t / invert; clamps off-segment), resolves target `category:<name>.<kind>.<param>` or `channel:<name>.<kind>.<param>`.
- **Scene helpers**: `channelGroup(d, channel)` (`group ?? 'default'`), `sceneGroups(d)` (derived scenes in file order), `defaultSelection(d)` (first scene per group).

## Segmentation (`segment.ts`)

`detectRegions(data, sampleRate, bpm, firstBeatSec, opts?, fromSec?)`:

- RMS over 1024-sample frames; threshold `max(maxRms * 0.01, 1e-4)`; gap boundary = **0.9 bar** of silence (`minGapBeats = 3.6`, tempo-relative via `60/bpm`); segments < 0.3 s dropped; trailing silence trimmed.
- `length < 4 beats` → `oneshot` (raw beats, 2 dp); else `loop` with `start` snapped to 4-beat bars and `length` = max bar multiples.
- `fromSec` offsets analysis — used for "Detect regions" rippling from the end of the last region (0 when empty).
- `draftRegions(url, bpm, firstBeatSec, opts?, fromSec?)` decodes via `decodeBuffer` and calls it. UI appends drafts `disabled: true`; nothing is written until Save.

## UI

- Routes (`ApiApp`): `/` index table; `/drycells/:id` song page; `/drycells/:id/edit` edit mode (`DrycellPage` reads `location.pathname`).
- **IndexPage** — table: title, tempo, key, tags; row click navigates (react-query `['drycells']`).
- **DrycellPage** — react-query `['drycell', id]`; seeds local `regions`/`effects` state when entering edit; `liveDrycell` overlays live edits onto the deck; `Save` PUTs and invalidates; `Done` (Edit button) prompts discard if dirty. Play state `'all' | regionId | null`; `playRegion` toggles off when clicking the playing region.
- **Deck** — canvas waveform: gaps muted, peaks coloured per region category (disabled → pale grey); bar gridlines; region overlay buttons (click = play/toggle, label inline bottom-left with speaker icon when playing); Play button (lit when playing); per-group scene selectors; perform knobs. Loading/error text minimal. Decoding happens on load; draws after canvas mounts + on resize; live-applies edits via effect on `drycell`.
- **Knob** — flat SVG arc/needle rotary, vertical drag (Shift = fine), wheel, arrow keys/Home/End, double-click resets to default; optional `log` mapping, `unit`, `decimals`, `size`; `role="slider"`.
- **RegionEditor** — grid table (header + rows share one `grid-template-columns`, `--re-inset` / `--re-stepper` / `--re-gap` tokens on `.RegionEditor`; headings align with cell content; `length` heading offset derived from stepper+gap+inset). Columns: play, disable, id, type, category, channel, start (◀ value ▶ ±4 beats), length (value + ▲ double / ▼ half), scene, label, delete. Rows tinted by category (disabled = pale grey). Actions: Detect regions, Add region, Save (unsaved marker).
- **FxEditor** — flat list of effect units; each coloured by its target category (or channel's category); target select (categories + channels); `filter` / `delay` / `reverb` rows with enable/disable power icon and knobs (mix %, cutoff Hz log, Q, decay s, size %, feedback %, time select in classic beat divisions). Canonical kind order.
- **Theme / CSS** (`index.scss`, `styles/theme.ts`) — beige paper + C64 primary category colours (`--drums` … `--sample`), dark-brown accent; global flat rules: inputs borderless/transparent, selects right-aligned, `.mantine-Input-section` hidden, modal flat; no opacity/translucency/pastel/grey text (muted only table headings). Standalone tokens via CSS vars.

## Verification

- `npx tsc --noEmit` in `src/api` and `src/ui`.
- `npm run build` in `src/ui`.
- Headless checks used during development: small `tsx` scripts against `canonicalize` (collapse/order/legacy renames), `detectRegions` (synthetic segments), `mapKnob` (perform mapping) — keep these patterns for future logic changes.
- Audio playback, knob feel, and drag interactions need manual browser validation.
