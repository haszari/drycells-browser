# Agent guidance

Working rules for agents in this repo. Product/design context lives in `CONTEXT.md`; technical detail in `docs/architecture.md` and `docs/standards.md`.

## Read order

1. `README.md`, `USAGE.md`, `docs/data-format.md`, `docs/schema-example.yaml` — what the user does & the data format
2. `CONTEXT.md` — product intent, domain model, UI principles
3. `docs/architecture.md`, `docs/standards.md`, `docs/decisions.md` — technical
4. `TODO.md` — open work (To triage at top)

## Working agreements

- **Grilling/design questions**: ask one atomic decision at a time; give worked options with concrete consequences and a recommendation; research first (web/codebase) instead of asking; never punt pure judgement calls ("A or B?") without analysis.
- Be direct. No performative honesty theatre.
- **Never offer next steps.**
- Don't call work "finished"/"good" without validation — typecheck/build prove little about audio or UI; say what is unverified.
- Stop when told. Stick to the question asked. Don't edit when the user is explaining or teaching.
- For grab-bag tasks: make a plan, work in sensible order, commit each fix separately.
- Fix the simple cause before adding workarounds. For layout bugs fix left-to-right (a first-column error cascades).

## Design constraints (non-negotiable)

- Flat UI: no borders/boxes/shadows/opacity/translucency/pastel tints; no grey text (muted only for table headings); dark-brown UI accent (not purple, not a category colour); beige paper + saturated C64 primary category colours; lowercase table headings.
- Minimal copy: no filler prose, empty-state messages, or busybody status text; icons over text; edit behind a mode (Edit button lit, `/edit` route).
- Filled icons preferred over outlines (parked in TODO).
- CSS: use the cascade and shared tokens; no inline style hardcoding; appropriate units (`rem` for shared cross-font-size measures, `em` for text-relative).
- Schema naming: **category** (metadata) · **channel** (lane) · **group** · **scene** · **effect unit**.

## Repo quick reference

- Data model / canonicalize: `src/api/src/lib/drycellStore.ts`; mirrored types in `src/api/src/types.ts` and `src/ui/src/data/types.ts`
- Audio: `src/ui/src/audio/engine.ts`; segmentation: `src/ui/src/audio/segment.ts`
- Run: `cd src/api && npm run dev` (:7615) · `cd src/ui && npm run dev` (:7614) — copy `.env.example` → `.env`
- Verify: `npx tsc --noEmit` in `src/api` and `src/ui`; `npm run build` in `src/ui`; headless `tsx` snippets for pure logic.
- `TODO.md`: flat bullets, no checkboxes/bold, "To triage" at the top for unclear items, grouped by flow/screen.
