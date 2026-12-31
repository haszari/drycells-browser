# Acknowledgements

Drycells is built on the work and ideas of others. This file records the main sources, inspiration, prior art and references that informed the software — UI patterns, DSP/audio techniques, platform APIs, and dependencies. It is a reference list, not a licence file; dependency licences live with each package (`package.json` / `package-lock.json`).

## UI, design and interaction patterns

- **Mantine** — React component library, theme tokens and control primitives: https://mantine.dev
- **lucide-react** — icon set: https://lucide.dev
- **Ableton Live — Macro Controls / Mapping Browser** — interaction-model reference for direct-manipulation macro mapping (one control surface, explicit mappings, enable/disable, last-touched assignment): https://www.ableton.com/en/live/
- **Commodore 64 / VIC-II palette** — inspiration for the saturated C64 primaries and semantic red/green:
  - Philip "Pepto" Timmermann, *All you ever wanted to know about the colors of the Commodore 64*: https://www.pepto.de/projects/colorvic/2001/
  - C64 Wiki, *Color*: https://www.c64-wiki.com/wiki/Color
- **Prior UI projects by the author** (patterns distilled in `docs/style-guide.md`):
  - **cratecaddy** — compact data tables, Mantine setup, tiny type scale, icon buttons, CSS tokens: https://github.com/haszari/cratecaddy
  - **cbr-astro-blog** — per-page colour derivation, Hedvig font pairing, responsive breakpoints, content-first typography (reference only; Hedvig is not bundled): https://github.com/haszari/cbr-astro-blog
  - **photos** — restricted text colours, size-only hierarchy, fluid clamp spacing, baseline alignment, focus-visible outlines, reduced motion: https://github.com/haszari/photos

## Audio platform, scheduling and playback

- **W3C Web Audio API** — the browser audio graph, decoding, scheduling and processing: https://www.w3.org/TR/webaudio/
- **MDN Web Audio API** — implementation reference for `AudioContext`, `AudioBufferSourceNode`, `AudioParam`, `BiquadFilterNode`, `DelayNode`, `GainNode`, `ConvolverNode`, and related interfaces: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
- **Chris Wilson — "A Tale of Two Clocks: Scheduling Web Audio with Precision"** (web.dev, 2013) — lookahead scheduling pattern separating the JS timer clock from `AudioContext.currentTime`: https://web.dev/articles/audio-scheduling
- **kytaime** — prior loop-player/scheduler codebase referenced in the architecture notes (phrase grid / `getPhraseLoop`, lookahead scheduling) — internal prior art
- **Gary Bernhardt — "Boundaries"** — functional core / imperative shell separation referenced in the audio engine design: https://www.destroyallsoftware.com/talks/boundaries

## DSP and effects references

### Filters and delay

- **Web Audio `BiquadFilterNode`** — standard biquad filtering used by the effect chain; **Robert Bristow-Johnson, Audio EQ Cookbook** is the canonical biquad design reference: https://webaudio.github.io/Audio-EQ-Cookbook/audio-eq-cookbook.html
- **Feedback delay / parallel wet-send topology** — standard audio-engineering routing used for the delay and reverb blocks (dry unity + send → prefilter → effect → wet).

### Reverb

Active engine: **IR-bank convolution** (`reverb/irBankConvolution.ts`) — generated stereo impulse-response bank with crossfaded `ConvolverNode`s and a tempo-synced internal feedback echo.

Dormant standalone modules kept alongside the active path (direct-tested, not imported by the app):
- **Freeverb** (`reverb/freeverb.ts`) — Jezar at Dreampoint's public-domain Freeverb (Schroeder–Moorer lineage) and its standard comb/allpass tunings. CCRMA Freeverb analyses informed the native-node implementation:
  - Freeverb overview: https://ccrma.stanford.edu/~jos/pasp/Freeverb.html
  - Freeverb main loop: https://ccrma.stanford.edu/~jos/pasp/Freeverb_Main_Loop.html
  - Lowpass-feedback comb filter: https://ccrma.stanford.edu/~jos/pasp/Lowpass_Feedback_Comb_Filter.html
  - Freeverb allpass approximation: https://ccrma.stanford.edu/~jos/pasp/Freeverb_Allpass_Approximation.html
  - CCRMA Reverb overview: https://ccrma.stanford.edu/~jos/Reverb/Freeverb.html
  - Reilly Spitzfaden, *Reverb Part 1* (2025): https://reillyspitzfaden.com/posts/2025/06/reverb-part-1/
  - Freeverb original public-domain source/readme: https://ccrma.stanford.edu/~nando/clm/freeverb/readme.txt
- **Noise-impulse convolution** (`reverb/noiseImpulseConvolution.ts`) — single `ConvolverNode` fed a generated stereo noise impulse with an exponential decay envelope and one-pole low-pass smoothing.
- Foundational artificial-reverberation literature:
  - M. R. Schroeder, "Natural Sounding Artificial Reverberation," *Journal of the Audio Engineering Society* 10(3), 1962.
  - J. A. Moorer, "About This Reverberation Business," *Computer Music Journal* 3(2), 1979.

Prior art evaluated in the reverb architecture notes (`docs/plans/20261229-reverb-architecture-options.md`), not implemented:
- **Dattorro plate reverb** — Jon Dattorro, "Effect Design, Part 1: Reverberator and Other Filters," *JAES* 45(9), 1997: https://ccrma.stanford.edu/~dattorro/EffectDesignPart1.pdf
- **Feedback Delay Networks (FDN)**:
  - Sebastian J. Schlecht & Emanuël A. P. Habets, "On Lossless Feedback Delay Networks": https://arxiv.org/pdf/1606.07729
  - Davide Rocchesso & Julius O. Smith, "Circulant and elliptic feedback delay networks for artificial reverberation": https://doi.org/10.1109/89.554269
  - CCRMA, "Choice of Lossless Feedback Matrix": https://ccrma.stanford.edu/~jos/pasp/Choice_Lossless_Feedback_Matrix.html
  - Orchi Das, Elliot K. Canfield-Dafilou, Jonathan S. Abel, "On the Behavior of Delay Network Reverberator Modes" (WASPAA 2019): https://ccrma.stanford.edu/~orchi/Documents/FDN_WASPAA_2019.pdf
- **ConvolverNode references**:
  - MDN, `ConvolverNode`: https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode
  - MDN, `ConvolverNode.buffer`: https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode/buffer

## Software and tooling

| Project | Role |
|---|---|
| [Node.js](https://nodejs.org) | local API server runtime and tooling |
| [TypeScript](https://www.typescriptlang.org) | language and type checking |
| [React](https://react.dev) | browser UI |
| [Vite](https://vite.dev) | UI dev server and production build |
| [Mantine](https://mantine.dev) | UI components, theming and hooks (`@mantine/core`, `@mantine/hooks`) |
| [Zustand](https://github.com/pmndrs/zustand) | vanilla engine store and React selector subscriptions |
| [TanStack Query](https://tanstack.com/query) | data fetching and cache invalidation |
| [React Router](https://reactrouter.com) | client-side routing |
| [lucide-react](https://lucide.dev) | icons |
| [Sass](https://sass-lang.com) | SCSS styling |
| [Express](https://expressjs.com) | local API HTTP server |
| [yaml](https://eemeli.org/yaml/) | sidecar YAML parsing and serialisation |
| [tsx](https://github.com/privatenumber/tsx) | running TypeScript scripts and headless tests |

## Browser platform APIs

- Web Audio API — audio decoding, playback, effects and scheduling
- Web Workers (`src/ui/src/audio/scheduler.worker.ts`) — lookahead tick timer
- Canvas 2D API — waveform and region drawing
- Fetch API / React Router / DOM / CSS custom properties and `color-mix()` — UI runtime and theming
