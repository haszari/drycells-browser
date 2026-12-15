// UI-side domain types — mirror src/api/src/types.ts.

export type InstrumentName =
  | 'drums' | 'bass' | 'lead' | 'chords' | 'sfx' | 'hit' | 'sample';

export type FxEffect = Record<string, number | string>;
export type FxChain = Record<string, FxEffect>;
export type Instrument = { fx: FxChain };

export type RegionType = 'loop' | 'oneshot';

export interface Region {
  id: string;
  type?: RegionType;
  instrument?: InstrumentName;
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
  instruments: Partial<Record<InstrumentName, Instrument>>;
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
