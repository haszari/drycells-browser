// Canonical effect definitions shared by API canonicalization/migration, the
// audio engine, FX editor and macro editor: kinds/order, param specs/defaults,
// tweakability, mapping presets and target helpers.

export type FxKind = 'level' | 'filter' | 'delay' | 'reverb';
export const EFFECT_ORDER: readonly FxKind[] = ['level', 'filter', 'delay', 'reverb'];

export type FilterMode = 'off' | 'lowpass' | 'bandpass' | 'highpass';

export interface LevelParams {
  fader?: number;
  gain?: number;
}

export interface FilterParams {
  mode?: FilterMode;
  cutoff?: number;
  q?: number;
  mix?: number;
}

export interface PrefilterParams {
  mode?: FilterMode;
  cutoff?: number;
  q?: number;
  mix?: number;
}

export interface DelayParams {
  send?: number;
  feedback?: number;
  time?: number;
  filter?: PrefilterParams;
  wet?: number;
}

export interface ReverbParams {
  send?: number;
  decay?: number;
  filter?: PrefilterParams;
  character?: number;
  wet?: number;
}

export interface EffectUnit {
  category?: string;
  level?: LevelParams;
  filter?: FilterParams;
  delay?: DelayParams;
  reverb?: ReverbParams;
}

export type ParamControl = 'knob' | 'enum-knob' | 'pill-radio';

export interface ParamOption {
  value: string | number;
  label: string;
}

export interface ParamPreset {
  range: [number, number];
  curve: number;
}

export interface ParamSpec {
  key: string;
  label: string;
  control: ParamControl;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  scale?: number;
  log?: boolean;
  decimals?: number;
  options?: ParamOption[];
  default: number | string;
  tweakable: 1 | 2 | 3;
  macroTargetable: boolean;
  preset?: ParamPreset;
}

export const FILTER_MODE_OPTIONS: ParamOption[] = [
  { value: 'lowpass', label: 'lo' },
  { value: 'bandpass', label: 'band' },
  { value: 'highpass', label: 'hi' },
  { value: 'off', label: 'off' },
];

const DELAY_TIME_OPTIONS: ParamOption[] = [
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
];

const cutoffSpec = (tweakable: 1 | 2): ParamSpec => ({
  key: 'cutoff',
  label: 'cutoff',
  control: 'knob',
  min: 20,
  max: 20000,
  step: 1,
  unit: 'Hz',
  log: true,
  decimals: 0,
  default: 20000,
  tweakable,
  macroTargetable: true,
  preset: { range: [200, 12000], curve: -5 },
});

const qSpec = (tweakable: 1 | 2): ParamSpec => ({
  key: 'q',
  label: 'q',
  control: 'knob',
  min: 0.1,
  max: 20,
  step: 0.1,
  decimals: 1,
  default: 1,
  tweakable,
  macroTargetable: true,
  preset: { range: [0.7, 8], curve: 0 },
});

const mixSpec = (): ParamSpec => ({
  key: 'mix',
  label: 'mix',
  control: 'knob',
  min: 0,
  max: 1,
  step: 0.01,
  unit: '%',
  scale: 100,
  decimals: 0,
  default: 1,
  tweakable: 2,
  macroTargetable: true,
  preset: { range: [0, 1], curve: 0 },
});

const modeSpec = (defaultValue: FilterMode): ParamSpec => ({
  key: 'mode',
  label: 'mode',
  control: 'pill-radio',
  options: FILTER_MODE_OPTIONS,
  default: defaultValue,
  tweakable: 3,
  macroTargetable: false,
});

const sendSpec = (): ParamSpec => ({
  key: 'send',
  label: 'send',
  control: 'knob',
  min: 0,
  max: 1,
  step: 0.01,
  unit: '%',
  scale: 100,
  decimals: 0,
  default: 1,
  tweakable: 1,
  macroTargetable: true,
  preset: { range: [0, 1], curve: 0 },
});

const unitWetSpec = (defaultValue: number): ParamSpec => ({
  key: 'wet',
  label: 'wet',
  control: 'knob',
  min: 0,
  max: 1,
  step: 0.01,
  unit: '%',
  scale: 100,
  decimals: 0,
  default: defaultValue,
  tweakable: 2,
  macroTargetable: true,
  preset: { range: [0, 1], curve: 0 },
});

// Top-level params per effect kind (nested prefilter is separate).
export const TOP_LEVEL_PARAM_SPECS: Record<FxKind, ParamSpec[]> = {
  level: [
    {
      key: 'fader',
      label: 'fader',
      control: 'knob',
      min: 0,
      max: 1,
      step: 0.01,
      unit: '%',
      scale: 100,
      decimals: 0,
      default: 1,
      tweakable: 1,
      macroTargetable: true,
      preset: { range: [0, 1], curve: 0 },
    },
    {
      key: 'gain',
      label: 'gain',
      control: 'knob',
      min: -24,
      max: 24,
      step: 0.5,
      unit: 'dB',
      decimals: 1,
      default: 0,
      tweakable: 3,
      macroTargetable: true,
    },
  ],
  filter: [modeSpec('lowpass'), cutoffSpec(1), qSpec(2), mixSpec()],
  delay: [
    sendSpec(),
    {
      key: 'feedback',
      label: 'feedback',
      control: 'knob',
      min: 0,
      max: 1,
      step: 0.01,
      unit: '%',
      scale: 100,
      decimals: 0,
      default: 0.5,
      tweakable: 1,
      macroTargetable: true,
      preset: { range: [0, 1], curve: 0 },
    },
    {
      key: 'time',
      label: 'time',
      control: 'enum-knob',
      min: 0.25,
      max: 16,
      step: 0.25,
      decimals: 2,
      options: DELAY_TIME_OPTIONS,
      default: 0.75,
      tweakable: 3,
      macroTargetable: true,
    },
    unitWetSpec(0.25),
  ],
  reverb: [
    sendSpec(),
    {
      key: 'decay',
      label: 'decay',
      control: 'knob',
      min: 0,
      max: 1,
      step: 0.01,
      unit: '%',
      scale: 100,
      decimals: 0,
      default: 1,
      tweakable: 1,
      macroTargetable: true,
      preset: { range: [0, 1], curve: 0 },
    },
    {
      key: 'character',
      label: 'character',
      control: 'knob',
      min: 0,
      max: 1,
      step: 0.01,
      unit: '%',
      scale: 100,
      decimals: 0,
      default: 0.8,
      tweakable: 2,
      macroTargetable: true,
      preset: { range: [0, 1], curve: 0 },
    },
    unitWetSpec(0.25),
  ],
};

export const PREFILTER_PARAM_SPECS: ParamSpec[] = [
  modeSpec('off'),
  cutoffSpec(2),
  qSpec(2),
  mixSpec(),
];

export const PREFILTER_PARAM_KEYS = ['mode', 'cutoff', 'q', 'mix'] as const;

export const EFFECT_ROW_KEYS: Record<FxKind, readonly string[]> = {
  level: ['fader', 'gain'],
  filter: ['mode', 'cutoff', 'q', 'mix'],
  delay: ['send', 'feedback', 'time', 'filter', 'wet'],
  reverb: ['send', 'decay', 'character', 'filter', 'wet'],
};

export function isPrefilterKey(kind: FxKind, key: string): boolean {
  return (kind === 'delay' || kind === 'reverb') && key === 'filter';
}

export function topLevelParamSpec(kind: FxKind, key: string): ParamSpec | undefined {
  return TOP_LEVEL_PARAM_SPECS[kind].find((p) => p.key === key);
}

export function prefilterParamSpec(key: string): ParamSpec | undefined {
  return PREFILTER_PARAM_SPECS.find((p) => p.key === key);
}

// Reverb internal echo delay time, tempo-synced in beats (above 50% decay).
export const REVERB_ECHO_TIME_BEATS = 4;

export const PREFILTER_DEFAULTS: Record<'delay' | 'reverb', Required<PrefilterParams>> = {
  delay: { mode: 'off', cutoff: 20000, q: 1, mix: 1 },
  reverb: { mode: 'highpass', cutoff: 350, q: 0.75, mix: 1 },
};

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function mode(v: unknown, fallback: FilterMode): FilterMode {
  return v === 'off' || v === 'lowpass' || v === 'bandpass' || v === 'highpass' ? v : fallback;
}

export function resolveLevelParams(raw?: LevelParams): Required<LevelParams> {
  return { fader: num(raw?.fader, 1), gain: num(raw?.gain, 0) };
}

export function resolveFilterParams(raw?: FilterParams): Required<FilterParams> {
  return {
    mode: mode(raw?.mode, 'lowpass'),
    cutoff: num(raw?.cutoff, 20000),
    q: num(raw?.q, 1),
    mix: num(raw?.mix, 1),
  };
}

export function resolvePrefilterParams(
  effect: 'delay' | 'reverb',
  raw?: PrefilterParams
): Required<PrefilterParams> {
  const d = PREFILTER_DEFAULTS[effect];
  return {
    mode: mode(raw?.mode, d.mode),
    cutoff: num(raw?.cutoff, d.cutoff),
    q: num(raw?.q, d.q),
    mix: num(raw?.mix, d.mix),
  };
}

export function resolveDelayParams(raw?: DelayParams): Required<Omit<DelayParams, 'filter'>> & {
  filter: Required<PrefilterParams>;
} {
  return {
    send: num(raw?.send, 1),
    feedback: num(raw?.feedback, 0.5),
    time: num(raw?.time, 0.75),
    filter: resolvePrefilterParams('delay', raw?.filter),
    wet: num(raw?.wet, 0.25),
  };
}

export function resolveReverbParams(raw?: ReverbParams): Required<Omit<ReverbParams, 'filter'>> & {
  filter: Required<PrefilterParams>;
} {
  return {
    send: num(raw?.send, 1),
    decay: num(raw?.decay, 1),
    filter: resolvePrefilterParams('reverb', raw?.filter),
    character: num(raw?.character, 0.8),
    wet: num(raw?.wet, 0.25),
  };
}

export function resolvedParamDefault(kind: FxKind, key: string): number | string | undefined {
  if (kind === 'delay' || kind === 'reverb') {
    if (key === 'filter.mode') return PREFILTER_DEFAULTS[kind].mode;
    if (key === 'filter.cutoff') return PREFILTER_DEFAULTS[kind].cutoff;
    if (key === 'filter.q') return PREFILTER_DEFAULTS[kind].q;
    if (key === 'filter.mix') return PREFILTER_DEFAULTS[kind].mix;
  }
  return topLevelParamSpec(kind, key)?.default;
}

// Full resolved param entries for an effect block (top-level + nested prefilter
// paths `filter.*`) in canonical order.
export function resolvedEffectParams(
  kind: FxKind,
  raw?: Record<string, unknown>
): [string, number | string][] {
  if (kind === 'level') {
    const p = resolveLevelParams(raw as LevelParams);
    return [
      ['fader', p.fader],
      ['gain', p.gain],
    ];
  }
  if (kind === 'filter') {
    const p = resolveFilterParams(raw as FilterParams);
    return [
      ['mode', p.mode],
      ['cutoff', p.cutoff],
      ['q', p.q],
      ['mix', p.mix],
    ];
  }
  if (kind === 'delay') {
    const p = resolveDelayParams(raw as DelayParams);
    return [
      ['send', p.send],
      ['feedback', p.feedback],
      ['time', p.time],
      ['filter.mode', p.filter.mode],
      ['filter.cutoff', p.filter.cutoff],
      ['filter.q', p.filter.q],
      ['filter.mix', p.filter.mix],
      ['wet', p.wet],
    ];
  }
  const p = resolveReverbParams(raw as ReverbParams);
  return [
    ['send', p.send],
    ['decay', p.decay],
    ['character', p.character],
    ['filter.mode', p.filter.mode],
    ['filter.cutoff', p.filter.cutoff],
    ['filter.q', p.filter.q],
    ['filter.mix', p.filter.mix],
    ['wet', p.wet],
  ];
}

export interface FxTarget {
  value: string; // category:<cat>.<kind>.<param> (or .filter.<param>)
  label: string;
  paramKey: string; // last segment, used for same-type retarget comparisons
  tweakable: 1 | 2 | 3;
  range: [number, number];
  curve: number;
  kind: FxKind;
}

interface OrderedTarget extends FxTarget {
  kindIndex: number;
  unitIndex: number;
  hierarchy: number;
  paramIndex: number;
}

// All selectable macro targets across effect units, ordered: tweakable 1→2→3,
// unit order level→filter→delay→reverb, top-level params before nested
// prefilter params, then param display order.
export function fxTargets(effects: EffectUnit[]): FxTarget[] {
  const ordered: OrderedTarget[] = [];
  const kindIndex = new Map<FxKind, number>(EFFECT_ORDER.map((k, i) => [k, i]));

  const addSpec = (
    unit: EffectUnit,
    unitIndex: number,
    kind: FxKind,
    spec: ParamSpec,
    paramIndex: number,
    hierarchy: number,
    prefix: string
  ) => {
    if (!spec.macroTargetable || !unit.category) return;
    const min = spec.min;
    const max = spec.max;
    if (typeof min !== 'number' || typeof max !== 'number') return;
    const range: [number, number] = spec.preset ? [...spec.preset.range] : [min, max];
    const curve = spec.preset ? spec.preset.curve : 0;
    const label =
      hierarchy === 0
        ? `${unit.category} · ${kind} · ${spec.label}`
        : `${unit.category} · ${kind} · filter · ${spec.label}`;
    ordered.push({
      value: `category:${unit.category}.${kind}.${prefix}${spec.key}`,
      label,
      paramKey: spec.key,
      tweakable: spec.tweakable,
      range,
      curve,
      kind,
      kindIndex: kindIndex.get(kind) ?? 0,
      unitIndex,
      hierarchy,
      paramIndex,
    });
  };

  effects.forEach((unit, unitIndex) => {
    if (!unit.category) return;

    if (unit.level) {
      TOP_LEVEL_PARAM_SPECS.level.forEach((spec, i) => addSpec(unit, unitIndex, 'level', spec, i, 0, ''));
    }
    if (unit.filter) {
      const mode = resolveFilterParams(unit.filter).mode;
      if (mode !== 'off') {
        TOP_LEVEL_PARAM_SPECS.filter.forEach((spec, i) => addSpec(unit, unitIndex, 'filter', spec, i, 0, ''));
      }
    }
    if (unit.delay) {
      const top = TOP_LEVEL_PARAM_SPECS.delay;
      const topSpecs = EFFECT_ROW_KEYS.delay.filter((k) => !isPrefilterKey('delay', k));
      topSpecs.forEach((k) => {
        const spec = top.find((s) => s.key === k);
        if (spec) addSpec(unit, unitIndex, 'delay', spec, top.indexOf(spec), 0, '');
      });
      const pre = resolvePrefilterParams('delay', unit.delay.filter);
      if (pre.mode !== 'off') {
        PREFILTER_PARAM_SPECS.forEach((spec, i) => addSpec(unit, unitIndex, 'delay', spec, i, 1, 'filter.'));
      }
    }
    if (unit.reverb) {
      const top = TOP_LEVEL_PARAM_SPECS.reverb;
      const topSpecs = EFFECT_ROW_KEYS.reverb.filter((k) => !isPrefilterKey('reverb', k));
      topSpecs.forEach((k) => {
        const spec = top.find((s) => s.key === k);
        if (spec) addSpec(unit, unitIndex, 'reverb', spec, top.indexOf(spec), 0, '');
      });
      const pre = resolvePrefilterParams('reverb', unit.reverb.filter);
      if (pre.mode !== 'off') {
        PREFILTER_PARAM_SPECS.forEach((spec, i) => addSpec(unit, unitIndex, 'reverb', spec, i, 1, 'filter.'));
      }
    }
  });

  ordered.sort(
    (a, b) =>
      a.tweakable - b.tweakable ||
      a.kindIndex - b.kindIndex ||
      a.unitIndex - b.unitIndex ||
      a.hierarchy - b.hierarchy ||
      a.paramIndex - b.paramIndex
  );
  return ordered.map(({ kindIndex: _k, unitIndex: _u, hierarchy: _h, paramIndex: _p, ...target }) => target);
}

// Default target for Add macro / Add mapping: first tweakable-1 target in
// dropdown order; falls back to the first target.
export function defaultFxTarget(effects: EffectUnit[]): FxTarget | null {
  const targets = fxTargets(effects);
  return targets.find((t) => t.tweakable === 1) ?? targets[0] ?? null;
}

// Display formatter/unit for cutoff knobs: Hz below 1 kHz, kHz with two
// decimals from 1 kHz up (always including trailing zeros).
export function cutoffUnit(value: number): 'kHz' | 'Hz' {
  return value >= 1000 ? 'kHz' : 'Hz';
}

export function formatCutoff(value: number): string {
  if (value >= 1000) return (value / 1000).toFixed(2);
  return String(Math.round(value));
}

export function targetParamKey(target: string): string {
  const parts = target.split('.');
  return parts[parts.length - 1] ?? '';
}
