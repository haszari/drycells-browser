// Effect chain: builds one category unit's chain in canonical order
// level → filter → delay → reverb and routes param updates to effect modules.

import {
  EFFECT_ORDER,
  resolveLevelParams,
  resolveFilterParams,
  resolveDelayParams,
  resolveReverbParams,
  type EffectUnit,
  type FxKind,
} from '../../../../shared/effects';
import { buildLevel, applyLevelParam, type LevelLive } from './level';
import { buildFilterModule, applyFilterParam, type FilterLive } from './filter';
import { buildDelay, applyDelayParam, type DelayLive } from './delay';
import { buildReverb, applyReverbParam, type ReverbLive } from './reverb';

export type FxBlockLive = LevelLive | FilterLive | DelayLive | ReverbLive;
export type FxChain = Partial<Record<FxKind, Record<string, unknown>>>;

// unit identity = target ("category:<name>")
export function unitTarget(u: EffectUnit): string {
  return `category:${u.category}`;
}

// the unit's effect kinds as a chain map (direct keys, no fx nesting)
export function unitFx(u: EffectUnit): FxChain {
  const fx: FxChain = {};
  for (const kind of EFFECT_ORDER) {
    const v = (u as Record<string, unknown>)[kind];
    if (v && typeof v === 'object' && !Array.isArray(v)) fx[kind] = v as Record<string, unknown>;
  }
  return fx;
}

// topology signature of the effect config (rebuild chains only on change)
export function effectsSig(effects: EffectUnit[]): string {
  return effects
    .map((e) => `${unitTarget(e)}:${EFFECT_ORDER.filter((k) => unitFx(e)[k] !== undefined).join(',')}`)
    .join('|');
}

// Build one effect unit's linear chain: level → filter → delay → reverb.
export function buildUnitChain(
  ctx: AudioContext,
  fx: FxChain,
  bpm: number
): { input: GainNode; output: AudioNode; live: Record<string, FxBlockLive> } {
  const input = ctx.createGain();
  let current: AudioNode = input;
  const live: Record<string, FxBlockLive> = {};

  for (const kind of EFFECT_ORDER) {
    const raw = fx[kind];
    if (!raw) continue;
    if (kind === 'level') {
      const built = buildLevel(ctx, current, resolveLevelParams(raw));
      current = built.output;
      live.level = built.live;
    } else if (kind === 'filter') {
      const built = buildFilterModule(ctx, current, resolveFilterParams(raw));
      current = built.output;
      live.filter = built.live;
    } else if (kind === 'delay') {
      const built = buildDelay(ctx, current, resolveDelayParams(raw), bpm);
      current = built.output;
      live.delay = built.live;
    } else if (kind === 'reverb') {
      const built = buildReverb(ctx, current, resolveReverbParams(raw), bpm);
      current = built.output;
      live.reverb = built.live;
    }
  }
  return { input, output: current, live };
}

// Apply one param value to a live effect block. Nested prefilter params use
// the `filter.<param>` path (e.g. `delay.filter.cutoff`).
export function applyFxParam(
  ctx: AudioContext,
  bpm: number,
  live: FxBlockLive,
  param: string,
  value: number | string,
  at: number
): void {
  if (live.kind === 'level') applyLevelParam(live, param, value, at);
  else if (live.kind === 'filter') applyFilterParam(live, param, value, at);
  else if (live.kind === 'delay') applyDelayParam(live, param, value, bpm, at);
  else applyReverbParam(ctx, live, param, value, at, bpm);
}
