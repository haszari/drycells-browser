// Headless multi-deck tests: resume quantize, stop-when-last, quantized tempo
// change. Drives the real controller with a virtual clock and fake audio.
// Run: npx tsx test/deckController.test.ts
import {
  configureEngine,
  createDeckController,
  engineStore,
  setTransportTempo,
  _setDeckAudioFactoryForTesting,
  _setNowForTesting,
  _tickForTesting,
} from '../src/audio/deckController';
import { DeckAudio } from '../src/audio/audioEngine';
import { _setCtxForTesting } from '../src/audio/engine';
import { FakeAudioContext, makeClock } from './fakeAudio';
import type { Drycell } from '../src/data/types';

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const drycell: Drycell = {
  version: 3,
  drycell: { slug: 'x', title: 'x', bpm: 120, key: null, rating: 0, tags: [], firstBeatSec: 0 },
  effects: [],
  regions: [{ id: 'r1', type: 'loop', start: 0, length: 16 }],
  perform: [],
};

// Shared fakes: one virtual clock drives both the controller and the decks.
const clock = makeClock(0);
const fakeCtx = new FakeAudioContext();
_setCtxForTesting(fakeCtx as unknown as AudioContext);
_setNowForTesting(clock.now);
_setDeckAudioFactoryForTesting(() => {
  const d = new DeckAudio({ now: clock.now, ctx: fakeCtx as unknown as AudioContext });
  d.buffer = {} as AudioBuffer;
  return d;
});
configureEngine({ phrase: { min: 4, max: 32 } });

function tick(sec: number): void {
  clock.advance(sec);
  _tickForTesting();
}

// test 1: resume quantize + stop-when-last
{
  const a = createDeckController({ deckId: 'deck-a' });
  const b = createDeckController({ deckId: 'deck-b' });
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-a', d: drycell });
  b.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-b', d: drycell });

  // cold start deck-a
  clock.advance(2.5);
  a.dispatch({ type: 'triggerDeck', deckId: 'deck-a' });
  assert(engineStore.getState().decks['deck-a'].visual === 'playing', 'deck-a cold-starts playing');

  // deck-b joins the running clock: armed, then playing at the boundary
  b.dispatch({ type: 'triggerDeck', deckId: 'deck-b' });
  assert(engineStore.getState().decks['deck-b'].visual === 'armed', 'deck-b armed (pending boundary)');
  tick(0.1);
  assert(engineStore.getState().decks['deck-b'].visual === 'playing', 'deck-b joins at the boundary');

  // stop both; transport stops when the last deck stops
  a.dispatch({ type: 'untriggerDeck', deckId: 'deck-a' });
  b.dispatch({ type: 'untriggerDeck', deckId: 'deck-b' });
  tick(8.2);
  assert(engineStore.getState().decks['deck-a'].visual === 'idle', 'deck-a stopped at boundary');
  assert(engineStore.getState().decks['deck-b'].visual === 'idle', 'deck-b stopped at boundary');
  assert(engineStore.getState().transport.running === false, 'transport stops when the last deck stops');

  a.dispose();
  b.dispose();
}

// test 2: quantized tempo change
{
  const a = createDeckController({ deckId: 'deck-a' });
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-a', d: drycell });
  clock.advance(1);
  a.dispatch({ type: 'triggerDeck', deckId: 'deck-a' });

  setTransportTempo(150);
  assert(engineStore.getState().transport.tempo === 120, 'tempo change pending while playing');
  assert(engineStore.getState().transport.pendingTempo === 150, 'pendingTempo exposed in the snapshot');

  tick(8.5);
  assert(engineStore.getState().transport.tempo === 150, 'tempo applied at the boundary');
  assert(engineStore.getState().transport.pendingTempo === null, 'pendingTempo cleared after the boundary');
  const stretched = fakeCtx.sources.some((s) => s.playbackRate.value === 150 / 120);
  assert(stretched, 'copies re-stretched to the new tempo');

  a.dispose();
}

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('deckController: all tests passed');
