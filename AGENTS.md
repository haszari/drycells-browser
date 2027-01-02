# Agent guidance

Working rules for agents working in this codebase. Product and design context: `DESIGN.md`. Technical detail: `docs/architecture.md` and `docs/standards.md`.

## Read order

1. `README.md`, `USAGE.md`, `docs/data-format.md`, `docs/schema-example.yaml`: user docs and format
2. `DESIGN.md`: product intent, domain model, UI principles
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
- YAGNI / no speculative generality: implement only what the current UI and features require. Delete dead code, unused modules, speculative options and unreachable conditionals rather than maintaining them; history belongs in version control, not the codebase (Fowler: YAGNI, Speculative Generality, Remove Dead Code).

## Design constraints

- UI principles and theme rules are defined in DESIGN.md (UI principles, Theme). Follow them; do not restate or reinvent them in code.
- Schema naming (category, channel, group, scene, effect unit) is defined in DESIGN.md (Vocabulary).
- Filled icons preferred over outlines (parked in TODO).
- CSS: use cascade and shared tokens; no inline style hardcoding; appropriate units (`rem` for shared cross-font-size measures, `em` for text-relative).

## Repo quick reference

- Data model and canonicalize: `src/api/src/lib/drycellStore.ts`; mirrored types in `src/api/src/types.ts` and `src/ui/src/data/types.ts`
- Audio: `src/ui/src/audio/engine.ts`; segmentation: `src/ui/src/audio/segment.ts`
- Run: `cd src/api && npm run dev` (7615); `cd src/ui && npm run dev` (7614); copy `.env.example` to `.env`
- Verify: `npx tsc --noEmit` in `src/api` and `src/ui`; `npm run build` in `src/ui`; headless `tsx` snippets for pure logic
- `TODO.md`: flat bullets, no checkboxes or bold, To triage at the top for unclear items, grouped by flow or screen
