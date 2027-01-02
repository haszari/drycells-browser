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
  regions: [
    { id: 'kick', type: 'loop', category: 'drums', scene: 'verse', start: 0, length: 16 },
    { id: 'snare', type: 'loop', category: 'drums', scene: 'verse', start: 0, length: 16 },
    { id: 'hats', type: 'loop', category: 'drums', scene: 'chorus', start: 0, length: 16 },
    { id: 'bass', type: 'loop', category: 'bass', start: 0, length: 16 },
  ],
  macros: [],
};

// Shared fakes: one virtual clock drives both the controller and the decks.
const clock = makeClock(0);
const fakeCtx = new FakeAudioContext();
_setCtxForTesting(fakeCtx as unknown as AudioContext);
_setNowForTesting(clock.now);
const loadedUrls: string[] = [];
_setDeckAudioFactoryForTesting(() => {
  const d = new DeckAudio({ now: clock.now, ctx: fakeCtx as unknown as AudioContext });
  // stub the decode: a full deck reset clears the buffer, so the load must
  // provide one (as the real decode does)
  d.load = async (url: string) => {
    loadedUrls.push(url);
    d.buffer = {} as AudioBuffer;
  };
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

  // deck-b joins the running clock: willPlay, then playing at the boundary
  b.dispatch({ type: 'triggerDeck', deckId: 'deck-b' });
  assert(engineStore.getState().decks['deck-b'].visual === 'willPlay', 'deck-b willPlay (pending boundary)');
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

// test 2: quantized tempo change — audio scheduled ahead, applied at the boundary
{
  const a = createDeckController({ deckId: 'deck-a' });
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-a', d: drycell });
  clock.advance(1);
  const anchor = clock.now() + 0.05; // the cold-start anchor
  a.dispatch({ type: 'triggerDeck', deckId: 'deck-a' });
  clock.advance(0.2); // past the cold-start anchor, so the boundary is beat 16

  setTransportTempo(150);
  assert(engineStore.getState().transport.tempo === 120, 'tempo change pending while playing');
  assert(engineStore.getState().transport.pendingTempo === 150, 'pendingTempo exposed in the snapshot');

  const boundaryTime = anchor + 16 * 0.5; // beat 16 at 120 bpm
  tick(7.7); // boundary enters the 0.3s lookahead window
  const ahead = fakeCtx.sources.some(
    (s) => s.playbackRate.value === 150 / 120 && Math.abs((s.started?.when ?? -1) - boundaryTime) < 0.001
  );
  assert(ahead, 'retempo copies scheduled ahead at the exact boundary time');
  assert(engineStore.getState().transport.tempo === 120, 'still pending before the boundary');

  tick(0.2);
  assert(engineStore.getState().transport.tempo === 150, 'tempo applied at the boundary');
  assert(engineStore.getState().transport.pendingTempo === null, 'pendingTempo cleared after the boundary');
  const stretched = fakeCtx.sources.some((s) => s.playbackRate.value === 150 / 120);
  assert(stretched, 'copies re-stretched to the new tempo');

  a.dispose();
}

// test 3: category and part toggles — dormant pre-config, quantized while playing
{
  const a = createDeckController({ deckId: 'deck-a' });
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-a', d: drycell });

  const cats = () => engineStore.getState().decks['deck-a'].categories;
  const cat = (name: string) => cats().find((c) => c.name === name);
  const part = (name: string) => cats().flatMap((c) => c.parts).find((p) => p.name === name);

  // default: everything triggered
  assert(cat('drums')?.visual === 'selected', 'category on, dormant (deck stopped)');
  assert(part('hats')?.visual === 'selected', 'part on, dormant');
  assert(cat('drums')?.inert === false, 'category not inert (parts in verse)');
  assert(part('hats')?.inert === true, 'hats inert (chorus not selected)');
  assert(part('hats')?.visual === 'selected', 'scene-mismatched part shows dormant on, not playing');
  assert(part('kick')?.triggerable === false, 'single-scene part is not triggerable (scene is boss)');
  assert(part('bass')?.triggerable === true, 'un-scened part is triggerable');

  // dormant toggles edit the mute map immediately
  a.dispatch({ type: 'toggleDeckPart', deckId: 'deck-a', partName: 'snare', on: false });
  assert(part('snare')?.visual === 'idle', 'part off while stopped shows idle');
  a.dispatch({ type: 'toggleDeckCategory', deckId: 'deck-a', category: 'bass', on: false });
  assert(cat('bass')?.visual === 'idle', 'category off while stopped shows idle');

  // cold start plays the pre-configured subset: kick only from drums
  a.dispatch({ type: 'triggerDeck', deckId: 'deck-a' });
  clock.advance(0.2); // past the cold-start anchor, so toggles land at beat 16
  const active = () => a.audio.activeRegionIds();
  assert(active().includes('kick') && !active().includes('snare'), 'cold start honours part mute');
  assert(!active().includes('bass'), 'cold start honours category mute');
  assert(part('snare')?.inert === false, 'snare not inert when its scene plays');
  assert(part('hats')?.visual === 'selected', 'sounding sets exclude scene-mismatched parts');

  // category off cascades: its parts show inert
  a.dispatch({ type: 'toggleDeckCategory', deckId: 'deck-a', category: 'drums', on: false });
  assert(cat('drums')?.visual === 'willStop', 'category off while playing willStop');
  assert(part('kick')?.inert === true, 'part inert under an off category');

  // quantized: still sounding until the boundary
  tick(0.05);
  assert(cat('drums')?.visual === 'willStop', 'category still willStop before the boundary');
  tick(8.2);
  assert(cat('drums')?.visual === 'idle', 'category idle after the boundary');
  assert(part('kick')?.visual === 'selected' && part('kick')?.inert, 'part dormant-on + inert under an off category');

  // re-trigger the category while playing: willPlay until the boundary
  a.dispatch({ type: 'toggleDeckCategory', deckId: 'deck-a', category: 'drums', on: true });
  assert(cat('drums')?.visual === 'willPlay', 'category on while playing willPlay');
  tick(8.2);
  assert(cat('drums')?.visual === 'playing', 'category playing after the boundary');
  assert(part('kick')?.visual === 'playing', 'part playing after the boundary');

  a.dispose();
}

// test 4: label part identity — regions sharing a label are one unit across scenes
{
  const d: Drycell = {
    ...drycell,
    regions: [
      { id: 'bl-v', label: 'bassline', type: 'loop', category: 'synth', scene: 'verse', start: 0, length: 16 },
      { id: 'bl-c', label: 'bassline', type: 'loop', category: 'synth', scene: 'chorus', start: 0, length: 16 },
    ],
  };
  const a = createDeckController({ deckId: 'deck-a' });
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-a', d });
  const synth = engineStore.getState().decks['deck-a'].categories.find((c) => c.name === 'synth');
  assert(synth?.parts.length === 1 && synth.parts[0].name === 'bassline', 'same label collapses to one part unit');
  assert(synth?.parts[0].inert === false, 'multi-scene part is not inert');
  assert(synth?.parts[0].triggerable === true, 'label part spanning scenes is triggerable');

  // one toggle gates the part in every scene
  a.dispatch({ type: 'toggleDeckPart', deckId: 'deck-a', partName: 'bassline', on: false });
  assert(engineStore.getState().decks['deck-a'].categories.find((c) => c.name === 'synth')?.parts[0].visual === 'idle', 'label part off shows idle');

  a.dispose();
}

// test 5: re-triggering a category with every part off enables one part
{
  const a = createDeckController({ deckId: 'deck-a' });
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-a', d: drycell });
  const part = (name: string) =>
    engineStore.getState().decks['deck-a'].categories.flatMap((c) => c.parts).find((p) => p.name === name);
  for (const p of ['kick', 'snare', 'hats']) {
    a.dispatch({ type: 'toggleDeckPart', deckId: 'deck-a', partName: p, on: false });
  }
  a.dispatch({ type: 'toggleDeckCategory', deckId: 'deck-a', category: 'drums', on: false });
  assert(part('kick')?.visual === 'idle', 'all drums parts off');

  a.dispatch({ type: 'toggleDeckCategory', deckId: 'deck-a', category: 'drums', on: true });
  assert(part('kick')?.visual === 'selected', 're-trigger enables the first in-scene part');
  assert(part('snare')?.visual === 'idle', 'other parts stay off');

  a.dispose();
}

// test 6: loading a different song is a full reset and reloads its own audio
{
  const a = createDeckController({ deckId: 'deck-x' });
  const other: Drycell = {
    ...drycell,
    drycell: { ...drycell.drycell, slug: 'other', title: 'other' },
  };
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-x', d: drycell });
  a.dispatch({ type: 'toggleDeckPart', deckId: 'deck-x', partName: 'snare', on: false });
  a.dispatch({ type: 'toggleDeckCategory', deckId: 'deck-x', category: 'bass', on: false });
  const before = loadedUrls.length;
  const beforeOld = loadedUrls.filter((u) => u === '/api/drycells/x/audio').length;
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-x', d: other });
  const part = (name: string) =>
    engineStore.getState().decks['deck-x'].categories.flatMap((c) => c.parts).find((p) => p.name === name);
  assert(
    loadedUrls.slice(before).includes('/api/drycells/other/audio'),
    'a different song reloads its own audio'
  );
  assert(
    loadedUrls.filter((u) => u === '/api/drycells/x/audio').length === beforeOld,
    'the old song is not loaded again'
  );
  assert(part('snare')?.visual === 'selected', 'a different song resets toggles to defaults');
  assert(
    engineStore.getState().decks['deck-x'].categories.find((c) => c.name === 'bass')?.visual === 'selected',
    'a different song resets category toggles to defaults'
  );
  a.dispose();
}


// test 7: loaded deck is fully live — tempo, static defaults, macro position
{
  const fxDrycell: Drycell = {
    ...drycell,
    drycell: { ...drycell.drycell, slug: 'fxsong', title: 'fxsong' },
    effects: [
      { category: 'drums', filter: { cutoff: 500, q: 1 } },
      { category: 'bass', filter: { cutoff: 700, q: 1 } },
    ],
    macros: [
      {
        slug: 'tone',
        default: 0,
        mappings: [{ target: 'category:drums.filter.cutoff', range: [200, 2000], curve: 0 }],
      },
    ],
  };
  const a = createDeckController({ deckId: 'deck-fx' });
  setTransportTempo(150);
  const before = fakeCtx.biquads.length;
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-fx', d: fxDrycell });
  assert(fakeCtx.biquads.length === before + 2, 'effect units built at load with no loop playing');
  assert(fakeCtx.biquads[before].frequency.value === 500, 'engine constructs from yml values');

  const lastSet = (param: { events: { method: string; value: number }[] }) => {
    const sets = param.events.filter((e) => e.method === 'set');
    return sets.length ? sets[sets.length - 1].value : undefined;
  };
  assert(
    lastSet(fakeCtx.biquads[before].frequency) === 200,
    'macro default position applied on load, overriding the static yml value'
  );
  assert(lastSet(fakeCtx.biquads[before + 1].frequency) === 700, 'unmapped param keeps the yml value');
  assert(
    (a.audio as unknown as { targetBpm: number }).targetBpm === 150,
    'load applies the runtime tempo'
  );

  setTransportTempo(160);
  assert(
    (a.audio as unknown as { targetBpm: number }).targetBpm === 160,
    'tempo change while stopped propagates to loaded decks'
  );

  a.dispatch({
    type: 'loadDeckDrycell',
    deckId: 'deck-fx',
    d: { ...fxDrycell, effects: [{ category: 'drums', filter: { cutoff: 5000, q: 1 } }, { category: 'bass', filter: { cutoff: 700, q: 1 } }] },
  });
  assert(
    lastSet(fakeCtx.biquads[before].frequency) === 200,
    'macro-mapped param stays knob-owned after a metadata re-apply'
  );
  a.dispose();
  setTransportTempo(120);
}

// test 8: targeted macro updates — default-only is silent; mapping changes
// re-apply static fx then macros; knob positions are preserved
{
  const macrosDrycell: Drycell = {
    ...drycell,
    drycell: { ...drycell.drycell, slug: 'macrosong', title: 'macrosong' },
    effects: [
      { category: 'drums', filter: { cutoff: 500, q: 1 } },
      { category: 'bass', filter: { cutoff: 700, q: 1 } },
    ],
    macros: [
      {
        slug: 'tone',
        default: 0,
        mappings: [{ target: 'category:drums.filter.cutoff', range: [200, 2000], curve: 0 }],
      },
    ],
  };
  const a = createDeckController({ deckId: 'deck-macro-set' });
  const before = fakeCtx.biquads.length;
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-macro-set', d: macrosDrycell });
  const freq = fakeCtx.biquads[before].frequency;
  const sets = () => freq.events.filter((e) => e.method === 'set');
  const lastSet = () => {
    const s = sets();
    return s.length ? s[s.length - 1].value : undefined;
  };
  assert(lastSet() === 200, 'macro default applied on load');

  const setsBeforeDefault = sets().length;
  a.dispatch({
    type: 'setDeckMacros',
    deckId: 'deck-macro-set',
    macros: [
      {
        slug: 'tone',
        default: 0.9,
        mappings: [{ target: 'category:drums.filter.cutoff', range: [200, 2000], curve: 0 }],
      },
    ],
  });
  assert(
    sets().length === setsBeforeDefault && lastSet() === 200,
    'default-only macro change does no audio work'
  );

  a.dispatch({
    type: 'setDeckMacros',
    deckId: 'deck-macro-set',
    macros: [
      {
        slug: 'tone',
        default: 0.9,
        mappings: [{ target: 'category:drums.filter.cutoff', range: [400, 2000], curve: 0 }],
      },
    ],
  });
  assert(lastSet() === 400, 'mapping change re-applies with the preserved knob position');

  a.dispatch({ type: 'setDeckMacros', deckId: 'deck-macro-set', macros: [] });
  assert(lastSet() === 500, 'removing a macro restores the static yml value');
  a.dispose();
}

// test 9: disabled mappings are skipped and re-enable/disable re-applies static
// fx; live macro positions publish without rebuilding deck snapshots
{
  const disabledDrycell: Drycell = {
    ...drycell,
    drycell: { ...drycell.drycell, slug: 'disabledsong', title: 'disabledsong' },
    effects: [{ category: 'drums', filter: { cutoff: 500, q: 1 } }],
    macros: [
      {
        slug: 'tone',
        default: 0.5,
        mappings: [
          { target: 'category:drums.filter.cutoff', range: [200, 2000], curve: 0, disabled: true },
        ],
      },
    ],
  };
  const a = createDeckController({ deckId: 'deck-disabled' });
  const before = fakeCtx.biquads.length;
  a.dispatch({ type: 'loadDeckDrycell', deckId: 'deck-disabled', d: disabledDrycell });
  const freq = fakeCtx.biquads[before].frequency;
  const lastSet = () => {
    const sets = freq.events.filter((e) => e.method === 'set');
    return sets.length ? sets[sets.length - 1].value : undefined;
  };
  assert(lastSet() === 500, 'disabled mapping skips macro and keeps static yml value');

  a.dispatch({
    type: 'setDeckMacros',
    deckId: 'deck-disabled',
    macros: [
      {
        slug: 'tone',
        default: 0.5,
        mappings: [{ target: 'category:drums.filter.cutoff', range: [200, 2000], curve: 0 }],
      },
    ],
  });
  assert(lastSet() === 1100, 'enabling mapping re-applies mapped value');

  a.dispatch({ type: 'moveDeckMacroKnob', deckId: 'deck-disabled', slug: 'tone', value: 1 });
  assert(lastSet() === 2000, 'live macro knob moves mapped param');
  assert(engineStore.getState().macroKnobs['deck-disabled']?.tone === 1, 'macro knob position observable');
  const deckSnapshot = engineStore.getState().decks['deck-disabled'];

  a.dispatch({
    type: 'setDeckMacros',
    deckId: 'deck-disabled',
    macros: [
      {
        slug: 'tone',
        default: 1,
        mappings: [
          { target: 'category:drums.filter.cutoff', range: [200, 2000], curve: 0, disabled: true },
        ],
      },
    ],
  });
  assert(lastSet() === 500, 'disabling mapping restores static yml value');
  assert(engineStore.getState().decks['deck-disabled'] === deckSnapshot, 'macro updates do not rebuild deck snapshots');
  a.dispose();
}

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('deckController: all tests passed');
