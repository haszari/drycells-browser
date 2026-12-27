// Single source of truth for effect-param metadata: labels, value ranges,
// steps, units, display scales, log taper and enum option sets. Used by the
// FxEditor knobs and the macro editor's target selector + default ranges.

import type { EffectUnit } from './types';

export const FX_KINDS = ['filter', 'delay', 'reverb'] as const;
export type FxKind = (typeof FX_KINDS)[number];

export interface FxParamOption {
  value: number | string;
  label: string;
}

export interface FxParamSpec {
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  scale?: number; // display value = raw * scale (e.g. % for 0..1)
  log?: boolean;
  decimals?: number;
  options?: FxParamOption[]; // enum param (filter mode, delay time)
}

// Canonical param order per kind (filter ⇒ delay ⇒ reverb). `options` marks an
// enum param rendered as an EnumKnob; everything else is a numeric ParamKnob.
export const FX_PARAM_SPECS: Record<FxKind, Record<string, FxParamSpec>> = {
  filter: {
    mode: {
      label: 'mode',
      min: 0,
      max: 2,
      step: 1,
      decimals: 0,
      options: [
        { value: 'lowpass', label: 'lowpass' },
        { value: 'bandpass', label: 'bandpass' },
        { value: 'highpass', label: 'highpass' },
      ],
    },
    cutoff: { label: 'cutoff', min: 20, max: 20000, step: 1, unit: 'Hz', log: true, decimals: 0 },
    q: { label: 'q', min: 0.1, max: 20, step: 0.1, decimals: 1 },
  },
  delay: {
    mix: { label: 'mix', min: 0, max: 1, step: 0.01, unit: '%', scale: 100, decimals: 0 },
    timeBeats: {
      label: 'time',
      min: 0.25,
      max: 16,
      step: 0.25,
      decimals: 2,
      options: [
        { value: 0.25, label: '1/16' },
        { value: 0.5, label: '1/8' },
        { value: 0.75, label: '3/16' },
        { value: 1, label: '1/4' },
        { value: 1.5, label: '3/8' },
        { value: 2, label: '1/2' },
        { value: 3, label: '3/4' },
        { value: 4, label: '1' },
        { value: 8, label: '2/1' },
        { value: 16, label: '4/1' },
      ],
    },
    feedback: { label: 'feedback', min: 0, max: 1, step: 0.01, unit: '%', scale: 100, decimals: 0 },
  },
  reverb: {
    mix: { label: 'mix', min: 0, max: 1, step: 0.01, unit: '%', scale: 100, decimals: 0 },
    decay: { label: 'decay', min: 0.1, max: 10, step: 0.1, unit: 's', decimals: 1 },
    size: { label: 'size', min: 0, max: 1, step: 0.01, unit: '%', scale: 100, decimals: 0 },
  },
};

// Params a macro can target — numeric only (`filter.mode` is a string enum).
export const MACRO_PARAMS: Record<FxKind, string[]> = {
  filter: ['cutoff', 'q'],
  delay: ['mix', 'timeBeats', 'feedback'],
  reverb: ['mix', 'decay', 'size'],
};

export interface FxTarget {
  value: string; // category:<name>.<kind>.<param>
  label: string; // <category> · <kind> · <param label>
  range: [number, number]; // the param's full value span
}

// Every numeric param of every enabled effect unit, in canonical order — the
// macro mapping target options.
export function fxTargets(effects: EffectUnit[]): FxTarget[] {
  const out: FxTarget[] = [];
  for (const u of effects) {
    if (!u.category) continue;
    for (const kind of FX_KINDS) {
      if (!u[kind]) continue;
      for (const param of MACRO_PARAMS[kind]) {
        const spec = FX_PARAM_SPECS[kind][param];
        out.push({
          value: `category:${u.category}.${kind}.${param}`,
          label: `${u.category} · ${kind} · ${spec.label}`,
          range: [spec.min, spec.max],
        });
      }
    }
  }
  return out;
}

// The last effect param (last unit, last enabled kind, last numeric param) —
// the default target for a new macro's first mapping.
export function lastFxTarget(effects: EffectUnit[]): FxTarget | null {
  for (let i = effects.length - 1; i >= 0; i--) {
    const u = effects[i];
    if (!u.category) continue;
    for (let k = FX_KINDS.length - 1; k >= 0; k--) {
      const kind = FX_KINDS[k];
      if (!u[kind]) continue;
      const params = MACRO_PARAMS[kind];
      const param = params[params.length - 1];
      const spec = FX_PARAM_SPECS[kind][param];
      return {
        value: `category:${u.category}.${kind}.${param}`,
        label: `${u.category} · ${kind} · ${spec.label}`,
        range: [spec.min, spec.max],
      };
    }
  }
  return null;
}
