# Reverb architecture options (2026-12-29)

Decision for now: **Freeverb-style algorithmic reverb**. Revisit later against FDN / Dattorro / convolution if quality or performability needs change. Design params live in [effects design](./20261229-effects-design.md).

Requirements driving the choice: per-category reverb block with prefilter + send + mix; performable `decay` (tweakable 1) and `character` (tweakable 2) smoothly adjustable while playing; no per-move impulse buffer regeneration; works in browser Web Audio and headless tests.

## Options

### 1. Convolution (generated/loaded impulse response)

- `ConvolverNode` + `AudioBuffer` IR (Web Audio standard).
- `decay` = IR envelope/RT60 length; `character` = IR profile (early reflections, density, damping, size).
- Any change to decay/character requires regenerating/replacing the IR; expensive on main thread and costly for live knob drag. Continuous character morph hard; workarounds need cached IR crossfades or multiple convolvers.
- Good for fixed rooms/plates and realistic sampled spaces; poor fit for macro-tweakable decay/character.
- Reference: MDN `ConvolverNode` / `buffer` / `normalize`.

### 2. Freeverb / Schroeder-Moorer (chosen)

Topology per channel:
- Input: mono sum `(L + R) * gain` (Freeverb source).
- **8 parallel lowpass-feedback comb filters** (LBCF), outputs summed.
- **4 series allpass filters** after the comb sum.
- Right channel duplicates all 12 delay lines with `stereospread = 23` samples.
- Output mixes stereo reverberator outputs with dry (`wet1`, `wet2` for stereo separation).

Core formulas from CCRMA:
- LBCF: `H(z) = z^-N / (1 - f * (1-d)/(1-d z^-1) * z^-N)`. `d` is one-pole damping; `f` is feedback (roomsize).
- Freeverb source defaults: `initialroom=0.5`, `scaleroom=0.28`, `offsetroom=0.7` → `f = 0.5*0.28+0.7 = 0.84`; `initialdamp=0.5`, `scaledamp=0.4` → `d = 0.2`.
- `f` sets low-frequency T60; larger `f` = longer reverb (`f < 1` required, GUI max ~0.98). `d` controls how fast T60 shortens with frequency.
- Allpass approximation used by Freeverb: `N,g ≈ (-1 + (1+g)z^-N)/(1 - g z^-N)`; default `g=0.5` (true allpass only at golden ratio `g≈0.618`).
- Common 44.1 kHz comb tunings: 1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617 samples; allpass tunings: 556, 441, 341, 225 samples. Scale delay lengths for other sample rates.

Consequences:
- Continuous decay = smooth feedback gain update (real-time friendly).
- Character = map to damping, allpass diffusion, stereo spread, pre-delay/room scale; continuous.
- Native Web Audio graph is possible (DelayNode + GainNode + BiquadFilterNode). Delay time changes for character/room-size can cause pitch/zipper artefacts while moving; damp/feedback changes are smooth. Could also run the Freeverb DSP in an AudioWorklet for sample-accurate delay interpolation and only one node per reverb.
- Cheap CPU/memory; classic sound; can be metallic at extremes; less lush than high-order FDN/Dattorro.

### 3. Feedback Delay Network (FDN)

- N parallel delay lines with unitary/Hadamard feedback mixing matrix, per-line attenuation/damping filters, input/output vectors, optional allpass input diffusion.
- `decay` via RT60-derived feedback coefficients (`g = 10^(-3 * delaySec / RT60)`); `character` via delay lengths, damping, diffusion, matrix/density.
- Modern DAW/plugin standard for smooth performable reverb; excellent echo density; more implementation complexity (matrix mixing, fractional delay interpolation, stability).
- Native Web Audio matrix graph is node-heavy; AudioWorklet is common implementation.
- References: Schlecht/Habets lossless FDN; Rocchesso/Smith; CCRMA lossless feedback matrix; WASPAA 2019 modes paper.

### 4. Dattorro plate (1997)

- Figure-8 allpass/comb network with modulated diffusers, input diffusion, decay/damping; plateau/plate character.
- Excellent for smooth musical plate/hall; continuous decay/damping/pre-delay.
- More complex topology/modulation than Freeverb; AudioWorklet/native DSP implementation; reference paper linked below.

### 5. Hybrid / cached IR crossfade

- Generate multiple IRs across decay/character ranges, crossfade two convolvers; or algorithmic early reflections + convolution tail.
- Convolution quality with smoother macros; CPU/memory and crossfade phasing issues. Not chosen.

## Comparison

| Approach | Live decay | Live character | Quality | Web Audio fit | Complexity |
|---|---|---|---|---|---|
| Convolution IR | needs IR rebuild | needs profile/IR swap | realistic spaces | ConvolverNode | low DSP, high live-change cost |
| Freeverb (chosen) | smooth feedback gain | smooth damp/diffusion/spread; delay changes need care | classic, can be metallic | native nodes or worklet | medium |
| FDN | smooth | smooth | high, modern standard | worklet preferred | high |
| Dattorro | smooth | smooth | high plate/hall | worklet preferred | high |
| Hybrid/cached IR | crossfades | crossfades | high if tuned | multiple convolvers | high |

## Resume notes for Freeverb implementation

- Parameter mapping still to finalise in [effects design](./20261229-effects-design.md):
  - `decay` default 8s; define range/display/taper and mapping to `f` (roomsize/T60). Freeverb `f` itself is not linear T60; derive `f` from target RT60 and comb delay length, e.g. per-comb `g = 10^(-3*delaySec/RT60)` with damping applied.
  - `character` 0–1 default cavernous/80%: define booth→cathedral mapping across damping `d`, allpass diffusion, stereo spread, pre-delay/room scale (note `send`/prefilter/mix are external to Freeverb core).
- Implementation choice: native Web Audio node graph (fits existing fake-audio tests) vs AudioWorklet DSP core (better delay interpolation/CPU). Existing reverb unit is per-category bus in `buildUnitChain` / `applyFxParam`.
- Prefer pure Freeverb DSP core with injectable context/time if native graph; tests can drive virtual clock/fake context. Avoid per-move IR/buffer allocation; all param updates via existing `setParamAt` / scheduled ramps.
- Watch for DelayNode pitch glide when character changes delay lengths live; smooth/ramp or crossfade, or use worklet fractional delay lines.
- Stereo: Freeverb doubles delay lines with +23 sample spread; mono categories still need stereo/bus output; check existing bus routing (mono/stereo channels in deck).

## Current implementation (2026-12-29)

- Active reverb engine is IR-bank convolution (`reverb/irBankConvolution.ts`): lazy cached stereo IR bank, 4 character profiles (plate/room/hall/cathedral) × 4 decay bands (0.3/1/3/8 s), two ConvolverNodes with 200 ms gain crossfade on band/profile changes. Freeverb (`reverb/freeverb.ts`) and noise-impulse convolution (`reverb/noiseImpulseConvolution.ts`: one ConvolverNode with regenerated filtered-noise exponential-decay impulse) sit alongside as dormant standalone modules — not imported by the active reverb index, direct-tested only, not in the app bundle.
- Still to revisit after listening: IR bank tuning/density, smoother character/decay morph (more bands or multi-convolver interpolation), max decay cap, or FDN/Dattorro AudioWorklet if better wash/continuous performance needed.

## References

- CCRMA Freeverb overview: https://ccrma.stanford.edu/~jos/pasp/Freeverb.html
- Freeverb main loop: https://ccrma.stanford.edu/~jos/pasp/Freeverb_Main_Loop.html
- Freeverb lowpass-feedback comb filter: https://ccrma.stanford.edu/~jos/pasp/Lowpass_Feedback_Comb_Filter.html
- Freeverb allpass approximation: https://ccrma.stanford.edu/~jos/pasp/Freeverb_Allpass_Approximation.html
- CCRMA Freeverb/Reverb overview: https://ccrma.stanford.edu/~jos/Reverb/Freeverb.html
- Dattorro, "Effect Design Part 1: Reverberator and Other Filters" (AES 1997): https://ccrma.stanford.edu/~dattorro/EffectDesignPart1.pdf
- Schlecht & Habets, "On Lossless Feedback Delay Networks": https://arxiv.org/pdf/1606.07729
- Rocchesso & Smith, "Circulant and elliptic feedback delay networks for artificial reverberation": https://doi.org/10.1109/89.554269
- CCRMA, "Choice of Lossless Feedback Matrix": https://ccrma.stanford.edu/~jos/pasp/Choice_Lossless_Feedback_Matrix.html
- Das, Canfield-Dafilou, Abel, "On the Behavior of Delay Network Reverberator Modes" (WASPAA 2019): https://ccrma.stanford.edu/~orchi/Documents/FDN_WASPAA_2019.pdf
- MDN ConvolverNode: https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode
- MDN ConvolverNode buffer: https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode/buffer
- Freeverb explainer (2025): https://reillyspitzfaden.com/posts/2025/06/reverb-part-1/
