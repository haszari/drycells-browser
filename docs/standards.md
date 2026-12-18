# Standards and practices

How the codebase is built and maintained.

## Data and schema

- Format and canonical key order are specified in docs/data-format.md. Code must match: lenient import, canonical export, sidecar as source of truth, beats for time, category/scene naming.
- UI and API types mirror each other in `src/api/src/types.ts` and `src/ui/src/data/types.ts`; change both together.
- When schema or behaviour changes, update `docs/data-format.md`, `docs/schema-example.yaml`, `DESIGN.md`, `docs/architecture.md` and `docs/decisions.md`.

## Code

- TypeScript strict; avoid `any`; keep shared domain types explicit.
- No hardcoded styles in markup. Style through CSS classes, cascade and tokens. Data-driven values such as category colour may be inline.
- Units: `rem` for values shared across elements with different font sizes (insets, stepper widths, gaps); `em` for text-relative sizing. No magic pixel values: derive from shared custom properties (`--re-inset`, `--re-stepper`, `--re-gap`).
- Layout: header and rows share one `grid-template-columns`; fix alignment left to right because a first-column error cascades.
- UI principles and theme rules are defined in DESIGN.md; token values and component specifics are in docs/style-guide.md. Apply them through shared tokens and CSS; do not circumvent them per component.
- Audio: do not re-decode buffers; do not regenerate reverb IRs unless decay or size change; rebuild effect chains only on topology change and reconnect playing sources; never stop playback for parameter edits.
- Icons: filled preferred over outline (parked in TODO).

## Workflow

- One fix per commit, short descriptive message. Run typecheck and build before committing.
- Verify logic with headless `tsx` checks where possible (`canonicalize`, `detectRegions`, `mapKnob`). Audio, UI and feel need manual browser validation; say so rather than claiming done.
- Keep `TODO.md` current: grouped by flow or screen; flat bullets, no checkboxes or bold; unclear items in To triage at the top.
- Docs are the single source of truth: update them as behaviour changes; do not duplicate facts across docs.
