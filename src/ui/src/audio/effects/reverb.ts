// Reverb effect: parallel wet-send with dry unity.
// out = in + (in * send → prefilter → Freeverb core) * wet.

import type { PrefilterParams } from '../../../../shared/effects';
import { buildFilterModule, applyFilterParam, type FilterLive } from './filter';
import { buildFreeverb, applyFreeverbParam, type FreeverbLive } from './freeverb';
import { setParamAt } from './params';

export interface ReverbLive {
  kind: 'reverb';
  send: GainNode;
  wet: GainNode;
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
  wet: number;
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
  const wet = ctx.createGain();
  wet.gain.value = params.wet;
  fv.output.connect(wet);
  wet.connect(sum);

  return {
    output: sum,
    live: {
      kind: 'reverb',
      send,
      wet,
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
  const raw = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(raw)) return;
  if (param === 'send') setParamAt(live.send.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'wet') setParamAt(live.wet.gain, Math.min(1, Math.max(0, raw)), at);
  else if (param === 'decay') {
    const v = Math.min(20, Math.max(0.1, raw));
    live.decay = v;
    applyFreeverbParam(ctx, live.freeverb, 'decay', v, at);
  } else if (param === 'character') {
    const v = Math.min(1, Math.max(0, raw));
    live.character = v;
    applyFreeverbParam(ctx, live.freeverb, 'character', v, at);
  }
}
