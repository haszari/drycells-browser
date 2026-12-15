// Domain types — the drycell object model.
// Mirrors docs/schema-example.yaml (v3).

export type InstrumentName =
  | 'drums'
  | 'bass'
  | 'lead'
  | 'chords'
  | 'sfx'
  | 'hit'
  | 'sample';

export type FxKind = 'delay' | 'reverb' | 'filter' | (string & {});

// Effect params are a mix of numbers and strings (e.g. mode: lowpass).
export type FxEffect = { kind: FxKind } & Record<string, number | string>;

// Per-unit fx chain: map keyed by kind, block order = chain order.
export type FxChain = Record<string, Omit<FxEffect, 'kind'>>;

// Lane metadata (group, future level/mute). Not the fx container.
export type Channel = { group?: string };

// Independent effect unit (multi-effects box), targeted at instrument or channel
// via a top-level key (exactly one). Effect kinds are direct keys (no id, no fx nesting).
export interface EffectUnit {
  instrument?: InstrumentName;
  channel?: string;
  filter?: FxEffect;
  delay?: FxEffect;
  reverb?: FxEffect;
}

export type RegionType = 'loop' | 'oneshot';

export interface Region {
  id: string;
  type?: RegionType;
  instrument?: InstrumentName; // category (colour/filter), not a lane
  channel?: string; // optional lane
  scene?: string;
  label?: string;
  disabled?: boolean;
  start: number; // beats
  length: number; // beats
}

export type Curve = 'linear' | 'exp' | 'log' | 'invert';

export interface PerformMapEntry {
  target: string; // instrument:<name>.fx.<kind>.<param> | channel:<name>.fx.<kind>.<param>
  segment?: [number, number];
  range: [number, number];
  curve: Curve;
}

export interface PerformParam {
  id: string;
  name: string;
  default: number; // 0–1
  map: PerformMapEntry[];
}

export interface DrycellMeta {
  slug: string;
  title: string;
  bpm: number | null;
  key: string | null;
  tags: string[];
  firstBeatSec: number;
}

export interface Drycell {
  version: number;
  drycell: DrycellMeta;
  channels: Record<string, Channel>;
  effects: EffectUnit[];
  regions: Region[];
  perform: PerformParam[];
}
