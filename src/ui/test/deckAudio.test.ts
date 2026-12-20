// Headless test of the real DeckAudio (fake AudioContext + virtual clock):
// the stop-before-boundary path must not schedule the copy at the boundary.
// Run: npx tsx test/deckAudio.test.ts
import { DeckAudio } from '../src/audio/audioEngine';
import { FakeAudioContext, makeClock } from './fakeAudio';
import type { Region } from '../src/data/types';

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

const clock = makeClock(0);
const ctx = new FakeAudioContext();
const deck = new DeckAudio({ now: clock.now, ctx: ctx as unknown as AudioContext });
deck.buffer = {} as AudioBuffer;
deck.setTiming(120, 0);

const region: Region = { id: 'b', type: 'loop', start: 0, length: 16 };

// start a 16-beat loop at 8s, then tick within the horizon
deck.startLoop(region, 8);
deck.tick(7.8, 0.3);
assert(ctx.sources.length === 1 && ctx.sources[0].started?.when === 8, 'copy scheduled at 8s');

// stop at the 16s boundary, requested at 15.5s
deck.stopLoop('b', 16);
deck.tick(15.5, 0.3);
assert(ctx.sources.length === 1, 'no copy scheduled at/after the stop boundary');

// past the boundary: the copy at 8s ends and the loop is cleaned up
deck.tick(16.1, 0.3);
assert(deck.activeRegionIds().length === 0, 'loop cleaned up after stop + copy ends');

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('deckAudio: all tests passed');
