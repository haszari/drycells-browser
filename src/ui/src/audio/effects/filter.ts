// Filter module: input -> dry (1-mix) + biquad -> wet (mix) -> sum.
// `mode: off` bypasses (dry 1, wet 0). Used for the filter effect and prefilters.

import type { FilterMode, FilterParams } from '../../../../shared/effects';
import { setParamAt } from './params';

export interface FilterLive {
  kind: 'filter';
  node: BiquadFilterNode;
  dry: GainNode;
  wet: GainNode;
  mode: FilterMode;
  mix: number;
}

function filterGains(mode: FilterMode, mix: number): { dry: number; wet: number } {
  if (mode === 'off') return { dry: 1, wet: 0 };
  return { dry: 1 - mix, wet: mix };
}

export function applyFilterGains(live: FilterLive, at?: number): void {
  const { dry, wet } = filterGains(live.mode, live.mix);
  if (at === undefined) {
    live.dry.gain.value = dry;
    live.wet.gain.value = wet;
  } else {
    setParamAt(live.dry.gain, dry, at);
    setParamAt(live.wet.gain, wet, at);
  }
}

export function buildFilterModule(
  ctx: AudioContext,
  source: AudioNode,
  params: Required<FilterParams>
): { output: AudioNode; live: FilterLive } {
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const sum = ctx.createGain();
  const node = ctx.createBiquadFilter();
  node.type = params.mode === 'off' ? 'lowpass' : params.mode;
  node.frequency.value = params.cutoff;
  node.Q.value = params.q;

  source.connect(dry);
  source.connect(node);
  node.connect(wet);
  dry.connect(sum);
  wet.connect(sum);

  const live: FilterLive = { kind: 'filter', node, dry, wet, mode: params.mode, mix: params.mix };
  applyFilterGains(live);
  return { output: sum, live };
}

export function applyFilterParam(live: FilterLive, param: string, value: number | string, at: number): void {
  if (param === 'mode') {
    live.mode =
      value === 'off' || value === 'lowpass' || value === 'bandpass' || value === 'highpass' ? value : 'lowpass';
    if (live.mode !== 'off') live.node.type = live.mode;
    applyFilterGains(live, at);
    return;
  }
  const raw = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(raw)) return;
  if (param === 'cutoff') setParamAt(live.node.frequency, Math.min(20000, Math.max(20, raw)), at);
  else if (param === 'q') setParamAt(live.node.Q, Math.min(20, Math.max(0.1, raw)), at);
  else if (param === 'mix') {
    const v = Math.min(1, Math.max(0, raw));
    live.mix = v;
    applyFilterGains(live, at);
  }
}
