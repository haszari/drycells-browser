import type { Drycell } from '../data/types';

// Runtime deck commands, dispatched as data. Deck lifecycle (create/dispose) is
// imperative via createDeckController / controller.dispose(), not an action.
export type DeckAction =
  | { type: 'loadDeckDrycell'; deckId: string; d: Drycell }
  | { type: 'triggerDeck'; deckId: string }
  | { type: 'untriggerDeck'; deckId: string }
  | { type: 'triggerDeckScene'; deckId: string; sceneGroupId: string; scene: string }
  | { type: 'toggleDeckCategory'; deckId: string; category: string; on: boolean }
  | { type: 'toggleDeckPart'; deckId: string; partName: string; on: boolean }
  | { type: 'moveDeckMacroKnob'; deckId: string; slug: string; value: number }
  | { type: 'setDeckMacros'; deckId: string; macros: Drycell['macros'] }
  | { type: 'setDeckSourceTempo'; deckId: string; bpm: number }
  | { type: 'setDeckLevel'; deckId: string; level: number };
