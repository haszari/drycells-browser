# Standards and practices

How the codebase is built and maintained.

## Data and schema

- Format and canonical key order are specified in docs/data-format.md. Code must match: lenient import, canonical export, sidecar as source of truth, beats for time, category/scene naming.
- Don't save defaults: persist only user-authored values in sidecars; omitted fields resolve from shared/app defaults. Removing an edit restores the default.
- UI and API types mirror each other in `src/api/src/types.ts` and `src/ui/src/data/types.ts`; change both together.
- When schema or behaviour changes, update `docs/data-format.md`, `docs/schema-example.yaml`, `DESIGN.md`, `docs/architecture.md` and `docs/decisions.md`.

## Code

- TypeScript strict; avoid `any`; keep shared domain types explicit.
- No hardcoded styles in markup. Style through CSS classes, cascade and tokens. Data-driven values such as category colour may be inline.
- Units: `rem` for values shared across elements with different font sizes (insets, stepper widths, gaps); `em` for text-relative sizing. No magic pixel values: derive from shared custom properties (`--re-inset`, `--re-stepper`, `--re-gap`).
- Layout: header and rows share one `grid-template-columns`; fix alignment left to right because a first-column error cascades.
- UI principles and theme rules are defined in DESIGN.md; token values and component specifics are in docs/style-guide.md. Apply them through shared tokens and CSS; do not circumvent them per component.
- Components expose semantic variants and options; a usage picks a variant. No per-usage inline style overrides, ad-hoc toggle props, or hiding an affordance to fix a layout bug.
- A component starts fresh when its subject changes: key it by identity (`key={id}`) so state resets. Do not reuse a stale instance or sync props into state with effects (React: Preserving and Resetting State, You Might Not Need an Effect).
- Audio: do not re-decode buffers; do not regenerate reverb IRs unless decay or size change; rebuild effect chains only on topology change and reconnect playing sources; never stop playback for parameter edits.
- Icons: filled preferred over outline (parked in TODO).
- Every screen sets the browser tab title via `usePageTitle` — most specific first, then ancestors (`My drycell · edit · Drycells`). Never ship a screen without one.

## Audio engine

- Derived state is computed once in the engine and exposed pre-computed (deck and scene `visual`); the UI never re-derives from primitive flags — one derivation per state, one consumer.
- Scheduling decisions are pure and deterministic (`transport.ts`, `loopScheduler.ts`); time is read via injectable `now()`/`ctx` so tests drive a virtual clock. See docs/architecture.md "Realtime scheduling".
- "Internal config" values (pulse length, fade lengths) are named constants at the top of the module, with comments on their own lines, never end-of-line.
- Fully custom controls use a raw `<button>` (or Mantine `UnstyledButton`); do not fight Mantine's `Button` styling with specificity hacks.
- Verify pure logic with headless `tsx` tests (`npm test` in `src/ui`); audio and feel still need manual browser validation.

## Workflow

- Plan docs live in `docs/plans/` named `YYYYMMDD-short-name.md` (date prefix).
- One fix per commit, short descriptive message. Run typecheck and build before committing.
- Verify logic with headless `tsx` checks where possible (`canonicalize`, `detectNextOnset`, `mapKnob`). Audio, UI and feel need manual browser validation; say so rather than claiming done.
- Keep `TODO.md` current: grouped by flow or screen; flat bullets, no checkboxes or bold; unclear items in To triage at the top.
- Docs are the single source of truth: update them as behaviour changes; do not duplicate facts across docs.
