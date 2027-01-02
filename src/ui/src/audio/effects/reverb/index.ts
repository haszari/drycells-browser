// Reverb effect: parallel wet-send with dry unity.
// out = in + (in * send → prefilter → reverb core) * wet.

import type { PrefilterParams } from '../../../../../shared/effects';
import { buildFilterModule, applyFilterParam, type FilterLive } from '../filter';
import {
  buildIrBankConvolution,
  applyIrBankConvolutionParam,
  type IrBankConvolutionLive,
} from './irBankConvolution';
import { setParamAt } from '../params';

// Active reverb path: IR-bank convolution only. Freeverb and noise-impulse
// convolution live as standalone dormant modules alongside (not imported here;
// covered by direct module tests).
export interface ReverbCore {
  engine: 'ir-bank-convolution';
  input: GainNode;
  output: GainNode;
  live: IrBankConvolutionLive;
}

export interface ReverbLive {
  kind: 'reverb';
  send: GainNode;
  wet: GainNode;
  prefilter: FilterLive;
  core: ReverbCore;
  decay: number;
  character: number;
}

export interface ResolvedReverbParams {
  send: number;
  decay: number; // normalized 0–1 (displayed %)
  filter: Required<PrefilterParams>;
  character: number;
  wet: number;
}

export function buildReverb(
  ctx: AudioContext,
  current: AudioNode,
  params: ResolvedReverbParams,
  bpm: number
): { output: AudioNode; live: ReverbLive } {
  const sum = ctx.createGain();
  current.connect(sum); // dry unity

  const send = ctx.createGain();
  send.gain.value = params.send;
  current.connect(send);
  const pre = buildFilterModule(ctx, send, params.filter);
  const ib = buildIrBankConvolution(ctx, params.decay, params.character, bpm);
  const core: ReverbCore = {
    engine: 'ir-bank-convolution',
    input: ib.input,
    output: ib.output,
    live: ib.live,
  };
  pre.output.connect(core.input);
  const wet = ctx.createGain();
  wet.gain.value = params.wet;
  core.output.connect(wet);
  wet.connect(sum);

  return {
    output: sum,
    live: {
      kind: 'reverb',
      send,
      wet,
      prefilter: pre.live,
      core,
      decay: params.decay,
      character: params.character,
    },
  };
}

export function applyReverbParam(
  ctx: AudioContext,
  live: ReverbLive,
  param: string,
  value: number | string,
  at: number,
  bpm = 120
): void {
  if (param.startsWith('filter.')) {
    applyFilterParam(live.prefilter, param.slice('filter.'.length), value, at);
    return;
  }
  const raw = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(raw)) return;
  if (param === 'send') setParamAt(live.send.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'wet') setParamAt(live.wet.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'decay') {
    const v = Math.min(1, Math.max(0, raw));
    live.decay = v;
    applyIrBankConvolutionParam(ctx, live.core.live, 'decay', v, at, bpm);
  } else if (param === 'character') {
    const v = Math.min(1, Math.max(0, raw));
    live.character = v;
    applyIrBankConvolutionParam(ctx, live.core.live, 'character', v, at, bpm);
  } else if (param === 'echoTime') {
    applyIrBankConvolutionParam(ctx, live.core.live, 'echoTime', raw, at, bpm);
  }
}
