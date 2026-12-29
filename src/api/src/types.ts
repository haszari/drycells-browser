// Domain types — the drycell object model.
// Mirrors docs/schema-example.yaml (v3).

import type { EffectUnit } from '../../shared/effects';
export type {
  EffectUnit,
  DelayParams,
  FilterMode,
  FilterParams,
  LevelParams,
  PrefilterParams,
  ReverbParams,
} from '../../shared/effects';

export type CategoryName =
  | 'drums'
  | 'bass'
  | 'lead'
  | 'chords'
  | 'sfx'
  | 'hit'
  | 'sample';

export type RegionType = 'loop' | 'oneshot';

export interface Region {
  id: string;
  type?: RegionType;
  category?: CategoryName; // metadata category (colour/filter)
  scene?: string;
  label?: string;
  disabled?: boolean;
  start: number; // beats
  length: number; // beats
  tail?: number; // beats past the loop point (start + length); absent = 0
}

// One macro→param mapping. `segment` is the active part of the macro knob
// (start pos / end pos, 0–1); `range` is the param's value min / value max;
// `curve` is continuous -10..+10 (0 linear, negative slow→fast, positive
// fast→slow). `lin`/`exp`/`log` are accepted as import aliases only.
export interface MacroMapping {
  target: string; // category:<name>.<kind>.<param>
  segment?: [number, number];
  range: [number, number];
  curve: number;
  disabled?: boolean;
}

export interface Macro {
  slug: string;
  default: number; // 0–1
  mappings: MacroMapping[];
}

export interface DrycellMeta {
  slug: string;
  title: string;
  bpm: number | null;
  key: string | null;
  rating: number;
  tags: string[];
  firstBeatSec: number;
}

export interface Drycell {
  version: number;
  drycell: DrycellMeta;
  effects: EffectUnit[];
  regions: Region[];
  macros: Macro[];
}
