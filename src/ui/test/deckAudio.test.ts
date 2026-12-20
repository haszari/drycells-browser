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

// stretch: source 120 → target 150 → playbackRate 1.25, shorter loop period
const clock2 = makeClock(0);
const ctx2 = new FakeAudioContext();
const deck2 = new DeckAudio({ now: clock2.now, ctx: ctx2 as unknown as AudioContext });
deck2.buffer = {} as AudioBuffer;
deck2.setTiming(120, 0);
deck2.setTargetTempo(150);
deck2.startLoop(region, 8);
deck2.tick(7.8, 0.3);
assert(ctx2.sources[0].playbackRate.value === 1.25, 'copy stretches 120 → 150 (playbackRate 1.25)');
// 16 beats at 150 bpm = 6.4 s loop period
deck2.tick(14.2, 0.3);
const second = ctx2.sources[1]?.started?.when ?? -1;
assert(ctx2.sources.length === 2 && Math.abs(second - 14.4) < 0.001, 'loop period uses the target tempo');

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('deckAudio: all tests passed');
