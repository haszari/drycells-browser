// Observable engine state snapshot (read via selector subscriptions).

// A scene's visual state, derived once in the engine so the UI just reflects it.
// Radio-ness (one selected scene per group), the trigger hierarchy, and cancelable
// triggeredness are encoded by `selectedScenes`/`playingScenes` + the deck flags.
export type SceneVisual = 'playing' | 'armed' | 'stopping' | 'selected' | 'idle';

// A deck's visual state, derived once in the engine so the UI just reflects it.
export type DeckVisual = 'playing' | 'armed' | 'stopping' | 'idle';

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
}
