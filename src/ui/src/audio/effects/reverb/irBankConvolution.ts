// IR-bank convolution reverb: a small cached bank of stereo IRs (character
// profiles × decay bands) with two ConvolverNodes crossfading on parameter
// changes. Character and decay are smoothed by the discrete IR grid plus an
// equal-time gain fade.

export const REVERB_DECAY_BANDS = [0.3, 1, 3, 8] as const;

interface IrProfile {
  name: string;
  preDelaySec: number;
  dampingHz: number;
  attackSec: number;
  seed: number;
}

export const REVERB_PROFILES: readonly IrProfile[] = [
  { name: 'plate', preDelaySec: 0, dampingHz: 11000, attackSec: 0.002, seed: 1 },
  { name: 'room', preDelaySec: 0.012, dampingHz: 8000, attackSec: 0.004, seed: 2 },
  { name: 'hall', preDelaySec: 0.025, dampingHz: 6000, attackSec: 0.008, seed: 3 },
  { name: 'cathedral', preDelaySec: 0.04, dampingHz: 4200, attackSec: 0.015, seed: 4 },
] as const;

import { REVERB_ECHO_TIME_BEATS } from '../../../../../shared/effects';
import { setParamAt } from '../params';

export const REVERB_IR_FADE_SEC = 0.2;
const REVERB_DECAY_MIN = 0;
const REVERB_DECAY_MAX = 1;
const REVERB_MAX_DECAY_SEC = 8;
const ECHO_FEEDBACK_MAX = 0.25;
const ECHO_GAIN_MAX = 0.8;

interface ConvolutionSlot {
  convolver: ConvolverNode;
  gain: GainNode;
  key: string | null;
}

export interface IrBankConvolutionLive {
  kind: 'ir-bank-convolution';
  input: GainNode;
  output: GainNode;
  slots: [ConvolutionSlot, ConvolutionSlot];
  echoDelay: DelayNode;
  echoGain: GainNode;
  echoFeedback: GainNode;
  decay: number;
  character: number;
  currentKey: string;
  gains: [number, number];
  fade: { from: [number, number]; to: [number, number]; start: number; end: number } | null;
}

const irCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function profileIndex(character: number): number {
  return Math.round(clamp01(character) * (REVERB_PROFILES.length - 1));
}

function decayBandIndex(decay: number): number {
  const d = Math.max(0.01, clamp(decay, 0, 1) * REVERB_MAX_DECAY_SEC);
  let best = 0;
  let bestDist = Infinity;
  REVERB_DECAY_BANDS.forEach((band, i) => {
    const dist = Math.abs(Math.log(d) - Math.log(band));
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return best;
}

function comboKey(profile: number, band: number): string {
  return `${profile}:${band}`;
}

function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function makeIr(ctx: AudioContext, profileIdx: number, bandIdx: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const profile = REVERB_PROFILES[profileIdx];
  const decay = REVERB_DECAY_BANDS[bandIdx];
  const preSamples = Math.floor(profile.preDelaySec * sr);
  const length = Math.max(1, preSamples + Math.floor(decay * sr));
  const buffer = ctx.createBuffer(2, length, sr);
  const lpCoef = 1 - Math.exp((-2 * Math.PI * profile.dampingHz) / sr);
  const attack = Math.max(1, profile.attackSec * sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rnd = prng(profile.seed * 100003 + bandIdx * 4099 + ch * 739);
    let lp = 0;
    let energy = 0;
    for (let i = 0; i < length; i++) {
      if (i < preSamples) {
        data[i] = 0;
        continue;
      }
      const tSamples = i - preSamples;
      const t = tSamples / sr;
      const noise = rnd();
      lp += lpCoef * (noise - lp);
      const attackEnv = tSamples < attack ? tSamples / attack : 1;
      const decayEnv = Math.exp((-6.907755 * t) / decay);
      const v = lp * attackEnv * decayEnv;
      data[i] = v;
      energy += v * v;
    }
    const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    if (scale !== 0) {
      for (let i = preSamples; i < length; i++) data[i] *= scale;
    }
  }
  return buffer;
}

function getIr(ctx: AudioContext, profileIdx: number, bandIdx: number): AudioBuffer {
  let cache = irCache.get(ctx);
  if (!cache) {
    cache = new Map<string, AudioBuffer>();
    irCache.set(ctx, cache);
  }
  const key = `${profileIdx}:${bandIdx}`;
  let buf = cache.get(key);
  if (!buf) {
    buf = makeIr(ctx, profileIdx, bandIdx);
    cache.set(key, buf);
  }
  return buf;
}

function scheduleGain(param: AudioParam, from: number, to: number, at: number, dur: number): void {
  try {
    param.cancelScheduledValues(at);
    param.setValueAtTime(from, at);
    if (Math.abs(to - from) < 1e-6) return;
    param.linearRampToValueAtTime(to, at + dur);
  } catch {
    param.value = to;
  }
}

function gainsAt(live: IrBankConvolutionLive, at: number): [number, number] {
  const fade = live.fade;
  if (!fade) return live.gains;
  if (at >= fade.end) {
    live.gains = fade.to;
    live.fade = null;
    return live.gains;
  }
  const t = clamp((at - fade.start) / (fade.end - fade.start), 0, 1);
  return [lerp(fade.from[0], fade.to[0], t), lerp(fade.from[1], fade.to[1], t)];
}

export function buildIrBankConvolution(
  ctx: AudioContext,
  decay: number,
  character: number,
  bpm: number
): { input: GainNode; output: GainNode; live: IrBankConvolutionLive } {
  const input = ctx.createGain();
  const slotsSum = ctx.createGain();
  const output = ctx.createGain();
  const makeSlot = (): ConvolutionSlot => {
    const convolver = ctx.createConvolver();
    convolver.normalize = false;
    const gain = ctx.createGain();
    input.connect(convolver);
    convolver.connect(gain);
    gain.connect(slotsSum);
    return { convolver, gain, key: null };
  };
  const slots: [ConvolutionSlot, ConvolutionSlot] = [makeSlot(), makeSlot()];

  const pIdx = profileIndex(character);
  const bIdx = decayBandIndex(decay);
  const key = comboKey(pIdx, bIdx);
  slots[0].convolver.buffer = getIr(ctx, pIdx, bIdx);
  slots[0].key = key;
  slots[0].gain.gain.value = 1;
  slots[1].gain.gain.value = 0;

  // Above 50% decay, add a feedback delay echo into the wet wash (up to 25% feedback).
  slotsSum.connect(output);
  const echoDelay = ctx.createDelay(4);
  echoDelay.delayTime.value = (REVERB_ECHO_TIME_BEATS * 60) / Math.max(1, bpm);
  const echoGain = ctx.createGain();
  echoGain.gain.value = 0;
  const echoFeedback = ctx.createGain();
  echoFeedback.gain.value = 0;
  slotsSum.connect(echoDelay);
  echoDelay.connect(echoGain);
  echoGain.connect(output);
  echoDelay.connect(echoFeedback);
  echoFeedback.connect(echoDelay);

  const live: IrBankConvolutionLive = {
    kind: 'ir-bank-convolution',
    input,
    output,
    slots,
    echoDelay,
    echoGain,
    echoFeedback,
    decay: clamp(decay, 0, 1),
    character: clamp01(character),
    currentKey: key,
    gains: [1, 0],
    fade: null,
  };
  updateEcho(live, decay, undefined);
  return { input, output, live };
}

function echoAmount(decay: number): number {
  return clamp((decay - 0.5) / 0.5, 0, 1);
}

function updateEcho(live: IrBankConvolutionLive, decay: number, at: number | undefined): void {
  const t = echoAmount(decay);
  const gain = t * ECHO_GAIN_MAX;
  const fb = t * ECHO_FEEDBACK_MAX;
  if (at === undefined) {
    live.echoGain.gain.value = gain;
    live.echoFeedback.gain.value = fb;
  } else {
    rampParam(live.echoGain.gain, gain, at);
    rampParam(live.echoFeedback.gain, fb, at);
  }
}

function rampParam(param: AudioParam, value: number, at: number): void {
  try {
    param.cancelScheduledValues(at);
    param.setValueAtTime(param.value, at);
    param.linearRampToValueAtTime(value, at + 0.1);
  } catch {
    param.value = value;
  }
}

function fadeTo(live: IrBankConvolutionLive, ctx: AudioContext, decay: number, character: number, at: number): void {
  const pIdx = profileIndex(character);
  const bIdx = decayBandIndex(decay);
  const key = comboKey(pIdx, bIdx);
  if (key === live.currentKey) return;

  const current = gainsAt(live, at);
  let targetIdx: 0 | 1;
  if (live.slots[0].key === key) targetIdx = 0;
  else if (live.slots[1].key === key) targetIdx = 1;
  else targetIdx = current[0] <= current[1] ? 0 : 1;

  if (live.slots[targetIdx].key !== key) {
    live.slots[targetIdx].convolver.buffer = getIr(ctx, pIdx, bIdx);
    live.slots[targetIdx].key = key;
  }
  const to: [number, number] = targetIdx === 0 ? [1, 0] : [0, 1];
  scheduleGain(live.slots[0].gain.gain, current[0], to[0], at, REVERB_IR_FADE_SEC);
  scheduleGain(live.slots[1].gain.gain, current[1], to[1], at, REVERB_IR_FADE_SEC);
  live.fade = { from: current, to, start: at, end: at + REVERB_IR_FADE_SEC };
  live.gains = to;
  live.currentKey = key;
}

export function applyIrBankConvolutionParam(
  ctx: AudioContext,
  live: IrBankConvolutionLive,
  param: 'decay' | 'character' | 'echoTime',
  value: number,
  at: number,
  bpm = 120
): void {
  if (param === 'echoTime') {
    setParamAt(live.echoDelay.delayTime, (value * 60) / Math.max(1, bpm), at);
    return;
  }
  if (param === 'decay') {
    live.decay = clamp(value, REVERB_DECAY_MIN, REVERB_DECAY_MAX);
    updateEcho(live, live.decay, at);
  } else live.character = clamp01(value);
  fadeTo(live, ctx, live.decay, live.character, at);
}
