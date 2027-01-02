// Observable engine state snapshot (read via selector subscriptions).

// A unit's visual state, derived once in the engine so the UI just reflects it.
// Radio-ness (one selected scene per group) and the trigger hierarchy are
// encoded by the requested/sounding sets + the deck flags.
export type SceneVisual = 'playing' | 'willPlay' | 'selected' | 'willStop' | 'idle';

// A deck's visual state, derived once in the engine so the UI just reflects it.
export type DeckVisual = 'playing' | 'willPlay' | 'willStop' | 'idle';

// A toggle unit (category or part): checkbox trigger state + an inert hint
// (toggling has no audible effect right now).
export interface TriggerUnitState {
  name: string; // category name, or part name (label ?? id)
  label: string; // display name (category name, or region label ?? id)
  visual: SceneVisual;
  inert: boolean;
}

export interface PartState extends TriggerUnitState {
  scenes: (string | null)[]; // scenes this part spans (region-level); empty = un-scened
  triggerable: boolean; // false = confined to one scene — the scene pill is the control
}

export interface CategoryState extends TriggerUnitState {
  parts: PartState[];
}

export interface SceneUnitState {
  scene: string;
  visual: SceneVisual;
}

export interface SceneGroupState {
  id: string; // derived: sorted category names joined by '|'
  categories: string[];
  scenes: SceneUnitState[];
}

export interface DeckState {
  id: string;
  loaded: boolean;
  visual: DeckVisual;
  sourceTempo: number;
  level: number;
  sceneGroups: SceneGroupState[];
  categories: CategoryState[]; // trigger grid rows, first-region order
}

export interface TransportState {
  beat: number;
  phrase: number;
  tempo: number;
  pendingTempo: number | null; // bpm queued to apply at the next phrase boundary
  running: boolean;
}

export interface EngineState {
  transport: TransportState;
  decks: Record<string, DeckState>;
  macroKnobs: Record<string, Record<string, number>>;
}
