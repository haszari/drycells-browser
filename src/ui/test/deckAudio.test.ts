// Headless test of the real DeckAudio (fake AudioContext + virtual clock):
// the stop-before-boundary path must not schedule the copy at the boundary.
// Run: npx tsx test/deckAudio.test.ts
import { DeckAudio } from '../src/audio/audioEngine';
import { FakeAudioContext, FakeGain, makeClock } from './fakeAudio';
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

// regression: a copy scheduled after the stop plan, starting just below the
// boundary, must fade at the boundary — not play its full body past the stop
{
  const clock3 = makeClock(0);
  const ctx3 = new FakeAudioContext();
  const deck3 = new DeckAudio({ now: clock3.now, ctx: ctx3 as unknown as AudioContext });
  deck3.buffer = {} as AudioBuffer;
  deck3.setTiming(120, 0);
  deck3.startLoop(region, 8);
  deck3.tick(7.8, 0.3); // copy at 8 (ends 16)
  deck3.tick(15.8, 0.3); // copy at 16 (ends 24); next copy due at 24
  deck3.stopLoop('b', 24.25); // stop lands mid-body of the next copy
  deck3.tick(23.95, 0.3); // schedules the copy at 24 (24 < stopAt)
  const copy = ctx3.sources[2];
  assert(copy?.started?.when === 24, 'spanning copy scheduled below the boundary');
  const gain = (copy?.connectedTo as FakeGain | undefined)?.events ?? [];
  const fadeSec = 0.25 * 0.5; // STOP_FADE_BEATS at 120 bpm
  assert(
    gain.some((e) => e.method === 'set' && Math.abs(e.time - 24.25) < 0.001),
    'stop fade holds the gain at the boundary'
  );
  assert(
    gain.some((e) => e.method === 'ramp' && e.value === 0 && Math.abs(e.time - (24.25 + fadeSec)) < 0.001),
    'stop fade ramps to silence at the boundary'
  );
}

// regression: a copy scheduled before the stop, starting at the boundary,
// must be muted outright — no transient, no level jump
{
  const clock4 = makeClock(0);
  const ctx4 = new FakeAudioContext();
  const deck4 = new DeckAudio({ now: clock4.now, ctx: ctx4 as unknown as AudioContext });
  deck4.buffer = {} as AudioBuffer;
  deck4.setTiming(120, 0);
  deck4.startLoop(region, 8);
  deck4.tick(7.8, 0.3); // copy at 8 (ends 16)
  deck4.tick(15.8, 0.3); // copy at 16, scheduled before the stop is known
  deck4.stopLoop('b', 16); // boundary exactly at the next copy start
  const copy = ctx4.sources[1];
  const gain = (copy?.connectedTo as FakeGain | undefined)?.events ?? [];
  assert(
    gain.filter((e) => e.time >= 16).every((e) => e.value === 0),
    'boundary copy is muted — no gain, no transient'
  );
}

// regression: retempo never resurrects a loop that is already stopping
{
  const clock5 = makeClock(0);
  const ctx5 = new FakeAudioContext();
  const deck5 = new DeckAudio({ now: clock5.now, ctx: ctx5 as unknown as AudioContext });
  deck5.buffer = {} as AudioBuffer;
  deck5.setTiming(120, 0);
  deck5.startLoop(region, 8);
  deck5.tick(7.8, 0.3); // copy at 8
  deck5.stopLoop('b', 16); // stop marked
  deck5.retempo(20); // a tempo change lands later — the stop must win
  assert(deck5.activeRegionIds().length === 0, 'stopping loop not restarted by retempo');
}

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('deckAudio: all tests passed');
