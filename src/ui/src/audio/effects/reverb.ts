// Reverb effect: parallel wet-send with dry unity.
// out = in + (in * send → prefilter → Freeverb core) * mix.

import type { PrefilterParams } from '../../../../shared/effects';
import { buildFilterModule, applyFilterParam, type FilterLive } from './filter';
import { buildFreeverb, applyFreeverbParam, type FreeverbLive } from './freeverb';
import { setParamAt } from './params';

export interface ReverbLive {
  kind: 'reverb';
  send: GainNode;
  mix: GainNode;
  prefilter: FilterLive;
  freeverb: FreeverbLive;
  decay: number;
  character: number;
}

export interface ResolvedReverbParams {
  send: number;
  decay: number;
  filter: Required<PrefilterParams>;
  character: number;
  mix: number;
}

export function buildReverb(
  ctx: AudioContext,
  current: AudioNode,
  params: ResolvedReverbParams
): { output: AudioNode; live: ReverbLive } {
  const sum = ctx.createGain();
  current.connect(sum); // dry unity

  const send = ctx.createGain();
  send.gain.value = params.send;
  current.connect(send);
  const pre = buildFilterModule(ctx, send, params.filter);
  const fv = buildFreeverb(ctx, params.decay, params.character);
  pre.output.connect(fv.input);
  const mix = ctx.createGain();
  mix.gain.value = params.mix;
  fv.output.connect(mix);
  mix.connect(sum);

  return {
    output: sum,
    live: {
      kind: 'reverb',
      send,
      mix,
      prefilter: pre.live,
      freeverb: fv.live,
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
  at: number
): void {
  if (param.startsWith('filter.')) {
    applyFilterParam(live.prefilter, param.slice('filter.'.length), value, at);
    return;
  }
  const v = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(v)) return;
  if (param === 'send') setParamAt(live.send.gain, v, at);
  else if (param === 'mix') setParamAt(live.mix.gain, v, at);
  else if (param === 'decay') {
    live.decay = v;
    applyFreeverbParam(ctx, live.freeverb, 'decay', v, at);
  } else if (param === 'character') {
    live.character = v;
    applyFreeverbParam(ctx, live.freeverb, 'character', v, at);
  }
}
