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

- Surface: `--bg #eae3d1` beige paper, `--surface #f3edde`, ink `--ink #3b3628`. Standard control fill `--control-bg` is `--bg` at 70% opacity so box colours show through slightly. Standard gap between large knobs `--knob-gap: 0.675em` (effects editor and deck/macro knob rows).
- Interaction: `--accent #2e2a22` very dark warm brown, `--accent-ink #1c1915`. Never purple and never a category colour.
- Semantic: `--error #883932` (C64 red), `--success #55a049` (C64 green).
- Disabled: `--pale-grey #e7e6e2`.
- Categories, saturated C64 primaries, hue-distributed: defaults live in `src/api/src/config/drycells.config.yml`; a `drycells.config.yml` in the drycells folder overrides them. Unknown categories use UI-only fallback `#d6268f`.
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
- Shared table standards live as global tokens: `--table-inset: 0.375rem` (input text padding / heading inset), `--table-gap: 0.4em` (cell gap), `--table-cell-x: 0.55em`, `--table-head-y: 0.2em`, `--table-head-gap: 0.35em`, `--table-row-y: 0.4em`. `.DataTable-head`, `.DataTable-row`, `.DataTable-th` (+ `--right`/`--center`) are the defaults used by both region and macro editor tables; `.DataTable-head--flush` removes the head bottom margin and bottom padding when header and rows share one background (macro panel), while the region header keeps the gap to the coloured row box. Component classes only set column tracks and special cells.
- Header and rows share one `grid-template-columns`; fixed sizes for controls derived from expected content; only the flexible column takes `minmax(..., 1fr)`.
- Alignment rules: numeric fields right-aligned; start field centred; text left; selects on `SelectField` modes (see Components); headings align with cell content (left headings get left inset, right headings get right inset, length heading is offset by stepper + gap + inset).
- Fluid spacing from the photos reference: `clamp()` for page padding and gaps when responsive layouts are added (photos breakpoints 560/900, CBR 450/900).
- Baseline alignment: icons sit on the text baseline (nudge with transform if needed, as photos does).

## Components

- Inputs and selects: borderless, beige component fill (`--control-bg`, 70% beige over colour boxes), ink text; global input padding overridden to the shared inset; no clear (X) on selects; popup menus (select/combobox/autocomplete/tag suggestions) are flat (no border/shadow) with solid paler beige `--surface` fill (like Play) + ink so they stand out from the page `--bg`, flush (`offset: 0`) and edge-aligned to the control (left edge for left-aligned fields, right edge for right-aligned fields). SelectField takes two orthogonal options: `mode` (`field` = stand-alone form control; `cell` = inline grid/table cell, compact chevron section) and `align` (`left` | `right`). The chevron always shows, on the side opposite the text alignment, and the input reserves that side for it — never hidden.
- Buttons: see "Tags, pills and buttons" below.
- Icon buttons: beige component fill (`--control-bg`, 70% beige over colour boxes) with ink icon at rest, hover `--surface`; ActionIcon xs for row controls, sm for primary actions.
- Knob: flat SVG — one surface (white) circle with a thin 2px mid-grey border and a small ink dot (≈6px, a few px in from the rim) marking position; no % ring or needle. Focus darkens the circle border. Fixed box: width is the dial `size` (default 48px); caption content never widens it — long labels clip, and the space + unit render at 60% font so values like `20.00 kHz` fit. Caption spans the full box width, using the whole available width (not size-to-content); the value edit input overlays the same caption box at full box width, so editing never changes the knob's footprint. Vertical drag (Shift fine), wheel, arrow keys, Home/End; double-click the dial resets default. Caption (label) sits below, snug and centred; the value crossfades in only while adjusting; double-click the caption to type a value (Enter commits, Escape/blur cancels). Label/value 0.72em, optional unit and log taper. `onChange` is live on every move/step; optional `onChangeEnd` fires once when an interaction finishes (pointer release, or each discrete keyboard/wheel/typed change). Discrete params use `EnumKnob` — same look, quantised to a fixed option set; the caption shows the option label while adjusting (not type-to-edit).
- MappedParamKnob: separate component for macro-owned effect params, sharing dial geometry (`knobMath.ts`), interaction logic (`knobInteraction.ts`) and `.Knob*` CSS with `Knob`; regular `Knob` doesn't carry mapped concepts. It looks mapped-owned (pale-grey body, ink dot, interactive cursor), draws one dim mapped-range arc as a centered circular dash at the dot path radius (derived directly from knob size), about 2px narrower than the dot diameter (4.8px at base size) in a softened muted grey, and shares Knob's caption behaviour: param label at rest, effective value flashing while adjusting (label remains aria/title); unit/space render at 60% and long labels clip to the fixed box. Touching it (drag/wheel/keys/typed value) inverse-maps to the owning macro position and redirects there; the dot has no local drag override, so it always reflects the macro's effective value (stays within the mapped arc) and follows macro motion live. Mapping row min/max use `CompactKnob`: at rest it fills the cell as a normal beige value field (formatted value + unit); click-drag replaces it with a normal 48px `Knob` overlaid centred on the field (absolute, no layout space); double-click edits the value inline. Deck macro knobs show their slug label at rest and `%` value while adjusting (regular `Knob` in play/deck mode; `MappedParamKnob` with a full 0–100% arc in edit mode). Cutoff values display as whole Hz below 1 kHz and kHz with two decimals from 1 kHz up (`1.00 kHz`, `12.00 kHz`), with the space+unit at 60% font.
- Tables: no borders; flush-stacked coloured region rows inside one 4px-rounded outer table box sized to content width and left-aligned with beige component insets; start/length stepper groups are single beige roundrects with the arrows inside the box; muted lowercase heading row (icon headers where compact); row hover `--surface`; clickable rows cursor pointer; numeric columns right-aligned tabular; compact padding.
- Region grid: row background is the category colour; disabled rows pale grey; tokens above; headings aligned to content; `length` stepper on the right of the number.
- Effect units: content-width (max 100%) flat boxes in the target category colour, left-aligned; changing a unit's category rewrites mapped targets `category:<old>.` → `category:<new>.`; target picker is a searchable select offering the unit's own category plus unused ones (one unit per category), Add effect picks the next free category used by regions (else any free), disabled when no category is free. Effect blocks stack in canonical order level → filter → delay → reverb: `PillToggle` for level/delay/reverb, `PillRadio` (`[ lo | band | hi | off ] filter`) for filter and nested prefilters; params in canonical order with wet last for delay/reverb (mix last for filter), driven by shared definitions. Tweakable-1 knobs use the standard 48px size; tweakable-2/3 knobs use ~90% (43px) with scaled captions and bottoms aligned; nested prefilter controls are small and hidden while the parent effect is off. Edits are sparse (minimal block on enable, only edited params written); params owned by an enabled macro mapping render as interactive `MappedParamKnob`s (pale-grey body, dim range arc, live effective value; touch redirects to the macro); disabled mappings leave the param as a static editable knob. Enable/disable uses pill toggles/radios (region rows keep checkboxes).
- Modals: flat `--surface` background, no shadow; actions right-aligned; used to confirm destructive or abandoning actions (delete category, discard edits).
- Focus: `:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px }` (photos pattern); do not rely on browser default ring.

## Tags, pills and buttons

Shared shape: small, flat, solid. Radius 4px (Mantine `defaultRadius`), no border, no shadow, no gradient, no opacity, no hover lift or scale. Text is 12px (Mantine `xs`) for controls and 0.7em / 500 for labels; icons 12-14px; inner gap 0.35em. Lowercase for tags and pills; buttons use sentence case and constant labels.

- Tags: one `Tag` component (`.Tag`), one look everywhere — shape, typography and the standard fill: solid `--accent` fill, `--bg` text, 0.8em / 600, radius 3px, padding 0.15em 0.45em. Variants are behaviour only:
  - display (static: index table rows, song meta, deck header) — standard fill, no interaction.
  - removable (edit tag field) — standard fill, X icon, click removes; hover `--accent-ink`.
  - filter (index tag cloud) — standard fill like every tag (accent fill, page text); hover `--accent-ink`; selected inverted (`--surface` fill, ink text), hover selected `--pale-grey`; `aria-pressed`.
- Tag size: default 0.8em for every tag; the index tag cloud overrides per tag count through the `--tag-size` custom property (bigger = used by more drycells).
- Tags are never category-coloured. The config page edits two **vocabularies** (allowed label lists), which are definition editing, not content tags: `.VocabPill` = inline-editable text input + remove icon, radius 3px, 0.8em / 600, shared by both; input and remove icon are integrated two-tone (transparent background, inherit the pill's fg) rather than separate control boxes; focus outlines the whole pill (`:focus-within`), never the inner input/icon. Category vocabulary terms are neutral beige pills (ink text; the colour group carries the colour) and draggable (`.VocabPill--drag`, grab cursor); style tag vocabulary terms use the content-tag colour scheme (`.VocabPill--tag`: accent fill, page text) — same colours as tags, but visibly an editable definition field rather than a selectable chip. `.VocabSuggestion` = surface fill button for unrecognised entries, click to add.
- Scene toggle pill (one selected per group): idle is transparent with ink text, hover gets `--surface` fill, selected is solid `--accent` with `--surface` text. Selection is shown by the fill, not by bold or an underline.
- Coloured boxes (region rows, effect units, macro tab/panel) have consistent 4px rounded outer corners; controls inside always sit on the standard beige control fill (`--control-bg`, 70%). Direct text on coloured boxes (macro column headings, open knob caption, config colour names) picks theme white (`--surface`) or black (`--ink`) by luminance.
- Shared effect controls: `PillToggle` (label inside pill; effect enable for level/delay/reverb; `aria-pressed`, on = accent fill, off = surface) and `PillRadio` (segmented radio options + label beside; `role=radiogroup`/radio, arrow-key navigation; filter/prefilter modes `lo | band | hi | off`). Both use flat 4px pills, focus outline, no borders/shadows.
- Secondary / idle button: beige component fill (`--control-bg`, 70% beige over colour boxes), ink text and icon; hover fills `--surface`. This covers Add region, Add effect, Delete, Cancel.
- Primary / active button: solid `--accent` background, `--surface` text and icon. This is also the lit state: Play while playing, Edit while editing, Save.
- Destructive confirm actions may use solid `--error` with `--surface` text; standard row/control icons (including delete) use the same ink fg and control fill as every other control.
- Disabled button: `--pale-grey` fill with ink text; never dimmed with opacity.
- Icon-only button: `IconButton` (raw button) or ActionIcon — beige component fill (`--control-bg`, 70% beige over colour boxes), ink icon, **pointer cursor**, hover `--surface` fill, focus ring; active/lit solid `--accent` with `--surface` icon.
- A pill may use a category colour only when it literally labels that category (same fill rule as region rows, ink text). Otherwise category colours stay out of buttons.
- Focus: `:focus-visible` outline 2px ink offset 3px on every button, pill and tag.
- Never use Mantine `variant="light"` (pastel tint) or bordered/outline variants.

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
- MacroEditor: macro knob row with a plain filled disclosure triangle (`Play` filled) at the top-left of each tab (ink; rotates 90° when open; no box/border; contrast-safe on an open coloured tab; 24px hit area with equal top/left offset); the open macro's knob/triangle sit in a flush rounded tab (half `--knob-gap` horizontal padding, so successive tab boxes touch while dial spacing stays standard) coloured with the blended target category colours (unique mapping categories including disabled, equal weight, exact color for one, surface for none) connected to a same-fill rounded panel (top-left radius removed while the first macro is open). All controls inside (slug input, mapping rows checkbox/number inputs/target select/min-max knobs/delete, Add mapping) use the global beige component fill + ink; panel column headings and the open knob's label/value sit directly on the colour and use the contrast-safe theme ink (`contrastColor`: `--surface` or `--ink`). Mapping rows are compact: enabled checkbox, target select (~180px), larger centred min/max CompactKnob fields, curve, start pos, end pos, delete. The slug field and target column are ~180px; tables/boxes hug their content width and align left. Taken targets stay in expected position in the target dropdown but are muted/disabled.
- Components: `src/ui/src/components/` (Deck, Knob, MappedParamKnob, RegionEditor, FxEditor, MacroEditor), `src/ui/src/pages/`
- Design intent: DESIGN.md
