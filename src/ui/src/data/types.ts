// UI-side domain types — mirror src/api/src/types.ts.

export type CategoryName =
  | 'drums' | 'bass' | 'lead' | 'chords' | 'sfx' | 'hit' | 'sample';

export type FxEffect = Record<string, number | string>;
export type FxChain = Record<string, FxEffect>;

// Independent effect unit (multi-effects box), targeted at a category.
// Effect kinds are direct keys (no id, no fx nesting).
export interface EffectUnit {
  category?: CategoryName;
  filter?: FxEffect;
  delay?: FxEffect;
  reverb?: FxEffect;
}

export type RegionType = 'loop' | 'oneshot';

export interface Region {
  id: string;
  type?: RegionType;
  category?: CategoryName; // metadata category (colour/filter)
  scene?: string;
  label?: string;
  disabled?: boolean;
  start: number;
  length: number;
  tail?: number; // beats past the loop point (start + length); absent = 0
}

// One macro→param mapping. `segment` = active knob part (start/end pos, 0–1);
// `range` = value min/max; `curve` = -10..+10 (0 linear, − slow→fast, + fast→slow).
export interface MacroMapping {
  target: string;
  segment?: [number, number];
  range: [number, number];
  curve: number;
}

export interface Macro {
  slug: string;
  default: number;
  mappings: MacroMapping[];
}

export interface Drycell {
  version: number;
  drycell: {
    slug: string;
    title: string;
    bpm: number | null;
    key: string | null;
    rating: number;
    tags: string[];
    firstBeatSec: number;
  };
  effects: EffectUnit[];
  regions: Region[];
  macros: Macro[];
}

export interface DrycellIndexItem {
  id: string;
  title: string;
  bpm: number | null;
  key: string | null;
  rating: number;
  tags: string[];
  hasSidecar: boolean;
  yml: boolean;
}

export interface CategoryConfig {
  colours: Record<string, string>;
  categories: { name: string; colour: string; color: string }[];
  tags: string[];
  phrase: { min: number; max: number };
}

export interface CategoryConfigInput {
  colours: Record<string, string>;
  categories: { name: string; colour: string }[];
  tags?: string[];
}
