// UI-side domain types — mirror src/api/src/types.ts.

export type InstrumentName =
  | 'drums' | 'bass' | 'lead' | 'chords' | 'sfx' | 'hit' | 'sample';

export type FxEffect = Record<string, number | string>;
export type FxChain = Record<string, FxEffect>;

// Lane metadata (group, future level/mute). Not the fx container.
export interface Channel {
  group?: string;
}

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
  start: number;
  length: number;
}

export type Curve = 'linear' | 'exp' | 'log' | 'invert';

export interface PerformMapEntry {
  target: string;
  segment?: [number, number];
  range: [number, number];
  curve: Curve;
}

export interface PerformParam {
  id: string;
  name: string;
  default: number;
  map: PerformMapEntry[];
}

export interface Drycell {
  version: number;
  drycell: {
    slug: string;
    title: string;
    bpm: number | null;
    key: string | null;
    tags: string[];
    firstBeatSec: number;
  };
  channels: Record<string, Channel>;
  effects: EffectUnit[];
  regions: Region[];
  perform: PerformParam[];
}

export interface DrycellIndexItem {
  id: string;
  title: string;
  bpm: number | null;
  key: string | null;
  tags: string[];
  hasSidecar: boolean;
}
