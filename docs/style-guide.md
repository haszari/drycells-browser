# Style guide

Technical style guide: tokens, typography, layout and component conventions. Design intent and principles live in DESIGN.md; this file is the implementation reference for anyone building UI in this repo.

Reference UIs distilled here:
- cratecaddy: https://github.com/haszari/cratecaddy (compact data tables, Mantine setup, tiny type scale, icon buttons, CSS tokens)
- cbr-astro-blog: https://github.com/haszari/cbr-astro-blog (per-page colour derivation, Hedvig font pairing, responsive breakpoints, content-first typography)
- photos: https://github.com/haszari/photos (restricted text colours, size-only hierarchy, fluid clamp spacing, baseline alignment, focus-visible outline, reduced motion)

## Principles

- Data and content first. The interface recedes; content gets colour and scale.
- Flat. No borders, boxes, dividers, shadows, opacity or translucency.
- Hierarchy comes from size, weight, spacing and rhythm. No grey wash text; no bold faux headings.
- Colour only where it carries meaning. Category colours for regions, waveform and effect units; dark-brown accent for interactive UI; error and success semantics. All other text is ink.
- Minimal copy. Icons over words. No filler, empty-state prose or status text.
- Active state is filled, not a label change. Play, Edit, selected scene and enabled effect rows light up.
- Direct manipulation; edit lives behind a mode (`/edit`), lit Edit button, same layout with affordances added.

## Colour tokens

Defined in `src/ui/src/index.scss` (`:root`) and mirrored in `src/ui/src/styles/theme.ts` (Mantine theme).

- Surface: `--bg #eae3d1` beige paper, `--surface #f3edde`, ink `--ink #3b3628`.
- Interaction: `--accent #2e2a22` very dark warm brown, `--accent-ink #1c1915`. Never purple and never a category colour.
- Semantic: `--error #883932` (C64 red), `--success #55a049` (C64 green).
- Disabled: `--pale-grey #e7e6e2`.
- Categories, saturated C64 primaries, hue-distributed: drums `#e07820`, bass `#3268cc`, lead `#d43434`, chords `#3c9e42`, sfx `#8b3fae`, hit `#2ba0a0`, sample `#c9a72a` (exposed as `--drums` ... `--sample`).
- Mantine: `primaryColor: accent`, gray palette mirrors the surface/ink tones, `defaultRadius: 4`, white = surface, black = ink.
- Rules: text is ink. Muted (`#8b8270`) is only for table heading labels and unavoidable input placeholders. Category colours never style UI chrome. No tinted button variants (`light` is pastel, use `subtle` or `filled`).
- Per-page colour palettes (CBR pattern: background, derived contrast text, rotated-hue accent) are not used here; this app has one beige theme. If a release-style page palette is ever added, derive text/accent from the background as CBR does rather than hand-picking.

## Typography

- Family: `system-ui, Avenir, Helvetica, Arial, sans-serif`; monospace stack for technical ids. CBR's Hedvig Letters Serif/Sans pairing is the reference for editorial pages, not used in the app.
- Base 14px, line-height 1.45. Controls and compact cells use Mantine `size="xs"` (12px). Page title 1.8em / 700; region-editor table headings 0.7em / lowercase / muted.
- Tabular numbers (`font-variant-numeric: tabular-nums`) for numeric columns, timing fields and counts.
- Lowercase table headings; sentence case titles. No uppercase transforms in data UI.
- Weights 500/600/700 used sparingly; hierarchy comes mostly from size and spacing.
- Icons: lucide-react, 12-14px in compact controls; filled icons preferred over outline (parked in TODO); icons inherit ink; no icon background chips.
- Links: inherit text colour; hover accent-ink. No underlines in app chrome.

## Layout and spacing

- Full browser width; app padding 1.5em; sections stack with 0.5em to 2em gaps. Whitespace is the only separator.
- Shared tokens live on the component root, e.g. `.RegionEditor`: `--re-inset: 0.375rem` (input text padding and matching heading inset), `--re-stepper: 1.125rem` (ActionIcon xs), `--re-gap: 0.15rem`.
- Header and rows share one `grid-template-columns`; fixed sizes for controls derived from expected content; only the flexible column takes `minmax(..., 1fr)`.
- Alignment rules: Selects and numeric fields right-aligned; start field centred; text left; headings align with cell content (left headings get left inset, right headings get right inset, length heading is offset by stepper + gap + inset).
- Fluid spacing from the photos reference: `clamp()` for page padding and gaps when responsive layouts are added (photos breakpoints 560/900, CBR 450/900).
- Baseline alignment: icons sit on the text baseline (nudge with transform if needed, as photos does).

## Components

- Inputs and selects: borderless, transparent background, ink text; global input padding overridden to the shared inset; no clear (X) on selects; dropdown menus flat (no border/shadow); Select text right-aligned globally.
- Buttons: Mantine `size="xs"`; `subtle` idle, `filled` active; never `light`. Labels stay constant: Play stays Play and lights up; Edit stays Edit and lights up in edit mode.
- Icon buttons: transparent, inherit ink, no background square; ActionIcon xs for row controls, sm for primary actions.
- Knob: flat SVG, arc track in pale stroke, arc in accent, needle in ink. Vertical drag (Shift fine), wheel, arrow keys, Home/End, double-click resets default. Label/value 0.72em, optional unit and log taper.
- Tables: no borders; muted lowercase heading row; row hover `--surface`; clickable rows cursor pointer; numeric columns right-aligned tabular; compact padding.
- Region grid: row background is the category colour; disabled rows pale grey; tokens above; headings aligned to content; `length` stepper on the right of the number.
- Effect units: full-width flat boxes in the target category colour; target picker is one searchable select grouped by category and channel; enable/disable is a power toggle per kind; params are knobs; canonical kind order filter, delay, reverb.
- Modals: flat `--surface` background, no shadow; actions right-aligned.
- Focus: `:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px }` (photos pattern); do not rely on browser default ring.

## Motion

- No decorative animation. Only short colour transitions (about 120ms ease) for state changes.
- Honour `prefers-reduced-motion` for any transition (photos pattern).
- Audio fades (15 ms gain ramps) are separate from visual transitions.

## Do not

- No borders, boxes, dividers, drop shadows, opacity or translucency washes.
- No pastel or tinted variants, no grey body/label text; muted only for table headings.
- No uppercase headings or bold faux headings; no filler copy, counts, status text or empty-state prose.
- No inline styles for layout or colour (data-driven category colour is the exception); no magic pixel values; no per-column padding fudges.
- Do not duplicate spec text across docs; link or point to the owning doc.

## Where it lives

- Tokens: `src/ui/src/index.scss`, `src/ui/src/styles/theme.ts`
- Global flat rules: `src/ui/src/index.scss`
- Components: `src/ui/src/components/` (Deck, Knob, RegionEditor, FxEditor), `src/ui/src/pages/`
- Design intent: DESIGN.md
