# Effects implementation plan (2026-12-29)

Status: implemented (2026-12-29); post-implementation review done. Design: [effects design](./20261229-effects-design.md); reverb: [reverb architecture options](./20261229-reverb-architecture-options.md).

## 1. Standards / constants / defaults in code

- New shared module `src/shared/effects.ts` (decided) is the single reference for effect definitions, types, defaults, tweakable classes and presets, used by API canonicalizer/migration script, UI, engine, macro editor and tests:
  - effect order `level → filter → delay → reverb`;
  - per kind/module: param key, label, UI control (knob or pill-radio), options, min/max/step/unit/scale/log/decimals, default, tweakable (1/2/3), macro targetable, preset `{ range, curve }`;
  - shared prefilter module definition, with per-effect defaults (delay `off/20000/q1/mix100`; reverb `highpass/350/q0.75/mix100`);
  - helpers: effect/prefilter defaults, target list builder (ordering + labels + presets), last target, target param-key parser, target preset lookup.
- Build plumbing for shared module: API `tsconfig` `rootDir`/`outDir` + `package.json` build/start paths and config copy adjusted so `src/shared` compiles; UI Vite `server.fs.allow`/relative import resolves outside `src/ui`; verify api/ui tsc/build/dev.
- Remove `FX_DEFAULTS` duplication from `engine.ts`; engine construction fallbacks, FX editor defaults and macro presets all read shared definitions. UI types re-export/import shared effect types; API types mirror shared.
- Update mirrored types in `src/ui/src/data/types.ts` and `src/api/src/types.ts`: `LevelParams`, `FilterParams`, `PrefilterParams`, `DelayParams`, `ReverbParams`, `EffectUnit` with `level/filter/delay/reverb`, nested prefilter.
- API canonicalization (`src/api/src/lib/drycellStore.ts`): new kinds/params, canonical key order (`level, filter, delay, reverb`; params in display order; prefilter nested `filter`), new schema only (no runtime legacy aliases); shared definitions imported from `src/shared/effects.ts`.
- Canonical export does not save defaults: preserve only present (user-authored) params, in canonical key order; allow empty effect kind blocks (`delay: {}` = enabled at defaults); resolve missing params from shared definitions in engine/UI/macro targets. Unknown/custom keys kept after known keys if supported.
- One-time migration script translates existing sidecars to the new schema (`delay.timeBeats → time`, `reverb.size → character`) and rewrites macro target paths (`delay.timeBeats → delay.time`, `reverb.size → reverb.character`, nested prefilter targets); does not inject missing new defaults; run once locally, then old shapes are unsupported.
- Add pure tests/headless checks for definitions: target ordering, presets, defaults, canonicalization.

## 2. Effects units implementation

- Rework `buildUnitChain` / `applyFxParam` / `FxLive` in `engine.ts` for the new block model:
  - chain order level → filter → delay → reverb; each unit's blocks route per design.
  - `level`: fader (0–1 linear) × gain (`10^(dB/20)`, -24..+24) pre-effects; live AudioParam.
  - `filter`: input → dry gain (`1-mix`) + Biquad → wet gain (`mix`) → sum; mode sets Biquad type (`off` bypasses); cutoff/q/mix live.
  - `delay`: block `out = in + (in * send → prefilter → delay line → feedback loop) * mix`; dry unity; `filter` module = same wet/dry crossfade prefilter + `off` mode; time tempo-dependent; send/feedback/prefilter/mix live.
  - `reverb`: block `out = in + (in * send → prefilter → Freeverb core) * mix`; dry unity; Freeverb core 100% wet; character = density/texture morph (B).
- Freeverb core (`src/ui/src/audio/freeverb.ts` or engine module), native Web Audio graph (decided; AudioWorklet revisit later per options doc):
  - 8 parallel lowpass-feedback comb filters + 4 series allpass per channel; stereo spread 23 samples; delay lengths from Freeverb tunings scaled by sample rate.
  - `decay` 0.1–20 s (default 8 s) → comb feedback from RT60 (`g ≈ 10^(-3 * delaySec / RT60)`, clamped stable); damping in comb loop.
  - `character` 0–1 (default 80%) → density/texture: damping, allpass diffusion, early-reflection density; smooth AudioParam updates; no delay-length changes (avoids pitch glide).
  - Input mono sum / stereo output via splitter/merger (or channelCount downmix); normalise wet output to avoid clipping; extend `FakeAudioContext` for any new node types used.
  - Keep topology rebuild rules: enable/disable an effect kind rebuilds bus make-before-break; param changes stay live.
- `applyFxParam` / `setFxParamByTarget` support nested prefilter paths (`delay.filter.cutoff`, etc.) and macro target paths for all new params; update `deckController` macro target parsing/application.
- Update engine/deck tests for new defaults/routing; add Freeverb graph/param tests; keep audio validation manual.

## 3. UI changes

- New shared components in `src/ui/src/components/`: `PillToggle` (effect enable toggle; label inside pill; `aria-pressed`) and `PillRadio` (segmented radio; options; label beside; `role=radiogroup`/`radio`, `aria-checked`). Shared pill styling in `index.scss` following existing flat pill rules (accent active fill, surface/ink idle, focus outline, no borders/shadows).
- `FxEditor` layout per effect unit, canonical order `level, filter, delay, reverb`:
  - `level`: `[ level ]` PillToggle; knobs `fader` then `gain` when on.
  - `filter`: `[ lo | band | hi | off ] filter` PillRadio; off removes the filter block (absence = off); selecting a mode creates defaults; knobs `cutoff`, `q`, `mix` when on.
  - `delay`: `[ delay ]` PillToggle; knobs `send`, `feedback`, `time`, then nested prefilter module (`PillRadio` + small knobs `cutoff`, `q`, `mix`), then `mix` last.
  - `reverb`: `[ reverb ]` PillToggle; knobs `send`, `decay`, nested prefilter, `character`, `mix` last.
  - Param rendering driven by definitions (no hardcoded per-effect fields); remove Checkbox.
  - Knob sizes by tweakability: 1 = current 46px; 2/3 = 70% (~32px) with value fields aligned and knob bottoms aligned; prefilter controls small (nested/tweakable 2); CSS tokens/classes, no per-usage inline sizing.
  - Sparse persistence: enabling level/delay/reverb writes minimal block (e.g. `delay: {}`), enabling filter writes selected mode; editing a param writes only that param; defaults resolved in UI/engine when omitted. Nested prefilter params omitted until edited; effective mode from shared defaults (delay off, reverb highpass).
  - Keep unit category selector/colour and Add effect/remove unit behaviour.
- Section labels/layout follow design `[ level ] / [ lo|band|hi|off ] filter / [ delay ] / [ reverb ]`; nested prefilter visually subordinate.
- Update style-guide docs; no migration of existing deck scene/trigger pills required unless straightforward to use shared pills later.

## 4. Improved add mapping / smart defaults

- `fxTargets(effects)` ordered: tweakable 1→2→3, then unit order level→filter→delay→reverb, then top-level params before nested prefilter params, then display order. Include target value (`category:<cat>.<kind>.<param>`), label, param key, tweakable, preset range/curve. Nested prefilter params are listed only when parent delay/reverb exists and prefilter `mode != off`; top-level filter params only when filter block exists.
- New mapping: range/curve from target preset; segment `[0, 1]`.
- Retarget mapping: same param key (e.g. cutoff on another unit/prefilter) preserves range/curve/segment, changes target only; different param key applies new preset range/curve, keeps segment.
- Tweakable 3: remains selectable, fallback range = full param spec range, curve 0.
- Default target for `Add macro` / `Add mapping`: first tweakable-1 target in target dropdown order (current phase). Future roadmap: default to last touched/adjusted effect param.
- Presets in metadata (cutoff [200,12000]/-5; q [0.7,8]/0; decay [0.1,20]/0; all 0–1 params [0,1]/0; feedback [0,1]/0).
- No FX-side add-macro control this pass: presets apply when adding/changing mappings in MacroEditor target selector.
- Tests for target ordering, labels, presets, retarget rules; update MacroEditor UI target labels/layout for nested targets.

## 5. Review / polish

- Update docs: `docs/data-format.md`, `docs/schema-example.yaml`, `docs/architecture.md`, `docs/decisions.md` (new ADR), `docs/style-guide.md`, `USAGE.md`, `TODO.md`.
- Typecheck api/ui, `npm test` ui, `npm run build` ui; add API canonicalize headless check for new schema/migration.
- Holistic review: remove obsolete code/constants, check topology/rebuild behaviour, param ordering consistency, macro targets, test coverage; manual browser validation (effects audible, live params/macros, knob sizes/pills, mobile/touch sanity).

## Gaps / key questions

- All implementation questions resolved.
