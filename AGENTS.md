# Agent guidance

Working rules for agents on Drycells Player. Product and design context: `CONTEXT.md`. Technical detail: `docs/architecture.md` and `docs/standards.md`.

## Read order

1. `README.md`, `USAGE.md`, `docs/data-format.md`, `docs/schema-example.yaml`: user docs and format
2. `CONTEXT.md`: product intent, domain model, UI principles
3. `docs/architecture.md`, `docs/standards.md`, `docs/decisions.md`: technical
4. `TODO.md`: open work (To triage at the top)

## Working agreements

- Grilling and design questions: one atomic decision at a time; give worked options with concrete consequences and a recommendation; research first (web or codebase) instead of asking; do not punt judgement calls without analysis.
- Be direct. No performative honesty.
- Never offer next steps.
- Do not call work finished or good without validation. Typecheck and build prove little about audio or UI; state what is unverified.
- Stop when told. Stick to the question asked. Do not edit when the user is explaining or teaching.
- For grab-bag tasks: make a plan, work in sensible order, commit each fix separately.
- Fix the simple cause before adding workarounds. For layout bugs, fix left to right because a first-column error cascades.

## Design constraints

- Flat UI: no borders, boxes, shadows, opacity, translucency or pastel tints; no grey text (muted only for table headings); dark-brown UI accent, never purple or a category colour; beige paper base with saturated C64 primary category colours; lowercase table headings.
- Minimal copy: no filler prose, empty-state messages or status text; icons over text; edit behind a mode (Edit button lit, `/edit` route).
- Filled icons preferred over outlines (parked in TODO).
- CSS: use cascade and shared tokens; no inline style hardcoding; appropriate units (`rem` for shared cross-font-size measures, `em` for text-relative).
- Schema naming: category (metadata), channel (lane), group, scene, effect unit.

## Repo quick reference

- Data model and canonicalize: `src/api/src/lib/drycellStore.ts`; mirrored types in `src/api/src/types.ts` and `src/ui/src/data/types.ts`
- Audio: `src/ui/src/audio/engine.ts`; segmentation: `src/ui/src/audio/segment.ts`
- Run: `cd src/api && npm run dev` (7615); `cd src/ui && npm run dev` (7614); copy `.env.example` to `.env`
- Verify: `npx tsc --noEmit` in `src/api` and `src/ui`; `npm run build` in `src/ui`; headless `tsx` snippets for pure logic
- `TODO.md`: flat bullets, no checkboxes or bold, To triage at the top for unclear items, grouped by flow or screen
