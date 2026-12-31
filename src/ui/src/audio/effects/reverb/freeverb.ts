// Freeverb-style algorithmic reverb built from native Web Audio nodes:
// 8 parallel lowpass-feedback combs + 4 series allpass diffusers per channel,
// stereo spread 23 samples. Decay maps to comb feedback from RT60; character
// morphs density/texture (damping, allpass diffusion, early-reflection density).
// Standalone dormant module alongside the active reverb path (not imported by
// ./index.ts); covered by direct module tests. Revisit AudioWorklet/FDN later
// via docs/plans/20261229-reverb-architecture-options.md.

import { setParamAt } from '../params';

const COMB_TUNINGS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617, 1663, 1759, 1847, 1933];
const ALLPASS_TUNINGS = [556, 441, 341, 225, 157, 109];
const STEREO_SPREAD = 23;
const REFERENCE_RATE = 44100;
const INPUT_GAIN = 0.015;
const MAX_DELAY_SEC = 1;

// character 0 = dense/smooth/plate-like; 1 = sparse/diffuse/roomy
const DAMPING_HZ_DENSE = 12000;
const DAMPING_HZ_SPARSE = 6000;
const ALLPASS_GAIN_DENSE = 0.54;
const ALLPASS_GAIN_SPARSE = 0.5;
const EARLY_DELAYS_SEC = [0.007, 0.011, 0.017];
const EARLY_GAIN_DENSE = [0.3, 0.2, 0.12];
const EARLY_GAIN_SPARSE = [0.12, 0.04, 0];
// Reference comb feedback for gentle long-decay level compensation.
const REFERENCE_FEEDBACK = 0.98;
// Compensate Freeverb's low input fixedgain so wet is audible at normal mix levels.
const OUTPUT_GAIN = 4;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function dampingHz(character: number): number {
  return Math.exp(lerp(Math.log(DAMPING_HZ_DENSE), Math.log(DAMPING_HZ_SPARSE), clamp01(character)));
}

function allpassGain(character: number): number {
  return lerp(ALLPASS_GAIN_DENSE, ALLPASS_GAIN_SPARSE, clamp01(character));
}

function earlyGain(index: number, character: number): number {
  return lerp(EARLY_GAIN_DENSE[index], EARLY_GAIN_SPARSE[index], clamp01(character));
}

function combFeedback(delaySec: number, decay: number): number {
  // RT60: g = 10^(-3 * delaySec / decay)
  const g = Math.pow(10, (-3 * delaySec) / Math.max(0.001, decay));
  return Math.min(0.999, Math.max(0, g));
}

function averageDelaySec(combs: FreeverbCombLive[]): number {
  if (combs.length === 0) return 0.03;
  return combs.reduce((sum, c) => sum + c.delaySec, 0) / combs.length;
}

// Compensate for longer decay's higher steady-state comb resonance so long tails
// do not build up into runaway feedback/loudness. Short decays stay at unity.
function outputGainFor(combs: FreeverbCombLive[], decay: number): number {
  const g = combFeedback(averageDelaySec(combs), decay);
  const gain = Math.sqrt(Math.max(0, 1 - g * g)) / Math.sqrt(1 - REFERENCE_FEEDBACK * REFERENCE_FEEDBACK);
  return OUTPUT_GAIN * Math.min(1, Math.max(0.05, gain));
}

export interface FreeverbCombLive {
  delay: DelayNode;
  delaySec: number;
  feedback: GainNode;
  damp: BiquadFilterNode;
}

export interface FreeverbAllpassLive {
  delay: DelayNode;
  feedback: GainNode;
}

export interface FreeverbEarlyLive {
  delay: DelayNode;
  gain: GainNode;
}

export interface FreeverbLive {
  input: GainNode;
  output: GainNode;
  combs: FreeverbCombLive[];
  allpasses: FreeverbAllpassLive[];
  early: FreeverbEarlyLive[];
  decay: number;
  character: number;
  sampleRate: number;
}

function scaledSamples(samples: number, sampleRate: number): number {
  return Math.max(1, Math.round((samples * sampleRate) / REFERENCE_RATE));
}

export function buildFreeverb(
  ctx: AudioContext,
  decay: number,
  character: number
): { input: GainNode; output: AudioNode; live: FreeverbLive } {
  const sampleRate = ctx.sampleRate;
  const input = ctx.createGain();
  input.gain.value = INPUT_GAIN;
  // mono sum of the incoming (possibly stereo) bus signal, as in Freeverb
  input.channelCount = 1;
  input.channelCountMode = 'explicit';
  input.channelInterpretation = 'speakers';

  const merger = ctx.createChannelMerger(2);
  const output = ctx.createGain();
  output.gain.value = 1;
  merger.connect(output);

  const combs: FreeverbCombLive[] = [];
  const allpasses: FreeverbAllpassLive[] = [];
  const early: FreeverbEarlyLive[] = [];

  for (let ch = 0; ch < 2; ch++) {
    const spread = ch === 1 ? STEREO_SPREAD : 0;
    const combSum = ctx.createGain();
    combSum.gain.value = 1;

    for (const tuning of COMB_TUNINGS) {
      const delaySamples = scaledSamples(tuning + spread, sampleRate);
      const delaySec = delaySamples / sampleRate;
      const delay = ctx.createDelay(MAX_DELAY_SEC);
      delay.delayTime.value = delaySec;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = dampingHz(character);
      // Web Audio's lowpass Q is in dB; -6 dB = linear Q 0.5 (no resonant peak > 1).
      // Positive Q would push the comb feedback loop gain above 1 at long decays.
      damp.Q.value = -6;
      const feedback = ctx.createGain();
      feedback.gain.value = combFeedback(delaySec, decay);

      input.connect(delay);
      delay.connect(damp);
      damp.connect(feedback);
      feedback.connect(delay);
      delay.connect(combSum);
      combs.push({ delay, delaySec, feedback, damp });
    }

    let prev: AudioNode = combSum;
    for (const tuning of ALLPASS_TUNINGS) {
      const delaySamples = scaledSamples(tuning + spread, sampleRate);
      const delaySec = delaySamples / sampleRate;
      const delay = ctx.createDelay(MAX_DELAY_SEC);
      delay.delayTime.value = delaySec;
      const feedback = ctx.createGain();
      feedback.gain.value = allpassGain(character);
      const neg = ctx.createGain();
      neg.gain.value = -1;
      const outSum = ctx.createGain();
      outSum.gain.value = 1;

      prev.connect(delay);
      prev.connect(neg);
      neg.connect(outSum);
      delay.connect(outSum);
      delay.connect(feedback);
      feedback.connect(delay);
      prev = outSum;
      allpasses.push({ delay, feedback });
    }

    const channelSum = ctx.createGain();
    channelSum.gain.value = 1;
    prev.connect(channelSum);

    EARLY_DELAYS_SEC.forEach((baseSec, i) => {
      const delaySamples = scaledSamples((baseSec * REFERENCE_RATE) + spread, sampleRate);
      const delay = ctx.createDelay(MAX_DELAY_SEC);
      delay.delayTime.value = delaySamples / sampleRate;
      const gain = ctx.createGain();
      gain.gain.value = earlyGain(i, character);
      input.connect(delay);
      delay.connect(gain);
      gain.connect(channelSum);
      early.push({ delay, gain });
    });

    // connect to merger input channel (real Web Audio; fake ignores extra args)
    channelSum.connect(merger, 0, ch);
  }

  output.gain.value = outputGainFor(combs, decay);
  const live: FreeverbLive = {
    input,
    output,
    combs,
    allpasses,
    early,
    decay,
    character,
    sampleRate,
  };
  return { input, output, live };
}

export function applyFreeverbParam(
  _ctx: AudioContext,
  live: FreeverbLive,
  param: 'decay' | 'character',
  value: number,
  at: number
): void {
  if (param === 'decay') {
    live.decay = value;
    for (const comb of live.combs) {
      setParamAt(comb.feedback.gain, combFeedback(comb.delaySec, value), at);
    }
    setParamAt(live.output.gain, outputGainFor(live.combs, value), at);
    return;
  }
  if (param === 'character') {
    live.character = value;
    const hz = dampingHz(value);
    const ap = allpassGain(value);
    live.combs.forEach((comb) => setParamAt(comb.damp.frequency, hz, at));
    live.allpasses.forEach((apLive) => setParamAt(apLive.feedback.gain, ap, at));
    // early reflections are stored per channel (3 per channel) in tap order
    live.early.forEach((tap, index) => setParamAt(tap.gain.gain, earlyGain(index % EARLY_DELAYS_SEC.length, value), at));
  }
}
