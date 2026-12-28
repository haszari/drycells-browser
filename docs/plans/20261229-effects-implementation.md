# Effects implementation plan (2026-12-29)

Status: implementation plan. Design: [effects design](./20261229-effects-design.md); reverb: [reverb architecture options](./20261229-reverb-architecture-options.md).

## 1. Standards / constants / defaults in code

- `src/ui/src/data/fxParams.ts` is the single reference for effect definitions, used by engine, FX editor, macro editor and tests:
  - effect order `level → filter → delay → reverb`;
  - per kind/module: param key, label, UI control (knob or pill-radio), options, min/max/step/unit/scale/log/decimals, default, tweakable (1/2/3), macro targetable, preset `{ range, curve }`;
  - shared prefilter module definition, with per-effect defaults (delay `off/20000/q1/mix100`; reverb `highpass/350/q0.75/mix100`);
  - helpers: effect/prefilter defaults, target list builder (ordering + labels + presets), last target, target param-key parser, target preset lookup.
- Remove `FX_DEFAULTS` duplication from `engine.ts`; engine construction fallbacks, FX editor defaults and macro presets all read the same definitions.
- Update mirrored types in `src/ui/src/data/types.ts` and `src/api/src/types.ts`: `LevelParams`, `FilterParams`, `PrefilterParams`, `DelayParams`, `ReverbParams`, `EffectUnit` with `level/filter/delay/reverb`, nested prefilter.
- API canonicalization (`src/api/src/lib/drycellStore.ts`): new kinds/params, canonical key order (`level, filter, delay, reverb`; params in display order; prefilter nested `filter`), lenient legacy migration. No shared package between api/ui builds; UI metadata is authoritative, API mirrors schema order/defaults (same as types mirror).
- Add pure tests/headless checks for definitions: target ordering, presets, defaults, canonicalization.

## 2. Effects units implementation

- Rework `buildUnitChain` / `applyFxParam` / `FxLive` in `engine.ts` for the new block model:
  - chain order level → filter → delay → reverb; each unit's blocks route per design.
  - `level`: fader (0–1 linear) × gain (`10^(dB/20)`, -24..+24) pre-effects; live AudioParam.
  - `filter`: input → dry gain (`1-mix`) + Biquad → wet gain (`mix`) → sum; mode sets Biquad type (`off` bypasses); cutoff/q/mix live.
  - `delay`: block `out = in + (in * send → prefilter → delay line → feedback loop) * mix`; dry unity; `filter` module = same wet/dry crossfade prefilter + `off` mode; time tempo-dependent; send/feedback/prefilter/mix live.
  - `reverb`: block `out = in + (in * send → prefilter → Freeverb core) * mix`; dry unity; Freeverb core 100% wet; character = density/texture morph (B).
- Freeverb core (`src/ui/src/audio/freeverb.ts` or engine module), native Web Audio graph for now:
  - 8 parallel lowpass-feedback comb filters + 4 series allpass per channel; stereo spread 23 samples; delay lengths from Freeverb tunings scaled by sample rate.
  - `decay` 0.1–20 s (default 8 s) → comb feedback from RT60 (`g ≈ 10^(-3 * delaySec / RT60)`, clamped stable); damping in comb loop.
  - `character` 0–1 (default 80%) → density/texture: damping, allpass diffusion, early-reflection density; smooth AudioParam updates; no delay-length changes (avoids pitch glide).
  - Input mono sum / stereo output via splitter/merger (or channelCount downmix); normalise wet output to avoid clipping; extend `FakeAudioContext` for any new node types used.
  - Keep topology rebuild rules: enable/disable an effect kind rebuilds bus make-before-break; param changes stay live.
- `applyFxParam` / `setFxParamByTarget` support nested prefilter paths (`delay.filter.cutoff`, etc.) and macro target paths for all new params; update `deckController` macro target parsing/application.
- Update engine/deck tests for new defaults/routing; add Freeverb graph/param tests; keep audio validation manual.
- Legacy param migration in canonicalize/engine fallbacks: old `delay.timeBeats`, old `reverb.size`, missing new params (see Gaps).

## 3. UI changes

- New shared components in `src/ui/src/components/`: `PillToggle` (effect enable toggle; label inside pill; `aria-pressed`) and `PillRadio` (segmented radio; options; label beside; `role=radiogroup`/`radio`, `aria-checked`). Shared pill styling in `index.scss` following existing flat pill rules (accent active fill, surface/ink idle, focus outline, no borders/shadows).
- `FxEditor` layout per effect unit, canonical order `level, filter, delay, reverb`:
  - `level`: `[ level ]` PillToggle; knobs `fader` then `gain` when on.
  - `filter`: `[ lo | band | hi | off ] filter` PillRadio; knobs `cutoff`, `q`, `mix` when mode != off; off bypasses.
  - `delay`: `[ delay ]` PillToggle; knobs `send`, `feedback`, `time`, then nested prefilter module (`PillRadio` + small knobs `cutoff`, `q`, `mix`), then `mix` last.
  - `reverb`: `[ reverb ]` PillToggle; knobs `send`, `decay`, nested prefilter, `character`, `mix` last.
  - Param rendering driven by definitions (no hardcoded per-effect fields); remove Checkbox.
  - Knob sizes by tweakability: 1 = current 46px; 2/3 = 70% (~32px) with value fields aligned and knob bottoms aligned; prefilter controls small (nested/tweakable 2); CSS tokens/classes, no per-usage inline sizing.
  - Keep unit category selector/colour and Add effect/remove unit behaviour.
- Section labels/layout follow design `[ level ] / [ lo|band|hi|off ] filter / [ delay ] / [ reverb ]`; nested prefilter visually subordinate.
- Update style-guide docs; no migration of existing deck scene/trigger pills required unless straightforward to use shared pills later.

## 4. Improved add mapping / smart defaults

- `fxTargets(effects)` ordered: tweakable 1→2→3, then unit order level→filter→delay→reverb, then top-level params before nested prefilter params, then display order. Include target value (`category:<cat>.<kind>.<param>`), label, param key, tweakable, preset range/curve.
- New mapping: range/curve from target preset; segment `[0, 1]`.
- Retarget mapping: same param key (e.g. cutoff on another unit/prefilter) preserves range/curve/segment, changes target only; different param key applies new preset range/curve, keeps segment.
- Tweakable 3: remains selectable, fallback range = full param spec range, curve 0.
- `lastFxTarget` / default Add macro/Add mapping target updated for new effect order (see Gaps).
- Presets in metadata (cutoff [200,12000]/-5; q [0.7,8]/0; decay [0.1,20]/0; all 0–1 params [0,1]/0; feedback [0,1]/0).
- Tests for target ordering, labels, presets, retarget rules; update MacroEditor UI target labels/layout for nested targets.

## 5. Review / polish

- Update docs: `docs/data-format.md`, `docs/schema-example.yaml`, `docs/architecture.md`, `docs/decisions.md` (new ADR), `docs/style-guide.md`, `USAGE.md`, `TODO.md`.
- Typecheck api/ui, `npm test` ui, `npm run build` ui; add API canonicalize headless check for new schema/migration.
- Holistic review: remove obsolete code/constants, check topology/rebuild behaviour, param ordering consistency, macro targets, test coverage; manual browser validation (effects audible, live params/macros, knob sizes/pills, mobile/touch sanity).

## Gaps / key questions

- **G1 Yml schema + migration** (needs confirm): canonical keys `level: {fader,gain}`; `filter: {mode,cutoff,q,mix}`; `delay: {send,feedback,time,filter:{mode,cutoff,q,mix},mix}`; `reverb: {send,decay,filter:{...},character,mix}`. Rename `delay.timeBeats → time` (accept legacy alias, migrate macro targets `delay.timeBeats → delay.time`); old reverb `size` → `character` (accept legacy; drop size on export); fill/order missing new params on canonical export? Recommend: order known keys canonically, migrate/drop legacy, keep missing params omitted (engine/UI defaults apply) or fill defaults — decide.
- **G2 Filter off representation**: recommend top-level `filter` absent = off; off pill removes block (selecting a mode creates defaults); nested prefilter always present with per-effect defaults (delay off, reverb highpass). Macro target list includes kinds present; prefilter params selectable when parent delay/reverb present even if prefilter mode off? Recommend include.
- **G3 Freeverb implementation**: recommend native Web Audio node graph (existing engine/fake tests, no worklet async); if quality/perf poor, revisit AudioWorklet per reverb options doc. Character mapping detail (damping/allpass/early reflection densities) tuned during implementation; no delay-length changes.
- **G4 Metadata sharing**: no shared package between api/ui; UI `fxParams.ts` reference + API canonicalizer mirror. If strict single source needed, would need build/package change — recommend mirror for now.
- **G5 Default target for Add macro/Add mapping**: current `lastFxTarget` picks last effect kind/param. With new order + nested prefilter, decide: last top-level target (e.g. reverb mix) or last selectable in dropdown order (could be nested prefilter). Recommend last top-level selectable target; Add mapping target can still be changed.
- **G6 FX-side add-macro affordance**: design mentions adding macros from an effect param with presets; current UI only adds mappings from MacroEditor target selector. Is a per-param “add macro/mapping” control in FX editor needed this pass, or presets applied only on target selection/new mapping? Recommend defer FX-side affordance unless required; preset rules work from target selector.
- **G7 Canonical export effect param filling**: same as G1 — do we write all new defaults into sidecars on save or preserve omitted params? Existing canonical export preserves partial params; recommend preserve omitted (engine/UI fallback defaults) unless design wants full blocks.
