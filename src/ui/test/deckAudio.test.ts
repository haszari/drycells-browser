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


// ---- effect buses: units exist independently of loops ----------------------

// effect units are built at applyFx with no loops; param writes reach the bus
{
  const clock6 = makeClock(0);
  const ctx6 = new FakeAudioContext();
  const deck6 = new DeckAudio({ now: clock6.now, ctx: ctx6 as unknown as AudioContext });
  deck6.buffer = {} as AudioBuffer;
  deck6.setTiming(120, 0);
  deck6.applyFx([{ category: 'drums', filter: { cutoff: 807, q: 7 } }]);
  assert(ctx6.biquads.length === 1, 'effect unit nodes built at applyFx with no loop playing');
  assert(
    ctx6.biquads[0].frequency.events.some((e) => e.method === 'set' && e.value === 807),
    'static yml param applied to the bus unit at load'
  );
  // param change on the same topology updates the live param, no rebuild
  deck6.applyFx([{ category: 'drums', filter: { cutoff: 1200, q: 7 } }]);
  assert(ctx6.biquads.length === 1, 'param-only change does not rebuild the bus');
  assert(
    ctx6.biquads[0].frequency.events.some((e) => e.method === 'set' && e.value === 1200),
    'param-only change applies to the live node'
  );
}

// partial yml block defaults come from shared effect definitions
{
  const clock7 = makeClock(0);
  const ctx7 = new FakeAudioContext();
  const deck7 = new DeckAudio({ now: clock7.now, ctx: ctx7 as unknown as AudioContext });
  deck7.buffer = {} as AudioBuffer;
  deck7.setTiming(120, 0);
  deck7.applyFx([{ category: 'drums', filter: {}, delay: {} }]);
  assert(ctx7.biquads[0].frequency.value === 20000, 'missing filter cutoff uses new default (20000)');
  assert(
    Math.abs(ctx7.delays[0].delayTime.value - 0.75 * 0.5) < 1e-9,
    'missing delay time uses default (0.75 beats at 120 bpm)'
  );
}

// loops route into their category bus; cats without a unit route to master
{
  const clock8 = makeClock(0);
  const ctx8 = new FakeAudioContext();
  const deck8 = new DeckAudio({ now: clock8.now, ctx: ctx8 as unknown as AudioContext });
  deck8.buffer = {} as AudioBuffer;
  deck8.setTiming(120, 0);
  deck8.applyFx([{ category: 'drums', filter: { cutoff: 800 } }]);
  const master = ctx8.gains[0];
  const drumsBusInput = ctx8.gains[1];
  const drumsRegion: Region = { id: 'k', type: 'loop', start: 0, length: 1, category: 'drums' };
  const bassRegion: Region = { id: 'b', type: 'loop', start: 0, length: 1, category: 'bass' };
  deck8.startLoop(drumsRegion, 0);
  deck8.startLoop(bassRegion, 0);
  clock8.advance(0.2);
  deck8.tick(0.2, 0.3);
  const drumsSrc = ctx8.sources.find((s) => s.started?.offset === 0 && ctx8.sources.indexOf(s) === 0);
  const copyGains = ctx8.sources.map((s) => s.connectedTo as FakeGain);
  assert(copyGains.some((g) => g.outputs[0] === drumsBusInput), 'drums copy routes into the drums bus');
  assert(copyGains.some((g) => g.outputs[0] === master), 'category without a unit routes to master');
  void drumsSrc;
}

// region category change re-routes live copies to the other category bus
{
  const clock9 = makeClock(0);
  const ctx9 = new FakeAudioContext();
  const deck9 = new DeckAudio({ now: clock9.now, ctx: ctx9 as unknown as AudioContext });
  deck9.buffer = {} as AudioBuffer;
  deck9.setTiming(120, 0);
  deck9.applyFx([
    { category: 'drums', filter: { cutoff: 800 } },
    { category: 'bass', filter: { cutoff: 400 } },
  ]);
  const region: Region = { id: 'r', type: 'loop', start: 0, length: 1, category: 'drums' };
  deck9.startLoop(region, 0);
  clock9.advance(0.2);
  deck9.tick(0.2, 0.3);
  const copyGain = ctx9.sources[0].connectedTo as FakeGain;
  const firstTarget = copyGain.outputs[0];
  deck9.updateRegion({ ...region, category: 'bass' });
  assert(copyGain.outputs[0] !== firstTarget, 'category change re-routes live copies');
  assert(copyGain.outputs.length === 1, 'copy gain has exactly one destination after re-route');
}

// topology change: make-before-break — new bus built, loops rewired, old bus
// output ramped to silence (swap util)
{
  const clock10 = makeClock(0);
  const ctx10 = new FakeAudioContext();
  const deck10 = new DeckAudio({ now: clock10.now, ctx: ctx10 as unknown as AudioContext });
  deck10.buffer = {} as AudioBuffer;
  deck10.setTiming(120, 0);
  deck10.applyFx([{ category: 'drums', filter: { cutoff: 800 } }]);
  const region: Region = { id: 'r', type: 'loop', start: 0, length: 1, category: 'drums' };
  deck10.startLoop(region, 0);
  clock10.advance(0.2);
  deck10.tick(0.2, 0.3);
  const copyGain = ctx10.sources[0].connectedTo as FakeGain;
  const oldBusInput = ctx10.gains[1];
  const oldBusOutput = ctx10.gains[2];
  deck10.applyFx([{ category: 'drums', filter: { cutoff: 800 }, reverb: { wet: 0.3, decay: 1, character: 0.5 } }]);
  assert(ctx10.gains.length > 6, 'replacement bus graph built');
  assert(copyGain.outputs[0] !== oldBusInput, 'playing copy rewired to the replacement bus');
  assert(
    oldBusOutput.events.some((e) => e.method === 'ramp' && e.value === 0),
    'retired bus ramped to silence'
  );
  assert(ctx10.convolvers.length === 2, 'new convolution reverb nodes exist on the replacement bus');
}

// tempo-dependent delay time scheduled at the boundary time
{
  const clock11 = makeClock(0);
  const ctx11 = new FakeAudioContext();
  const deck11 = new DeckAudio({ now: clock11.now, ctx: ctx11 as unknown as AudioContext });
  deck11.buffer = {} as AudioBuffer;
  deck11.setTiming(120, 0);
  deck11.applyFx([{ category: 'drums', delay: { time: 1, wet: 0.2, feedback: 0.4 } }]);
  deck11.setTargetTempo(150, 5);
  assert(
    ctx11.delays[0].delayTime.events.some((e) => e.method === 'set' && e.time === 5 && Math.abs(e.value - 0.4) < 1e-9),
    'delay time re-derived at the boundary time for the new tempo'
  );
}

// reverb internal echo delay is tempo-synced too
{
  const clock11b = makeClock(0);
  const ctx11b = new FakeAudioContext();
  const deck11b = new DeckAudio({ now: clock11b.now, ctx: ctx11b as unknown as AudioContext });
  deck11b.buffer = {} as AudioBuffer;
  deck11b.setTiming(120, 0);
  deck11b.applyFx([{ category: 'drums', reverb: {} }]);
  assert(Math.abs(ctx11b.delays[0].delayTime.value - 2) < 1e-9, 'reverb echo delay = 4 beats at 120 bpm');
  deck11b.setTargetTempo(150, 5);
  assert(
    ctx11b.delays[0].delayTime.events.some((e) => e.method === 'set' && e.time === 5 && Math.abs(e.value - 1.6) < 1e-9),
    'reverb echo delay re-derived at the boundary for new tempo'
  );
}

// one-shot (solo audition) routes through the category bus
{
  const clock12 = makeClock(0);
  const ctx12 = new FakeAudioContext();
  const deck12 = new DeckAudio({ now: clock12.now, ctx: ctx12 as unknown as AudioContext });
  deck12.buffer = {} as AudioBuffer;
  deck12.setTiming(120, 0);
  deck12.applyFx([{ category: 'drums', filter: { cutoff: 800 } }]);
  const busInput = ctx12.gains[1];
  deck12.playOnce({ id: 'hit', type: 'oneshot', start: 0, length: 1, category: 'drums' }, 1);
  const shotGain = ctx12.sources[0].connectedTo as FakeGain;
  assert(shotGain.outputs[0] === busInput, 'one-shot routes through the category bus');
}

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('deckAudio: all tests passed');
