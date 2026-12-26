# Plan: UI bugfix batch (2026-12-25)

Ten TODO items from the triage list: three editor cleanups, two play fixes, two
perform-param fixes, the effects target selector + SelectField semantics, the
global nav, and removing Detect regions.

## Decisions (agreed with operator)

- **D1 Nav icons** — home `Disc3`; decks `Turntable` (lucide); config `Settings`.
  Layout: home + decks left, gear right (full-width top row).
- **D2 Perform knobs** — in the transport row (directly under the waveform), right
  cluster with `transportEnd` (two-deck level knob): Play + scenes left, knobs
  right. Chosen: A.
- **D3 Curve naming** — short consistent names: `lin | exp | log`; drop
  `invert` (direction = flipped `range`). No lenient aliases; existing sidecar
  data migrated (`curve: linear` → `curve: lin`) and docs updated.
- **D4 Play disabled** — disabled when there are no playable loops
  (`type !== 'oneshot' && !disabled`): the exact set Play can sound. Covers no
  regions, all-disabled, oneshot-only.
- **D5 Scene labels** — always show the scene-group label (not only when there
  are 2+ groups); `~` renders as `other`. Mivova's single `pad` group gets a
  label. Supersedes the "label only when more than one scene group" rule
  (D26, DESIGN.md).
- **D6 SelectField** — two orthogonal props: `mode: 'field' | 'cell'` and
  `align: 'left' | 'right'`. The chevron is always shown on the side opposite
  the text alignment (never hidden). All four combos supported and styled.
  Alignment via SCSS modes/classes, no inline style overrides. Effects target
  selector: `field` mode (left-aligned).

## Items → commits

1. `docs: plan` + TODO removals.
2. `editor: remove Detect regions` — remove button, `guessRemaining`,
   `drafting`; remove `detectRegions`/`draftRegions`/`SegmentOptions`/
   `ONESHOT_MAX_BEATS` from `segment.ts` (keep `detectNextOnset`,
   `nextOnsetBeat`, `snapToBar` for smart Add). Update docs (USAGE, DESIGN,
   architecture, standards, style-guide, D9 superseded).
3. `editor: add buttons below item rows` — RegionEditor `Add region` and
   FxEditor `Add effect` move below their rows.
4. `editor: delay default 3/16` — `timeBeats: 0.75` in FxEditor defaults +
   knobs and engine fallback.
5. `ui: SelectField semantic modes` (D6) — `mode` + `align` props, chevron
   opposite the text, SCSS classes; RegionEditor cells `cell`+`right`,
   FxEditor target `field`+`left`; remove the `.FxEditor-head` text-align hack.
6. `play: disable Play with no playable loops` (D4).
7. `play: always show scene group labels` (D5).
8. `deck: perform knobs under waveform right` (D2).
9. `nav: home + decks left, gear right, icons` (D1).
10. `perform: curve names lin | exp | log` (D3) — types (api+ui), `mapKnob`,
    sidecar data migration, docs.

Each commit: `npx tsc --noEmit` + `npm test` in `src/ui`; final `npm run build`.
Visual changes unverified in browser — call out at the end.

## Docs touched

- `DESIGN.md`: segmentation section (smart add only), perform curve vocab,
  scene label rule.
- `docs/architecture.md`: segment.ts summary, segmentation section,
  RegionEditor actions, verification note.
- `docs/style-guide.md`: selects (modes/alignment/chevron), delay default n/a,
  button list, segmentation.
- `docs/standards.md`: verification example.
- `docs/data-format.md` + `docs/schema-example.yaml`: perform curve vocab.
- `USAGE.md`: remove Detect regions.
- `docs/decisions.md`: D9 superseded note; append D37 with this batch's
  decisions (D1–D6).
