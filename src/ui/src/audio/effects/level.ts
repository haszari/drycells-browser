// Level effect: performable fader (0–1) plus trim gain (±24 dB), pre-effects.

import type { LevelParams } from '../../../../shared/effects';
import { setParamAt } from './params';

export interface LevelLive {
  kind: 'level';
  node: GainNode;
  fader: number;
  gainDb: number;
}

export function levelGain(fader: number, gainDb: number): number {
  return Math.max(0, fader) * Math.pow(10, gainDb / 20);
}

export function buildLevel(
  ctx: AudioContext,
  current: AudioNode,
  params: Required<LevelParams>
): { output: AudioNode; live: LevelLive } {
  const node = ctx.createGain();
  node.gain.value = levelGain(params.fader, params.gain);
  current.connect(node);
  return { output: node, live: { kind: 'level', node, fader: params.fader, gainDb: params.gain } };
}

export function applyLevelParam(live: LevelLive, param: string, value: number | string, at: number): void {
  const raw = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(raw)) return;
  if (param === 'fader') live.fader = Math.min(1, Math.max(0, raw));
  else if (param === 'gain') live.gainDb = Math.min(24, Math.max(-24, raw));
  setParamAt(live.node.gain, levelGain(live.fader, live.gainDb), at);
}
