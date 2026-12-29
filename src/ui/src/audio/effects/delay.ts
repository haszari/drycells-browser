// Delay effect: parallel wet-send with dry unity.
// out = in + (in * send → prefilter → delay line/feedback) * wet.

import type { PrefilterParams } from '../../../../shared/effects';
import { buildFilterModule, applyFilterParam, type FilterLive } from './filter';
import { setParamAt } from './params';

export interface DelayLive {
  kind: 'delay';
  send: GainNode;
  delay: DelayNode;
  feedback: GainNode;
  wet: GainNode;
  prefilter: FilterLive;
  time: number;
}

export interface ResolvedDelayParams {
  send: number;
  feedback: number;
  time: number;
  filter: Required<PrefilterParams>;
  wet: number;
}

export function buildDelay(
  ctx: AudioContext,
  current: AudioNode,
  params: ResolvedDelayParams,
  bpm: number
): { output: AudioNode; live: DelayLive } {
  const sum = ctx.createGain();
  current.connect(sum); // dry unity

  const send = ctx.createGain();
  send.gain.value = params.send;
  current.connect(send);
  const pre = buildFilterModule(ctx, send, params.filter);

  const delay = ctx.createDelay(20); // covers up to 4 bars (16 beats) at slow tempos
  delay.delayTime.value = params.time * (60 / bpm);
  pre.output.connect(delay);
  const fb = ctx.createGain();
  fb.gain.value = params.feedback;
  delay.connect(fb);
  fb.connect(delay);
  const wet = ctx.createGain();
  wet.gain.value = params.wet;
  delay.connect(wet);
  wet.connect(sum);

  return {
    output: sum,
    live: { kind: 'delay', send, delay, feedback: fb, wet, prefilter: pre.live, time: params.time },
  };
}

export function applyDelayParam(
  live: DelayLive,
  param: string,
  value: number | string,
  bpm: number,
  at: number
): void {
  if (param.startsWith('filter.')) {
    applyFilterParam(live.prefilter, param.slice('filter.'.length), value, at);
    return;
  }
  const raw = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(raw)) return;
  if (param === 'send') setParamAt(live.send.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'feedback') setParamAt(live.feedback.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'wet') setParamAt(live.wet.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'time') {
    const v = Math.min(16, Math.max(0.25, raw));
    live.time = v;
    setParamAt(live.delay.delayTime, v * (60 / bpm), at);
  }
}
