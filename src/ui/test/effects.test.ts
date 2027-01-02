// Headless tests for shared effect definitions, target presets/order, effect
// chain building/params and API canonicalization (sparse export).
// Run: npx tsx test/effects.test.ts
import { FakeAudioContext } from './fakeAudio';
import { buildUnitChain, applyFxParam } from '../src/audio/effects/chain';
import { buildFreeverb, applyFreeverbParam } from '../src/audio/effects/reverb/freeverb';
import {
  buildNoiseImpulseConvolution,
  applyNoiseImpulseConvolutionParam,
  makeNoiseImpulse,
} from '../src/audio/effects/reverb/noiseImpulseConvolution';
import {
  fxTargets,
  defaultFxTarget,
  targetParamKey,
  resolveDelayParams,
  resolveReverbParams,
  resolveFilterParams,
  resolveLevelParams,
} from '../../shared/effects';
import { canonicalize } from '../../api/src/lib/drycellStore';

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}
function close(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) < eps;
}

// ---- sparse defaults ----
{
  assert(resolveLevelParams({}).fader === 1 && resolveLevelParams({}).gain === 0, 'level defaults');
  const f = resolveFilterParams({});
  assert(f.mode === 'lowpass' && f.cutoff === 20000 && f.q === 1 && f.mix === 1, 'filter defaults');
  const d = resolveDelayParams({});
  assert(
    d.send === 1 && d.feedback === 0.5 && d.time === 0.75 && d.wet === 0.25 && d.filter.mode === 'off',
    'delay defaults'
  );
  const r = resolveReverbParams({});
  assert(
    r.send === 1 && r.decay === 1 && r.character === 0.8 && r.wet === 0.25 &&
      r.filter.mode === 'highpass' && r.filter.cutoff === 350 && close(r.filter.q, 0.75) && r.filter.mix === 1,
    'reverb defaults incl prefilter highpass 350 q0.75'
  );
}

// ---- target ordering, presets, prefilter visibility, default target ----
{
  const effects = [
    {
      category: 'drums',
      level: {},
      filter: { mode: 'lowpass' as const },
      delay: {},
      reverb: {},
    },
  ];
  const targets = fxTargets(effects);
  const values = targets.map((t) => t.value);
  const order = (v: string) => values.indexOf(v);
  assert(order('category:drums.level.fader') < order('category:drums.filter.cutoff'), 'tweakable 1 sorted before others');
  assert(order('category:drums.filter.cutoff') < order('category:drums.delay.send'), 'unit order level→filter→delay→reverb');
  assert(order('category:drums.delay.send') < order('category:drums.reverb.send'), 'delay before reverb in same tweakable');
  assert(
    order('category:drums.reverb.wet') < order('category:drums.reverb.filter.cutoff'),
    'reverb top-level param before nested prefilter'
  );
  assert(!values.some((v) => v.includes('delay.filter.')), 'delay prefilter default off hides prefilter targets');
  assert(values.some((v) => v.includes('reverb.filter.cutoff')), 'reverb prefilter default highpass lists targets');
  assert(!values.some((v) => v.endsWith('.mode')), 'string enum mode is not macro-targetable');

  const cutoff = targets.find((t) => t.value === 'category:drums.filter.cutoff');
  assert(cutoff?.range[0] === 200 && cutoff?.range[1] === 12000 && cutoff?.curve === -5, 'cutoff preset');
  const q = targets.find((t) => t.value === 'category:drums.filter.q');
  assert(q?.range[0] === 0.7 && q?.range[1] === 8 && q?.curve === 0, 'q preset');
  const decay = targets.find((t) => t.value === 'category:drums.reverb.decay');
  assert(decay?.range[0] === 0 && decay?.range[1] === 1 && decay?.curve === 0, 'decay preset');
  const fb = targets.find((t) => t.value === 'category:drums.delay.feedback');
  assert(fb?.range[0] === 0 && fb?.range[1] === 1 && fb?.curve === 0, 'feedback preset full range linear');
  const gain = targets.find((t) => t.value === 'category:drums.level.gain');
  assert(gain?.tweakable === 3 && gain?.range[0] === -24 && gain?.range[1] === 24 && gain?.curve === 0, 'tweakable 3 fallback full range/curve 0');

  const def = defaultFxTarget(effects);
  assert(def?.value === 'category:drums.level.fader', 'default target = first tweakable-1 target');
  const defNoLevel = defaultFxTarget([{ category: 'drums', filter: { mode: 'lowpass' } }]);
  assert(defNoLevel?.value === 'category:drums.filter.cutoff', 'default target skips absent level');
  assert(targetParamKey('category:drums.delay.filter.cutoff') === 'cutoff', 'targetParamKey uses last segment');
}

// ---- native effect chain build + live params ----
{
  const ctx = new FakeAudioContext();
  const { live } = buildUnitChain(
    ctx as unknown as AudioContext,
    {
      level: { fader: 0.5, gain: 6 },
      filter: { mode: 'lowpass', cutoff: 800, q: 4, mix: 0.25 },
      delay: {
        send: 0.8,
        feedback: 0.3,
        time: 1,
        wet: 0.4,
        filter: { mode: 'highpass', cutoff: 500, q: 0.9, mix: 0.5 },
      },
      reverb: {
        send: 0.6,
        decay: 0.5,
        character: 0.2,
        wet: 0.3,
        filter: { mode: 'off', cutoff: 1000, q: 1, mix: 1 },
      },
    },
    120
  );
  assert(live.level?.kind === 'level' && close(live.level.node.gain.value, 0.5 * Math.pow(10, 6 / 20), 1e-6), 'level gain = fader × dB gain');
  assert(live.filter?.kind === 'filter' && close(live.filter.dry.gain.value, 0.75) && close(live.filter.wet.gain.value, 0.25), 'filter mix 25% crossfade gains');

  // filter mix/mode live updates (scheduled AudioParam events)
  const filter = live.filter!;
  applyFxParam(ctx as unknown as AudioContext, 120, filter, 'mix', 0.5, 1);
  assert(
    filter.dry.gain.events.some((e) => e.method === 'set' && e.time === 1 && close(e.value, 0.5)) &&
      filter.wet.gain.events.some((e) => e.method === 'set' && e.time === 1 && close(e.value, 0.5)),
    'filter mix update crossfade'
  );
  applyFxParam(ctx as unknown as AudioContext, 120, filter, 'mode', 'off', 2);
  assert(
    filter.dry.gain.events.some((e) => e.method === 'set' && e.time === 2 && e.value === 1) &&
      filter.wet.gain.events.some((e) => e.method === 'set' && e.time === 2 && e.value === 0),
    'filter mode off bypasses'
  );

  const delay = live.delay!;
  assert(delay.kind === 'delay' && close(delay.send.gain.value, 0.8) && close(delay.feedback.gain.value, 0.3) && close(delay.wet.gain.value, 0.4), 'delay send/feedback/wet values');
  assert(close(delay.delay.delayTime.value, 0.5), 'delay time beats→seconds at 120 bpm');
  assert(close(delay.prefilter.dry.gain.value, 0.5) && close(delay.prefilter.wet.gain.value, 0.5), 'delay prefilter mix crossfade');
  applyFxParam(ctx as unknown as AudioContext, 120, delay, 'time', 2, 3);
  assert(
    delay.delay.delayTime.events.some((e) => e.method === 'set' && e.time === 3 && close(e.value, 1)),
    'delay time live update converted with bpm'
  );
  applyFxParam(ctx as unknown as AudioContext, 120, delay, 'filter.cutoff', 700, 4);
  assert(
    delay.prefilter.node.frequency.events.some((e) => e.method === 'set' && e.time === 4 && e.value === 700),
    'nested prefilter param path updates delay filter'
  );

  const reverb = live.reverb!;
  assert(reverb.kind === 'reverb' && close(reverb.send.gain.value, 0.6) && close(reverb.wet.gain.value, 0.3), 'reverb send/wet values');
  assert(close(reverb.prefilter.dry.gain.value, 1) && close(reverb.prefilter.wet.gain.value, 0), 'reverb prefilter off bypasses');
  assert(reverb.core.engine === 'ir-bank-convolution', 'active reverb engine is ir-bank convolution');
  const core = reverb.core;
  if (core.engine !== 'ir-bank-convolution') throw new Error('expected ir-bank convolution');
  assert(ctx.convolvers.length === 2 && core.live.slots.length === 2, 'ir-bank convolution reverb uses two convolver slots');
  assert(core.live.slots.some((s) => s.convolver.buffer != null), 'active convolver slot has IR buffer');
  assert(close(core.live.echoDelay.delayTime.value, (4 * 60) / 120), 'reverb echo delay synced to 4 beats at bpm');
  const initialKey = core.live.currentKey;
  applyFxParam(ctx as unknown as AudioContext, 120, reverb, 'decay', 1, 5);
  assert(core.live.currentKey !== initialKey, 'decay band change selects new IR');
  assert(core.live.slots.every((s) => s.convolver.buffer != null), 'after change both convolver slots have IR buffers');
  assert(
    core.live.slots.some((slot) =>
      slot.gain.gain.events.some((e) => e.method === 'ramp' && close(e.time, 5 + 0.2))
    ),
    'IR change schedules smooth crossfade ramp'
  );
  applyFxParam(ctx as unknown as AudioContext, 120, reverb, 'character', 1, 6);
  assert(core.live.currentKey.startsWith('3:'), 'character change selects cathedral profile IR');
  assert(reverb.prefilter.mode === 'off', 'reverb prefilter retains explicit off mode');
}

// Freeverb module remains available as an alternate reverb core
{
  const fvCtx = new FakeAudioContext();
  const fv = buildFreeverb(fvCtx as unknown as AudioContext, 8, 0.8);
  assert(fv.live.combs.length === 24 && fv.live.allpasses.length === 12, 'Freeverb alternative graph exists');
  assert(fv.live.combs.every((c) => c.damp.Q.value === -6), 'Freeverb damping Q -6 dB');
  applyFreeverbParam(fvCtx as unknown as AudioContext, fv.live, 'decay', 2, 1);
  assert(fv.live.output.gain.events.some((e) => e.method === 'set' && e.time === 1), 'Freeverb decay updates output compensation');
}

// Noise-impulse single-convolver core remains available as a third alternate option
{
  const lctx = new FakeAudioContext();
  const noiseImpulse = buildNoiseImpulseConvolution(lctx as unknown as AudioContext, 0.5, 0.7);
  assert(
    lctx.convolvers.length === 1 && noiseImpulse.live.kind === 'noise-impulse-convolution',
    'noise-impulse single-convolver reverb graph exists'
  );
  assert(lctx.convolvers[0].buffer != null, 'noise-impulse convolver has generated noise IR');
  const impulse = makeNoiseImpulse(lctx as unknown as AudioContext, 4, 0.7) as unknown as {
    numberOfChannels: number;
    length: number;
  };
  assert(
    impulse.numberOfChannels === 2 && impulse.length === Math.floor(44100 * (4 * 0.7 + 0.5)),
    'noise-impulse IR length follows decay*size+0.5 formula'
  );
  const firstBuffer = lctx.convolvers[0].buffer;
  applyNoiseImpulseConvolutionParam(lctx as unknown as AudioContext, noiseImpulse.live, 'decay', 1, 1);
  assert(lctx.convolvers[0].buffer !== firstBuffer, 'noise-impulse decay change regenerates the IR buffer');
  const secondBuffer = lctx.convolvers[0].buffer;
  applyNoiseImpulseConvolutionParam(lctx as unknown as AudioContext, noiseImpulse.live, 'character', 0.2, 2);
  assert(lctx.convolvers[0].buffer !== secondBuffer, 'noise-impulse character change regenerates the IR buffer');
}

// ---- API canonicalization: new schema only, sparse params, empty blocks, key order ----
{
  const d = canonicalize({
    version: 3,
    drycell: { slug: 's', title: 'S' },
    effects: [
      {
        category: 'drums',
        level: {},
        delay: { wet: 0.3, time: 1, feedback: 0.2 },
        reverb: { filter: { q: 0.8, mode: 'lowpass' }, character: 0.4 },
      },
    ],
    regions: [],
    macros: [],
  });
  assert(d.effects[0].level !== undefined && Object.keys(d.effects[0].level).length === 0, 'empty level block preserved');
  assert(
    JSON.stringify(Object.keys(d.effects[0].delay ?? {})) === JSON.stringify(['feedback', 'time', 'wet']),
    'delay params in canonical display order, present keys only (wet)'
  );
  assert(
    JSON.stringify(Object.keys((d.effects[0].reverb?.filter ?? {}) as object)) === JSON.stringify(['mode', 'q']),
    'nested prefilter params canonical order'
  );
  assert(d.effects[0].reverb?.character === 0.4 && d.effects[0].reverb?.filter?.mode === 'lowpass', 'reverb values preserved');
  assert(d.effects[0].delay?.send === undefined, 'omitted delay send not filled with default');
}

if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('effects: all tests passed');
