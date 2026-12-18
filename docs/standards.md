# Standards and practices

How the Drycells Player codebase is built and maintained. Structure: [architecture](./architecture.md). Product and design intent: [CONTEXT](../CONTEXT.md).

## Data and schema

- The YAML sidecar is the source of truth; filenames are hints only.
- Lenient import, canonical export: accept legacy or loose input (region `instrument` to `category`, both effect targets, unknown region keys); always write the canonical form.
- Canonical key order: required and standard first, optional and custom last. Unknown region keys are preserved after known keys.
- Time is in beats everywhere; regions have `start` and `length` (no `end`).
- Naming: category (metadata clue: drums, bass, lead, chords, sfx, hit, sample), channel (playback lane, one clip at a time), group (channels sharing a scene timeline), scene (per-group selection slug), effect unit (target plus filter/delay/reverb).
- UI and API types mirror each other in `src/api/src/types.ts` and `src/ui/src/data/types.ts`; change both together.
- When schema or behaviour changes, update `docs/data-format.md`, `docs/schema-example.yaml`, `CONTEXT.md`, `docs/architecture.md` and `docs/decisions.md`.

## Code

- TypeScript strict; avoid `any`; keep shared domain types explicit.
- No hardcoded styles in markup. Style through CSS classes, cascade and tokens. Data-driven values such as category colour may be inline.
- Units: `rem` for values shared across elements with different font sizes (insets, stepper widths, gaps); `em` for text-relative sizing. No magic pixel values: derive from shared custom properties (`--re-inset`, `--re-stepper`, `--re-gap`).
- Layout: header and rows share one `grid-template-columns`; fix alignment left to right because a first-column error cascades.
- Flat theme: no borders, boxes, dividers or shadows; no opacity or translucency; no pastel tints; no grey text (muted only for table headings, which are lowercase); UI accent is a very dark warm brown; beige paper base; saturated C64 primary category colours; minimal copy with no filler, empty-state prose or status text.
- Audio: do not re-decode buffers; do not regenerate reverb IRs unless decay or size change; rebuild effect chains only on topology change and reconnect playing sources; never stop playback for parameter edits.
- Icons: filled preferred over outline (parked in TODO).

## Workflow

- One fix per commit, short descriptive message. Run typecheck and build before committing.
- Verify logic with headless `tsx` checks where possible (`canonicalize`, `detectRegions`, `mapKnob`). Audio, UI and feel need manual browser validation; say so rather than claiming done.
- Keep `TODO.md` current: grouped by flow or screen; flat bullets, no checkboxes or bold; unclear items in To triage at the top.
- Docs are the single source of truth: update as behaviour changes; link rather than duplicate.
  - User: `README.md`, `USAGE.md`, `docs/data-format.md`, `docs/schema-example.yaml`
  - Design: `CONTEXT.md`
  - Technical: `docs/architecture.md`, `docs/standards.md`, `docs/decisions.md`
  - Agent: `AGENTS.md`
