// Reverb effect: parallel wet-send with dry unity.
// out = in + (in * send → prefilter → reverb core) * wet.

import type { PrefilterParams } from '../../../../../shared/effects';
import { buildFilterModule, applyFilterParam, type FilterLive } from '../filter';
import { buildFreeverb, applyFreeverbParam, type FreeverbLive } from './freeverb';
import {
  buildIrBankConvolution,
  applyIrBankConvolutionParam,
  type IrBankConvolutionLive,
} from './irBankConvolution';
import {
  buildNoiseImpulseConvolution,
  applyNoiseImpulseConvolutionParam,
  type NoiseImpulseConvolutionLive,
} from './noiseImpulseConvolution';
import { setParamAt } from '../params';

export type ReverbEngine = 'ir-bank-convolution' | 'freeverb' | 'noise-impulse-convolution';
// Active reverb implementation. Freeverb stays available in ./freeverb.ts and
// the single-convolver noise-impulse core in ./noiseImpulseConvolution.ts.
export const REVERB_ENGINE: ReverbEngine = 'ir-bank-convolution';

interface IrBankConvolutionCore {
  engine: 'ir-bank-convolution';
  input: GainNode;
  output: GainNode;
  live: IrBankConvolutionLive;
}

interface FreeverbCore {
  engine: 'freeverb';
  input: GainNode;
  output: AudioNode;
  live: FreeverbLive;
}

interface NoiseImpulseConvolutionCore {
  engine: 'noise-impulse-convolution';
  input: GainNode;
  output: GainNode;
  live: NoiseImpulseConvolutionLive;
}

export type ReverbCore =
  | IrBankConvolutionCore
  | FreeverbCore
  | NoiseImpulseConvolutionCore;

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
  const core: ReverbCore =
    REVERB_ENGINE === 'freeverb'
      ? (() => {
          const fv = buildFreeverb(ctx, params.decay * 8, params.character);
          return { engine: 'freeverb' as const, input: fv.input, output: fv.output, live: fv.live };
        })()
      : REVERB_ENGINE === 'noise-impulse-convolution'
        ? (() => {
            const nc = buildNoiseImpulseConvolution(ctx, params.decay, params.character);
            return {
              engine: 'noise-impulse-convolution' as const,
              input: nc.input,
              output: nc.output,
              live: nc.live,
            };
          })()
        : (() => {
            const ib = buildIrBankConvolution(ctx, params.decay, params.character, bpm);
            return {
              engine: 'ir-bank-convolution' as const,
              input: ib.input,
              output: ib.output,
              live: ib.live,
            };
          })();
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
    if (live.core.engine === 'freeverb') applyFreeverbParam(ctx, live.core.live, 'decay', v * 8, at);
    else if (live.core.engine === 'noise-impulse-convolution')
      applyNoiseImpulseConvolutionParam(ctx, live.core.live, 'decay', v, at);
    else applyIrBankConvolutionParam(ctx, live.core.live, 'decay', v, at, bpm);
  } else if (param === 'character') {
    const v = Math.min(1, Math.max(0, raw));
    live.character = v;
    if (live.core.engine === 'freeverb') applyFreeverbParam(ctx, live.core.live, 'character', v, at);
    else if (live.core.engine === 'noise-impulse-convolution')
      applyNoiseImpulseConvolutionParam(ctx, live.core.live, 'character', v, at);
    else applyIrBankConvolutionParam(ctx, live.core.live, 'character', v, at, bpm);
  } else if (param === 'echoTime') {
    if (live.core.engine === 'ir-bank-convolution')
      applyIrBankConvolutionParam(ctx, live.core.live, 'echoTime', raw, at, bpm);
  }
}
