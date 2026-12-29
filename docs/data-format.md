# Data format

A folder of audio files, one YAML sidecar per drycell.

## Folder

- Configured as `DRYCELLS_DIR` in `.env` (default `~/Music/Ableton/User Library/Samples/drycells`).
- Audio listed: `.wav`, `.mp3`; one file per drycell with all parts in sequence.
- Recommended format is WAV (PCM): maximum browser compatibility, including Chromium Web Audio.
- AIFF (`.aif`/`.aiff`) is skipped in the index: Chromium cannot decode AIFF via Web Audio (Safari can); convert to WAV if you need it in this app.
- Sidecar: `<audio-filename>.drycell.yaml` next to the audio. It is the source of truth.
- The filename is only a hint (title, bpm, key), used when no sidecar exists yet.
- No sidecar means the drycell opens empty; saving writes one.
- Optional folder config `drycells.config.yml` defines colours and categories, read fresh on each request (browser reload picks up edits).

## Folder config (`drycells.config.yml`)

`colours` is the theme colour table (name → hex); today it holds category colours, and `categories` maps category names to a name in that table. `phrase` sets the trigger-grid clamp (min/max beats), overridable without editing drycells.

Built-in defaults live in `src/api/src/config/drycells.config.yml`. A `drycells.config.yml` in `DRYCELLS_DIR` replaces the defaults entirely; without it the built-in file is used. The `/config` page edits categories and their colour names and writes that user file via `PUT /api/config`.

```yaml
colours:
  red: '#cc3143'
  orange: '#dc7400'
  yellow: '#e6c043'
  lime: '#6f9f00'
  green: '#008a61'
  cyan: '#42bfc6'
  blue: '#068fc8'
  indigo: '#5165e2'
  purple: '#a65fdc'
  pink: '#de75b5'

categories:
  drums: orange
  bass: blue
  lead: red
  chords: green
  sfx: purple
  hit: cyan
  sample: yellow

tags: []   # known style tags; empty to start

phrase:
  min: 4      # beats; trigger-grid minimum (1 bar)
  max: 32     # beats; trigger-grid maximum (8 bars)
```

- Category order in `categories` drives UI order and default new-region/effect category.
- All configured categories are always available in the UI.
- Unknown category values found in a sidecar stay valid and are available at runtime, coloured with a UI fallback colour (not a config entry) as a hint to fix config or sidecar.
- A category referencing a missing colour name also uses the UI fallback.
- A missing `drycells.config.yml` uses the built-in defaults file.
- `tags` lists known style tags (empty by default); tags on drycells not in the list stay valid at runtime as unrecognised suggestions.

## Filename convention (hints)

- bpm: anywhere in the name as `<number>bpm` (e.g. `126bpm`, `134.69bpm`, `123 bpm`).
- key: the last remaining word, matching `^[A-G](#|b)?(maj|m)?$` case-insensitive (e.g. `Dm`, `F#m`, `G#m`, `Fmaj`, `Am`).
- Descriptors stripped from the title: `drycell` / `drycelll`, `semi drycell`, `drum hits` / `drumhits`, `vocal sample`, `stem`, `samples only`, `beat`.
- title: what remains after stripping; duplicate titles get a space-separated filename variant suffix in the index (e.g. `Foundation Slab drumhits`); plain `drycell` files keep the bare title and sort first.
- Example: `Acoustic Handshake drycell 126bpm Dm.wav` gives title `Acoustic Handshake`, bpm `126`, key `Dm`.
- The sidecar wins whenever it exists; hints only seed an unsaved drycell.

## Sidecar YAML

- `version`: 3.
- `drycell`: slug, title, bpm, key, rating (0–5), firstBeatSec, tags (style tags).
- `effects`: independent effect units. Each targets a `category: <name>` and holds any of `level` (`fader`, `gain`), `filter` (`mode`, `cutoff`, `q`, `mix`), `delay` (`send`, `feedback`, `time`, `filter`, `wet`), `reverb` (`send`, `decay`, `character`, `filter`, `wet`). Nested `filter` is the prefilter module (`mode`, `cutoff`, `q`, `mix`). `reverb.decay` is normalized 0–1 (shown as %; maps to IR bank up to 8 s plus echo above 50%). Omitted params resolve from shared defaults; only authored params are written.
- `regions`: flat list in file order: `id`, `type` (loop or oneshot), `start`, `length` (beats), `tail` (beats past the loop point, optional), `category`, `scene`, `label`, `disabled`.
- `macros`: song-level macro knobs mapping to effect params. Each macro has `slug`, `default` (0–1), and `mappings`; each mapping has `target` (`<target>.<kind>.<param>`, or `<target>.<kind>.filter.<param>` for prefilter params), optional `segment` `[start, end]` (active part of the knob), `range` `[from, to]` (value min/max; order sets direction), `curve` `-10..+10` (0 linear, negative slow→fast, positive fast→slow), and optional `disabled: true` (mapping stored but skipped; static param value applies). Each effect param is targeted by at most one mapping across all macros; duplicate targets are dropped on canonical export, and mappings are direct manipulation (not modulation).

## Rules

- Time is in beats everywhere: `seconds = firstBeatSec + start * 60 / bpm`.
- A loop region's `tail` (beats) rings past its loop point (`start + length`) and is played as an overlapping copy, not the buffer's native loop; absent = 0.
- Phrase (trigger grid) = longest loop `length`, clamped by `phrase.min`/`phrase.max` from `drycells.config.yml` (defaults 4/32 beats).
- Scenes are plain strings; un-scened regions always play.
- A scene group is derived at play time, never written: categories sharing a scene value collapse into one scene group, transitively.
- Categories with disjoint scene values form independent scene groups, each with one selected scene (default first in file order).
- Effects target a category (all regions of that category), in list order; canonical chain order is `level → filter → delay → reverb`. `level` fader/gain are pre-effects; `filter` uses wet/dry `mix` crossfade (`off` bypasses); `delay`/`reverb` use parallel wet send (`out = in + (in * send → prefilter → effect) * wet`). Reverb is Freeverb-style algorithmic.
- Existing sidecars were migrated once to the new effects schema (`delay.timeBeats → time`, `reverb.size → character`, delay/reverb `mix → wet`, legacy reverb `decay` seconds >1 → normalized /8, macro targets rewritten); old effect keys are not accepted at runtime.
- `disabled: true` regions are skipped by Play but can still be auditioned.
- Old `channel` region values and the `channels` block are ignored on import and dropped on save.
- Lenient on import, canonical on export (quoting only when required).
- Don't save defaults: only user-authored fields/params are written; omitted values resolve from app defaults. Canonical export orders/preserves present values and drops legacy keys, without injecting defaults.

## Canonical key order (export)

- drycell: `slug, title, bpm, key, rating, firstBeatSec, tags`
- region: `id, type, start, length, tail, category, scene, label, disabled` (unknown custom keys kept last)
- effect unit: `category`, then `level, filter, delay, reverb`
- level: `fader, gain`; filter/prefilter: `mode, cutoff, q, mix`; delay: `send, feedback, time, filter, wet`; reverb: `send, decay, character, filter, wet`
- macro: `slug, default, mappings`
- mapping: `target, segment, range, curve, disabled`

Annotated example: [schema-example.yaml](./schema-example.yaml)
