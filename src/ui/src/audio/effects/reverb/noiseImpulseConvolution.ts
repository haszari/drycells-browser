// Noise-impulse convolution reverb: one ConvolverNode fed a procedurally
// generated stereo noise impulse — an exponential decay envelope over one-pole
// lowpassed white noise. Changing decay/character regenerates the impulse
// buffer. Standalone dormant module alongside the active reverb path (not
// imported by ./index.ts); covered by direct module tests.

const MAX_SECONDS = 8;
const MIN_SECONDS = 0.5;
const MAX_DECAY_SECONDS = 8;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

// Impulse length formula: decaySeconds * size + 0.5 seconds, clamped 0.5–8s.
export function makeNoiseImpulse(
  ctx: AudioContext,
  decaySeconds: number,
  size: number
): AudioBuffer {
  const rate = ctx.sampleRate;
  const seconds = clamp(decaySeconds * size + 0.5, MIN_SECONDS, MAX_SECONDS);
  const length = Math.floor(rate * seconds);
  const ir = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, Math.max(decaySeconds, 0.3));
      const noise = Math.random() * 2 - 1;
      last = last + 0.25 * (noise - last); // one-pole lowpass → darker, smoother tail
      data[i] = last * env;
    }
  }
  return ir;
}

export interface NoiseImpulseConvolutionLive {
  kind: 'noise-impulse-convolution';
  input: GainNode;
  output: GainNode;
  convolver: ConvolverNode;
  decay: number; // normalized 0–1 (same as current reverb decay param)
  character: number; // 0–1 (former reverb `size`)
}

export function buildNoiseImpulseConvolution(
  ctx: AudioContext,
  decay = 1,
  character = 0.8
): { input: GainNode; output: GainNode; live: NoiseImpulseConvolutionLive } {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const convolver = ctx.createConvolver();
  const d = clamp01(decay);
  const ch = clamp01(character);
  convolver.buffer = makeNoiseImpulse(ctx, d * MAX_DECAY_SECONDS, ch);
  input.connect(convolver);
  convolver.connect(output);
  return {
    input,
    output,
    live: {
      kind: 'noise-impulse-convolution',
      input,
      output,
      convolver,
      decay: d,
      character: ch,
    },
  };
}

// decay is normalized 0–1 (mapped to 0–8s, matching the original seconds param
// before normalization); character is the old `size` 0–1.
export function applyNoiseImpulseConvolutionParam(
  ctx: AudioContext,
  live: NoiseImpulseConvolutionLive,
  param: 'decay' | 'character',
  value: number,
  _at?: number
): void {
  if (param === 'decay') {
    const v = clamp01(value);
    if (v === live.decay) return;
    live.decay = v;
  } else {
    const v = clamp01(value);
    if (v === live.character) return;
    live.character = v;
  }
  live.convolver.buffer = makeNoiseImpulse(ctx, live.decay * MAX_DECAY_SECONDS, live.character);
}
