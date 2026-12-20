// Observable engine state snapshot (read via selector subscriptions).

export interface SceneUnitState {
  scene: string;
  triggered: boolean;
  playing: boolean;
}

export interface SceneGroupState {
  id: string; // derived: sorted category names joined by '|'
  categories: string[];
  scenes: SceneUnitState[];
}

export interface DeckState {
  id: string;
  loaded: boolean;
  triggered: boolean;
  playing: boolean;
  sceneGroups: SceneGroupState[];
}

export interface TransportState {
  beat: number;
  phrase: number;
  running: boolean;
}

export interface EngineState {
  transport: TransportState;
  decks: Record<string, DeckState>;
}
