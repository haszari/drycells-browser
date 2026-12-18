# Standards & practices

How this codebase is built and maintained. See [architecture](./architecture.md) for structure and [CONTEXT](../CONTEXT.md) for product/design intent.

## Data & schema

- The YAML sidecar is the single source of truth; filenames are hints only.
- **Lenient import, canonical export** — accept legacy/loose input (`instrument` → `category`, both target keys, unknown region keys); always write the canonical form.
- Canonical key order: required/standard first, optional/custom last. Unknown region keys are preserved after known keys.
- Time is in **beats** everywhere; regions have `start` + `length` (no `end`).
- Naming: **category** (metadata clue: drums/bass/lead/chords/sfx/hit/sample) vs **channel** (playback lane, one clip at a time) vs **group** (channel grouping sharing a scene timeline) vs **scene** (per-group selection slug) vs **effect unit** (target + filter/delay/reverb).
- UI and API types mirror each other (`src/api/src/types.ts` ↔ `src/ui/src/data/types.ts`) — change both together.
- When schema/behaviour changes, update: `docs/data-format.md`, `docs/schema-example.yaml`, `CONTEXT.md` (model), `docs/architecture.md`, `docs/decisions.md`.

## Code

- TypeScript strict; avoid `any`, keep shared domain types explicit.
- **No hardcoded styles in markup** — style through CSS classes/cascade and tokens. Data-driven values (category colour) may be inline.
- **Units**: `rem` for values shared across elements with different font sizes (insets, stepper widths, gaps); `em` for text-relative sizing. No magic px fudges — derive from shared CSS custom properties (`--re-inset`, `--re-stepper`, `--re-gap`).
- **Layout**: header and rows share one `grid-template-columns`; fix alignment left-to-right (a first-column error cascades).
- **Flat theme rules**: no borders, boxes, dividers, shadows; no opacity/translucency; no pastel tints; no grey text (muted only for table headings, which are lowercase); UI accent is a very dark warm brown; beige paper base; saturated C64 primary category colours; minimal copy — no filler, empty-state prose, or status text.
- **Audio**: don't re-decode buffers; don't regenerate reverb IRs unless decay/size change; rebuild effect chains only on topology change and reconnect playing sources; never stop playback for param edits.
- Icons: filled preferred over outline (parked — TODO).

## Workflow

- One fix per commit, short descriptive message. Run typecheck + build before committing.
- Verify logic with headless `tsx` checks where possible (`canonicalize`, `detectRegions`, `mapKnob`); audio/UI/feel needs manual browser validation — say so rather than claiming done.
- Keep `TODO.md` current: grouped by flow/screen; flat bullets (no checkboxes or bold); unclear items in **To triage** at the top.
- Docs are the single source of truth — update as you change behaviour; don't duplicate the same fact across docs, link instead.
  - User: `README.md`, `USAGE.md`, `docs/data-format.md`, `docs/schema-example.yaml`
  - Design: `CONTEXT.md`
  - Technical: `docs/architecture.md`, `docs/standards.md`, `docs/decisions.md`
  - Agent: `AGENTS.md`
