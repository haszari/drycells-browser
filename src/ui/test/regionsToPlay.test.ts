// Headless tests for the trigger filter (deck → category → part with scene
// groups in between). Run from src/ui: npm test.

import { regionsToPlay } from '../src/audio/engine';
import type { Drycell } from '../src/data/types';

let failures = 0;

function assert(cond: boolean, msg: string): void {
  if (cond) {
    console.log(`ok: ${msg}`);
  } else {
    failures += 1;
    console.error(`not ok: ${msg}`);
  }
}

function mkDrycell(regions: Drycell['regions']): Drycell {
  return {
    version: 1,
    drycell: { slug: 't', title: 't', bpm: 120, key: null, rating: 0, tags: [], firstBeatSec: 0 },
    effects: [],
    regions,
    perform: [],
  };
}

const kick = { id: 'kick', type: 'loop' as const, category: 'drums' as const, scene: 'verse', start: 0, length: 16 };
const snare = { id: 'snare', type: 'loop' as const, category: 'drums' as const, scene: 'verse', start: 0, length: 16 };
const hats = { id: 'hats', type: 'loop' as const, category: 'drums' as const, scene: 'verse', start: 0, length: 16 };
const hatsChorus = { id: 'hats-chorus', type: 'loop' as const, category: 'drums' as const, scene: 'chorus', start: 0, length: 16 };
const bass = { id: 'bass', type: 'loop' as const, category: 'bass' as const, start: 0, length: 16 };
const basslineV = { id: 'bassline-v', label: 'bassline', type: 'loop' as const, category: 'synth' as const, scene: 'verse', start: 0, length: 16 };
const basslineC = { id: 'bassline-c', label: 'bassline', type: 'loop' as const, category: 'synth' as const, scene: 'chorus', start: 0, length: 16 };
const stab = { id: 'stab', type: 'oneshot' as const, category: 'fx' as const, start: 0, length: 1 };
const off = { id: 'off', type: 'loop' as const, category: 'drums' as const, scene: 'verse', start: 0, length: 16, disabled: true };

function all(d: Drycell): { cats: Set<string>; parts: Set<string> } {
  return {
    cats: new Set(d.regions.map((r) => r.category ?? '~')),
    parts: new Set(d.regions.map((r) => r.id)),
  };
}

// baseline: everything on, selected scene plays
{
  const d = mkDrycell([kick, snare, hats, hatsChorus, bass, stab, off]);
  const t = all(d);
  const ids = regionsToPlay(d, { 'drums': 'verse' }, t.cats, t.parts).map((r) => r.id);
  assert(ids.includes('kick') && ids.includes('snare') && ids.includes('hats'), 'selected-scene parts play');
  assert(!ids.includes('hats-chorus'), 'other-scene parts do not play');
  assert(ids.includes('bass'), 'un-scened loop plays');
  assert(!ids.includes('stab'), 'one-shots never play');
  assert(!ids.includes('off'), 'disabled regions never play');
}

// category off silences its parts regardless of part toggles
{
  const d = mkDrycell([kick, snare, bass]);
  const t = all(d);
  t.cats.delete('drums');
  const ids = regionsToPlay(d, {}, t.cats, t.parts).map((r) => r.id);
  assert(!ids.includes('kick') && !ids.includes('snare'), 'category off silences all its parts');
  assert(ids.includes('bass'), 'other categories unaffected');
}

// part off silences only that region
{
  const d = mkDrycell([kick, snare]);
  const t = all(d);
  t.parts.delete('snare');
  const ids = regionsToPlay(d, {}, t.cats, t.parts).map((r) => r.id);
  assert(ids.includes('kick') && !ids.includes('snare'), 'part off silences only that region');
}

// un-scened regions obey toggles too
{
  const d = mkDrycell([bass]);
  const t = all(d);
  t.parts.delete('bass');
  assert(regionsToPlay(d, {}, t.cats, t.parts).length === 0, 'un-scened region obeys part toggle');
  const t2 = all(d);
  t2.cats.delete('bass');
  assert(regionsToPlay(d, {}, t2.cats, t2.parts).length === 0, 'un-scened region obeys category toggle');
}

// category off wins even when the part is on and the scene matches
{
  const d = mkDrycell([hatsChorus]);
  const t = all(d);
  t.cats.delete('drums');
  const ids = regionsToPlay(d, { drums: 'chorus' }, t.cats, t.parts).map((r) => r.id);
  assert(!ids.includes('hats-chorus'), 'category off wins over matching scene and part on');
}

// same label across scenes = one part: one toggle gates all its regions,
// scene selection picks which region sounds
{
  const d = mkDrycell([basslineV, basslineC]);
  const t = all(d);
  // part set uses the part identity (label), not region ids
  t.parts = new Set(['bassline']);
  assert(
    regionsToPlay(d, { synth: 'verse' }, t.cats, t.parts).map((r) => r.id).join() === 'bassline-v',
    'label part: verse selection sounds the verse region'
  );
  assert(
    regionsToPlay(d, { synth: 'chorus' }, t.cats, t.parts).map((r) => r.id).join() === 'bassline-c',
    'label part: chorus selection sounds the chorus region'
  );
  t.parts.delete('bassline');
  assert(regionsToPlay(d, { synth: 'verse' }, t.cats, t.parts).length === 0, 'label part off silences every region');
}

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('regionsToPlay: all tests passed');
