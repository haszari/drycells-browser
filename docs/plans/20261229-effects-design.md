# Effects design (2026-12-29)

Status: intended-state draft. Order: level → filter → delay → reverb.

## Effects principles

- One effect unit per category; canonical chain/editor order: level → filter → delay → reverb.
- Presence enables level/delay/reverb effects; filter enable is its mode pill-radio (`off` bypasses).
- Delay and reverb standard layout: prefilter + send + wet (wet trims output).
- Delay/reverb `send`/`wet` routing: parallel wet-send, dry unity — `out = in + (in * send → prefilter → effect) * wet`. `send` adjusts input to effect/prefilter/feedback loop; `wet` trims output after effect.
- Per-param definition: name, range/display, default, tweakable, preset.
- Param order:
  - Common tweakable/mappable params prioritised left/first.
  - Config and less common or less tweakable params in middle.
  - Mix last.
- Two knob sizes based on tweakability:
  - 1 = current knob size
  - 2/3 = 70% of current knob size, value field aligned, bottom of knob aligned with full size knobs

Table schema:

| Column | Meaning |
|---|---|
| `Param` | Intended yml key. `prefilter.*` = nested/shared block. `a / b` = naming open. |
| `Role` | What the control does in the effect / signal path. |
| `Range; display` | Values/options + taper; display format optional after `;`. Enums/options live here. |
| `Default` | Intended value on enable / missing key. `Open` = undecided. |
| `Tweakable` | `1` popular macro target · `2` available · `3` avoid. |

Table row order is param display order in UI.

## Macro mapping defaults

- Each param preset defines default mapping `range` and `curve`; `segment` has no preset.
- Presets defined for tweakable 1 and 2 params only; tweakable 3 params remain selectable with fallback mapping `range = full param range`, `curve = 0`.
- New mapping: `range` and `curve` from target param preset; `segment = [0, 1]`.
- Changing an existing mapping's target:
  - same param type (same param key, e.g. `cutoff` on another effect unit): keep all mapping values, only target changes.
  - different param type: apply new target's preset `range` and `curve`; keep existing `segment` unchanged.
- Macro target dropdown order: tweakable ascending (1, then 2, then 3), then unit type order level → filter → delay → reverb, then hierarchy (top-level unit params before nested prefilter params), then param display order.

### Mapping presets

| Param | Preset range; display | Curve |
|---|---|---|
| level `fader`, filter `mix`, delay `send`, delay `wet`, reverb `send`, reverb `character`, reverb `wet`, prefilter `mix` | 0–1; % | 0 |
| filter `cutoff`, prefilter `cutoff` | 200–12000 Hz | -5 |
| filter `q`, prefilter `q` | 0.7–8 | 0 |
| delay `feedback` | 0–1; % | 0 |
| reverb `decay` | 0.1–8 s | 0 |

## Effect UI controls (shared component library)

- Shared standard components: `PillToggle` (effect enable toggle, label inside pill) and `PillRadio` (segmented mode radio, label beside).
- Pill styling/behaviour follows app pill conventions: flat, solid active fill, hover/focus states, no borders/shadows.
- Filter mode uses `PillRadio`, replacing the effect name/checkbox toggle:

```
[ level ]
[ lo | band | hi | off ] filter
[ delay ]
[ reverb ]
```

- `level`, `delay`, `reverb` use `PillToggle` (`[ level ]`, `[ delay ]`, `[ reverb ]`).
- Filter/prefilter `off` bypasses the filter; selecting a mode enables it.
- Prefilter module inside delay/reverb uses the same `PillRadio` filter control.

## 1. Level

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `fader` | performable/mappable part level, pre-effects | 0–1; % | 1 | 1 |
| `gain` | trim | -24..+24 dB, linear, step 0.5; dB | 0 dB | 3 |

- `gain`: adjustment only, not performance.
- Deck master level stays separate; this `level` block is per-category pre-effects.

## 2. Filter

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `mode` | filter type | off / lowpass / bandpass / highpass; lo / band / hi / off | lowpass | 3 |
| `cutoff` | frequency | 20–20000 Hz, log; Hz | 20000 | 1 |
| `q` | resonance | 0.1–20 | 1 | 2 |
| `mix` | wet/dry adjust, smooth enable | 0–1; % | 100% | 2 |

- `mix`: full wet/dry crossfade `out = in * (1 − mix) + filtered(in) * mix`; 0 = dry bypass, 100% = full filter (smooth enable).

## Prefilter module for delay + reverb

Same params, wet/dry `mix` law and `off` mode as filter above. Defaults live in each using effect's row.

- Nested/secondary module: params are tweakable 2 (mode 3), UI renders its controls with small knobs, and macro target dropdown sorts its items after the unit's top-level params.

## 3. Delay

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `send` | adjust input signal to delay unit | 0–1; % | 1 | 1 |
| `feedback` | feedback | 0–1; % | 50% | 1 |
| `time` | delay time | 1/16, 1/8, 3/16, 1/4, 3/8, 1/2, 3/4, 1, 2/1, 4/1 (beats) | 3/16 | 3 |
| `filter.*` | filter input signal to delay unit |  | mode=off, cutoff=20000Hz, q=1, mix=100% | 2 |
| `wet` | wet level | 0–1; % | 25% | 2 |

## 4. Reverb

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `send` | adjust input signal to reverb unit | 0–1; % | 1 | 1 |
| `decay` | tail length | 0.1–8 s, linear; s | 8s | 1 |
| `character` | density/texture morph: 0 dense/smooth/plate-like → 1 sparse/diffuse/roomy (allpass diffusion, damping, early-reflection density) | 0–1; % | 80% | 2 |
| `filter.*` | filter input signal to reverb unit |  | mode=highpass, 350Hz, q=0.75, mix=100% | 2 |
| `wet` | wet level | 0–1; % | 25% | 2 |

- Algorithm: convolution reverb with a lazy cached stereo IR bank (4 character profiles × 4 decay bands up to 8 s), two ConvolverNodes crossfading on param changes, and an internal 4-beat tempo-synced feedback-delay echo above 50% decay (up to 25% feedback) for large hall/huge snare tails; Freeverb module remains as an alternative engine constant. See [reverb architecture options](./20261229-reverb-architecture-options.md).

## todo / open

- Reverb sound quality: convolution IR bank is now active (was too ringy with native Freeverb); revisit FDN/Dattorro (AudioWorklet) or IR bank tuning after listening tests.
