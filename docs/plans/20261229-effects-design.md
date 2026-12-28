# Effects design (2026-12-29)

Status: intended-state draft. Order: level → filter → delay → reverb.

## Shared model

- One effect unit per category; canonical chain/editor order: level → filter → delay → reverb.
- Presence enables an effect.
- Delay and reverb standard layout: prefilter + send + mix (mix still tunes).
- Per-param definition: name, range/display, default, tweakable, preset.
- Param order:
  - Common tweakable/mappable params prioritised left/first.
  - Config and less common or less tweakable params in middle.
  - Mix last.

Table schema:

| Column | Meaning |
|---|---|
| `Param` | Intended yml key. `prefilter.*` = nested/shared block. `a / b` = naming open. |
| `Role` | What the control does in the effect / signal path. |
| `Range; display` | Values/options + taper; display format optional after `;`. Enums/options live here. |
| `Default` | Intended value on enable / missing key. `Open` = undecided. |
| `Tweakable` | `1` popular macro target · `2` available · `3` avoid. |

Notes live as bullets below each table, keyed by param.

## 1. Level

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `level` | perform fader | 0–1; % | 1 | 1 |
| `gain` | trim | -24..+24 dB; dB | 0 dB | 3 |

- `level`: macro level moves/fades.
- `gain`: adjustment only, not performance.
- Open: keys/labels (`level`/`fader`, `gain`/`trim`); order inside level; gain taper; relation to deck master level.

## 2. Filter

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `mode` | filter type | lowpass / bandpass / highpass | lowpass | 3 |
| `cutoff` | frequency | 20–20000 Hz, log; Hz | 2000 Hz (open: nicer default) | 1 |
| `q` | resonance | 0.1–20 | 1 | 2 |

- `cutoff`: preset sweep range, not full spec.
- Insert only, no send/mix.
- Open: cutoff default + preset; param order.

## 3. Delay

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `prefilter.*` | input tone | shared prefilter: params open | Open | 2 |
| `time` | delay time | 1/16, 1/8, 3/16, 1/4, 3/8, 1/2, 3/4, 1, 2/1, 4/1 (beats); division | 3/16 | 3 |
| `feedback` | feedback | 0–1; % | 40% | 1 |
| `send` | send amount | 0–1; % | Open | 1 |
| `mix` | wet/dry tune | 0–1; % | 15% | 2 |

- `prefilter`: same design as reverb.
- `send`: main macro lever for delay amount.
- Open: prefilter params/defaults; send vs mix semantics; insert/send mode; send/feedback defaults + presets.

## 4. Reverb

| Param | Role | Range; display | Default | Tweakable |
|---|---|---|---|---|
| `prefilter.*` | input tone | shared prefilter: params open | Open | 2 |
| `length` / `decay` | tail length | single performable time control, TBD | Open | 1 |
| `size` | space/character (if kept) | 0–1; % | Open | 2 |
| `send` | send amount | 0–1; % | Open | 1 |
| `mix` | wet/dry tune | 0–1; % | 30% | 2 |

- `prefilter`: same design as delay.
- `length`/`decay`: replace/absorb current size+decay; performable.
- `send`: main macro lever (e.g. Wet Paint).
- Open: length/decay vs size shape; send default; prefilter; send vs mix; presets.

## Cross-effect

- Param order in block: prefilter → main character → `send` → `mix` last.
- Insert vs send mode / unit type: define delay/reverb routing with both send and mix.
- Tweakable summary: level 1/gain 3; filter cutoff 1, q 2, mode 3; delay feedback+send 1, prefilter+mix 2, time 3; reverb length+send 1, prefilter+size+mix 2.
- Defaults + presets: settle per param, notably cutoff default/preset, prefilter, send amounts, reverb length.

## todo / open
- Filter type as dropdown vs. knob.
