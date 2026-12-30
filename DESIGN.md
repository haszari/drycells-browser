# Design

Product intent, domain model and design rationale for the app.

## What it is

A local browser tool for browsing, playing and annotating drycells. A drycell is one rendered audio file per song with all its parts laid out in sequence:

- loops (drum layers, basslines, leads, chords, effects), each an integer number of bars, separated by silence
- a tail of one-shot hits and samples

Drycells are recorded dry. Effects are not baked in; they are re-applied at playback from metadata. The app is a loop browser and a re-wetting/performance surface.

The app runs locally: a Node server owns the audio folder and its sidecar YAML files; the browser UI is served by Vite. The audio folder path comes from `DRYCELLS_DIR` (set in `.env`; default `~/Music/Ableton/User Library/Samples/drycells`).

## Vocabulary

- drycell: one song: its audio file, sidecar and metadata. The domain object.
- sidecar: `<audio-filename>.drycell.yaml` next to the audio. Holds all metadata; source of truth.
- region: a time slice of the drycell: one loop or one-shot. `start` and `length` in beats; a loop region may carry a `tail`.
- tail: optional beats of a loop region past its loop point (`start + length`) that ring out once instead of looping; absent means 0. Region span is `length + tail`; the engine applies its fade.
- phrase: the trigger-quantization grid; boundaries where scene/part trigger and stop requests land. Derived from the longest loop (max `length`), clamped to a minimum (4 beats) and maximum (32 beats, overridable in `drycells.config.yml`).
- category: metadata category, configured in the drycells folder `drycells.config.yml` with colours; defaults drums, bass, lead, chords, sfx, hit, sample. Colour and effects target; unknown values kept at runtime with a UI fallback colour.
- scene: optional string on a region; picks that region when its scene group selects the same scene. Un-scened regions always play.
- scene group: derived at play time, never authored or serialized. Categories sharing a scene value collapse into one scene group, transitively; disjoint scene values form independent scene groups.
- effect unit: independent multi-effects box (filter, delay, reverb) targeted at a category.
- macro (macro control): song-level knob (0-1) mapping onto effect params via mappings; each mapping has a curve, a segment (active part of the knob) and a range (value min/max).
- transport: the shared tempo clock. Runs while at least one deck is playing; stops when all decks stop. Beat 0 anchors at a cold start.
- global tempo: the transport clock's tempo (50–200 bpm); every deck time-stretches to play at it. Overridable by an external clock (Ableton Link).
- source tempo: a deck's audio's recorded bpm (defaults to the sidecar bpm); drives the deck's stretch ratio (global / source).
- deck: player unit for a drycell: waveform, transport, scene tags, macro knobs. Playing or paused; multiple decks coordinate to the shared clock.
- triggered: a deck, scene or part requested to play (or to stop). Pending requests apply at the next phrase boundary; untriggering before then cancels.
- playing: a deck, scene or part currently sounding.
- slug: the drycell id (`acoustic-handshake`).

## Playback model

### Timing

Everything is in beats, including one-shots. A region has `start` and `length` (no `end`); a loop region may add `tail` beats past its loop point (`start + length`). The drycell holds `firstBeatSec` (seconds offset of beat 0.0, usually 0):

```
seconds = firstBeatSec + start * (60 / bpm)
region span = length + tail   # tail defaults to 0
```

### Scenes

Scenes are the only authored playback grouping. A region's `scene` is a plain string; a region with no scene always plays. Disabled and one-shot regions contribute no scenes.

A scene group is derived, never authored: categories that share a scene value collapse into one scene group, transitively. Categories with disjoint scene values form independent scene groups. Each scene group has one selected scene (default: first in file/timeline order).

When a scene is selected for a scene group, regions in that scene group with that scene play; other scened regions in that scene group do not. Scene groups combine independently. Regions with the same scene in a scene group play together.

### Effects

Effects are independent effect units, not derived from regions. There is one unit per category: target key `category: <name>`, holding any combination of `filter`, `delay`, `reverb` (presence means enabled).

Each unit is a persistent bus instantiated with the deck, independent of region and loop lifetime. A region routes into its category's bus; a category without a unit routes straight to the deck. Changing a region's category re-routes it live, and effect tails survive loop transitions. The chain is linear; reverb and delay are inserts with internal wet/dry; canonical order is filter, delay, reverb.

Parameter defaults come from one shared table: the editor writes them when enabling a kind, the engine falls back to them for missing keys. On load static values apply first, then macro knob positions override their mapped params. While playing, parameter edits update the live bus; add/remove/retarget swaps the bus without stopping playback.

### Macros

The only exposed controls are macros: knobs (0-1, shown as %) mapping onto effect params (future: generic deck controls like level, mix, tempo). Each mapping owns a `segment` of the knob (its active part), a `range` (value min/max, direction from the range order), and a `curve` (continuous `-10..+10`: 0 linear, negative slow→fast, positive fast→slow); outside its segment a target clamps at the segment end. A macro's `default` position applies on load; effect params not targeted stay at their static config.

### Transport

The deck is the player unit, playing or paused via the main Play button. Playing the deck runs the shared transport clock and plays its enabled loops: un-scened loops always, scened loops matching their scene group's selected scene. Disabled and one-shot regions are skipped by Play but remain auditionable in edit (solo).

Play, scene changes and (future) instrument toggles are triggers, not instant edits. A trigger sets a request that lands at the next phrase boundary (the derived longest-loop grid); a cold start (transport stopped) is immediate. Between request and boundary the control shows its pending state. Every control has four derived states — idle, armed (pulsing, will play), playing (lit), stopping (pulsing dim, will stop) — and untriggering before the boundary cancels. Transitions are diffs: at the boundary only newly-selected regions start and newly-deselected regions stop; shared regions keep looping with their tails intact.

Scene controls sit inline with Play: one segmented pill per scene group with 4px outer corner rounding, each scene segment lit (accent) or dormant (surface); scene-group label on the left (always, `~` shown as `other`). Play and Edit use the same on/off colouring.

## Data and metadata

- The YAML sidecar next to each audio file is the source of truth. Filenames are hints only (title, bpm, key). No sidecar means provisional slug and empty drycell; sidecar songs own the plain slug, sidecar-less files and variant files (drumhits, beat …) get variant-suffixed slugs.
- Lenient import, canonical export. Field list, key order and collapse rules: see docs/data-format.md.
- Don't save defaults: the sidecar persists only user-authored values; omitted fields/params resolve from app defaults, so the yml stays compact and removing an edit restores the default (symmetrical undo).
- Categories come from `drycells.config.yml` in the drycells folder (colour table + category → colour name); built-in defaults match the original seven.
- Style tags (`drycell.tags`) come from the config `tags` list; unknown tags remain valid as unrecognised suggestions. Rating is 0–5.
- The config defines two vocabularies — lists of allowed labels: region categories (colour-grouped; each term belongs to a colour group) and style tags (one group, no colour). Both are edited the same way: inline-editable definition chips plus an unrecognised group for labels found in sidecars but not defined. Content tags on drycells are values picked from the style tag vocabulary.
- Regions are flat in file order today. Visual hierarchy and drag-drop are open (TODO triage).
- Audio files and sidecars live together in one folder (`DRYCELLS_DIR`); no database.

## Segmentation

Deterministic DSP, no ML. Parts always have silence gaps: smart add finds the next onset after the last region (skipping the gap) and snaps it to the bar grid. Nothing is auto-written, so regions are reviewed and edited before Save.

Algorithm detail: see docs/architecture.md. How to run it: see USAGE.md.

## UI principles

- Lean, data and content first, icons, minimal copy. No filler prose, empty-state messages or status text.
- Edit is a mode: the Edit button is lit while editing (`/edit` route), with the same layout as view plus edit affordances.
- Direct manipulation: waveform regions are clickable; the edit table edits region fields (timeline drag pending).
- Navigation is links; actions are buttons: anything that changes the URL is an anchor (`<a>`) so cmd-click opens it in a new tab. Only in-place actions (play, toggle, edit, delete, sort, save) are buttons.
- Label every control: it names what it affects; a group label is shown even when it is the only group.
- Controls sit next to what they control.
- Disable controls that cannot act: no silent no-ops.
- Confirm destructive or abandoning actions (delete category, discard unsaved edits) with a confirmation modal; no separate unsaved-warning chrome.
- Per-page actions: see USAGE.md.

### Theme

- Beige paper base, dark warm ink; UI accent is a very dark warm brown, separate from category colours. Error is C64 red, success C64 green.
- Category scene colours are saturated C64 primaries, hue-distributed; defaults live in `src/api/src/config/drycells.config.yml`. Unknown categories use a UI fallback magenta.
- Very flat: whitespace hierarchy; no borders, dividers or shadows; no opacity or translucency; no pastel tints; no grey text. Ink everywhere, muted only for table headings (which are lowercase).
- Controls/components default to 70%-opacity beige control fill + ink text everywhere (a little box colour shows through). Related groups may sit in theme-colour boxes with 4px rounded outer corners (region rows, effect units, macro tab/panel); controls inside stay beige. Direct text on a colour box chooses theme white/black for contrast.
- Fonts: `system-ui, Avenir, Helvetica, Arial, sans-serif` (Mantine 9).
- Token values, typography, layout and component specifics: docs/style-guide.md.
- Filled icons preferred over outline (parked in TODO).
