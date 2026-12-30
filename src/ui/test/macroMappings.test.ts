// Headless tests for macro mapping helpers: effective/inverse math, target
// uniqueness/default selection, category rewrite, sparse writes, color blend
// and API canonicalization of disabled mappings.
// Run: npx tsx test/macroMappings.test.ts
import {
  changeMappingTarget,
  chooseDefaultTarget,
  clampToSpec,
  effectiveMappedValue,
  enabledMappingsByTarget,
  invertMapping,
  mappingValue,
  paramNorm,
  rewriteMacroTargetCategory,
  setEffectParamByTarget,
  takenTargets,
  targetSpec,
} from '../src/data/macroMappings';
import { blendCategoryColors, contrastColor } from '../src/data/categories';
import { canonicalize } from '../../api/src/lib/drycellStore';
import { cutoffUnit, formatCutoff } from '../../shared/effects';
import type { CategoryConfig, EffectUnit, Macro } from '../src/data/types';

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

const effects: EffectUnit[] = [
  {
    category: 'drums',
    level: {},
    filter: { mode: 'lowpass' },
    reverb: {},
  },
  {
    category: 'bass',
    delay: { filter: { mode: 'highpass' } },
  },
];

// ---- mapping math + inverse ----
{
  const mapping = {
    target: 'category:drums.filter.cutoff',
    segment: [0.2, 0.8] as [number, number],
    range: [200, 12000] as [number, number],
    curve: -5,
  };
  for (const pos of [0.2, 0.5, 0.8]) {
    const value = mappingValue(pos, mapping.segment, mapping.range, mapping.curve);
    const back = invertMapping(value, mapping.segment, mapping.range, mapping.curve);
    assert(close(back, pos, 1e-9), `inverse mapping round-trip at ${pos}`);
  }
  assert(
    mappingValue(0, mapping.segment, mapping.range, mapping.curve) === 200 &&
      mappingValue(1, mapping.segment, mapping.range, mapping.curve) === 12000,
    'off-segment mapping clamps to range endpoints'
  );
  const flat = { target: 'category:drums.filter.cutoff', segment: [0.2, 0.4] as [number, number], range: [500, 500] as [number, number], curve: 0 };
  assert(invertMapping(500, flat.segment, flat.range, flat.curve) === 0.2, 'zero-width range inverse returns segment start');
  assert(invertMapping(5, [0, 1], [100, 200], 0) === 0, 'inverse clamps below range');
  assert(invertMapping(500, [0, 1], [100, 200], 0) === 1, 'inverse clamps above range');
}

// ---- effective value, clamping, disabled skip, single target owner ----
{
  const macro = (disabled = false): Macro => ({
    slug: 'tone',
    default: 0.5,
    mappings: [
      {
        target: 'category:drums.filter.cutoff',
        segment: [0, 1],
        range: [0, 50000],
        curve: 0,
        ...(disabled ? { disabled: true } : {}),
      },
    ],
  });
  const owners = enabledMappingsByTarget([macro()]);
  const owner = owners.get('category:drums.filter.cutoff');
  assert(!!owner, 'enabled mapping indexed by target');
  assert(
    effectiveMappedValue(effects, owner!, { tone: 1 }).value === 20000,
    'effective value clamps to param spec max'
  );
  assert(
    effectiveMappedValue(effects, owner!, { tone: 0 }).value === 20,
    'effective value clamps to param spec min'
  );
  assert(
    effectiveMappedValue(effects, owner!, { tone: 0.5 }).value === 20000,
    'midrange effective value clamps to spec max for wide range'
  );
  const normal: Macro = {
    slug: 'tone',
    default: 0.2,
    mappings: [
      {
        target: 'category:drums.filter.cutoff',
        segment: [0, 1],
        range: [200, 12000],
        curve: 0,
      },
    ],
  };
  const normalOwner = enabledMappingsByTarget([normal]).get('category:drums.filter.cutoff')!;
  assert(effectiveMappedValue(effects, normalOwner, {}).value === 2560, 'effective value falls back to macro default');
  assert(
    effectiveMappedValue(effects, normalOwner, { tone: 0.5 }).value === 6100,
    'effective value uses live macro position over default'
  );
  assert(!enabledMappingsByTarget([macro(true)]).has('category:drums.filter.cutoff'), 'disabled mapping excluded from owners');
  const spec = targetSpec(effects, 'category:drums.filter.cutoff');
  assert(spec?.key === 'cutoff' && clampToSpec(spec, 99999) === 20000, 'target spec lookup + clamp');
  assert(close(paramNorm(spec, 20000), 1), 'paramNorm uses log taper for cutoff');
  const nested = targetSpec(effects, 'category:bass.delay.filter.cutoff');
  assert(nested?.key === 'cutoff', 'nested prefilter target spec lookup');
  assert(targetSpec(effects, 'category:missing.filter.cutoff') === null, 'missing unit has no target spec');
}

// ---- taken targets reserve even when disabled; default target chain ----
{
  const macros: Macro[] = [
    {
      slug: 'a',
      default: 0.5,
      mappings: [
        { target: 'category:drums.filter.cutoff', range: [200, 12000], curve: -5, disabled: true },
      ],
    },
  ];
  assert(takenTargets(macros).has('category:drums.filter.cutoff'), 'disabled mapping still reserves target');

  const touched = chooseDefaultTarget(effects, [], 'category:bass.delay.send');
  assert(touched?.value === 'category:bass.delay.send', 'default prefers last touched free target');

  const touchedTaken = chooseDefaultTarget(effects, macros, 'category:drums.filter.cutoff');
  assert(
    touchedTaken?.value === 'category:bass.delay.send',
    'taken last-touched falls back to top param of last enabled unit'
  );

  const lastUnit = chooseDefaultTarget(effects, [], null);
  assert(
    lastUnit?.value === 'category:bass.delay.send',
    'no last touch uses top param of last enabled unit'
  );

  const lastUnitOff: EffectUnit[] = [
    { category: 'drums', filter: { mode: 'lowpass' } },
    { category: 'bass', filter: { mode: 'off' } },
  ];
  assert(
    chooseDefaultTarget(lastUnitOff, [], null)?.value === 'category:drums.filter.cutoff',
    'unit with filter off is not an enabled unit'
  );

  const cutoffTaken: Macro[] = [
    {
      slug: 'a',
      default: 0.5,
      mappings: [{ target: 'category:drums.filter.cutoff', range: [200, 12000], curve: -5 }],
    },
  ];
  assert(
    chooseDefaultTarget([{ category: 'drums', filter: { mode: 'lowpass' } }], cutoffTaken, null)?.value ===
      'category:drums.filter.q',
    'fallback skips taken targets and picks first free'
  );
  assert(chooseDefaultTarget([{ category: 'drums' }], [], null) === null, 'no effect targets returns null');
  const allTargets = chooseDefaultTarget([{ category: 'drums', level: {} }], [], 'category:drums.level.fader');
  assert(allTargets?.value === 'category:drums.level.fader', 'top param of last unit level fader');
  const oneTaken: Macro[] = [
    {
      slug: 'a',
      default: 0.5,
      mappings: [{ target: 'category:drums.level.fader', range: [0, 1], curve: 0 }],
    },
  ];
  assert(
    chooseDefaultTarget([{ category: 'drums', level: {} }], oneTaken, null)?.value ===
      'category:drums.level.gain',
    'fallback picks first free target when top param is taken'
  );
  const allTaken: Macro[] = [
    {
      slug: 'a',
      default: 0.5,
      mappings: [
        { target: 'category:drums.level.fader', range: [0, 1], curve: 0 },
        { target: 'category:drums.level.gain', range: [-24, 24], curve: 0 },
      ],
    },
  ];
  assert(chooseDefaultTarget([{ category: 'drums', level: {} }], allTaken, null) === null, 'all targets taken returns null');
}

// ---- retarget preserves values where possible ----
{
  const sameKey = changeMappingTarget(
    { target: 'category:drums.filter.cutoff', segment: [0.1, 0.8], range: [100, 900], curve: 3, disabled: true },
    { value: 'category:bass.delay.filter.cutoff', label: '', paramKey: 'cutoff', tweakable: 2, range: [200, 12000], curve: -5, kind: 'delay' }
  );
  assert(
    sameKey.target === 'category:bass.delay.filter.cutoff' &&
      sameKey.range[0] === 100 &&
      sameKey.curve === 3 &&
      sameKey.segment?.[1] === 0.8 &&
      sameKey.disabled === true,
    'same param key retarget preserves range/curve/segment/disabled'
  );
  const newKey = changeMappingTarget(
    { target: 'category:drums.filter.cutoff', segment: [0.2, 0.7], range: [100, 900], curve: 3, disabled: true },
    { value: 'category:drums.filter.q', label: '', paramKey: 'q', tweakable: 2, range: [0.7, 8], curve: 0, kind: 'filter' }
  );
  assert(
    newKey.range[0] === 0.7 && newKey.range[1] === 8 && newKey.curve === 0 &&
      newKey.segment?.[0] === 0.2 && newKey.disabled === true,
    'different param key retarget applies preset range/curve and preserves segment/disabled'
  );
}

// ---- category rewrite ----
{
  const macros: Macro[] = [
    {
      slug: 'a',
      default: 0.5,
      mappings: [
        {
          target: 'category:drums.reverb.filter.cutoff',
          segment: [0.1, 0.9],
          range: [100, 2000],
          curve: 2,
          disabled: true,
        },
        { target: 'category:bass.filter.cutoff', range: [200, 1000], curve: 0 },
      ],
    },
  ];
  const next = rewriteMacroTargetCategory(macros, 'drums', 'perc');
  assert(next[0].mappings[0].target === 'category:perc.reverb.filter.cutoff', 'rewrites unit category prefix preserving nested path');
  assert(next[0].mappings[1].target === 'category:bass.filter.cutoff', 'leaves other categories untouched');
  assert(
    next[0].mappings[0].disabled === true &&
      next[0].mappings[0].segment?.[0] === 0.1 &&
      next[0].mappings[0].curve === 2,
    'category rewrite preserves mapping fields'
  );
  assert(rewriteMacroTargetCategory(macros, 'missing', 'x') === macros, 'no-op rewrite returns same reference');
}

// ---- sparse param writes (used when disabling freezes applied value) ----
{
  const units: EffectUnit[] = [
    { category: 'drums', reverb: { decay: 0.8, filter: { mode: 'highpass', cutoff: 350, q: 0.75 } } },
  ];
  const next = setEffectParamByTarget(units, 'category:drums.reverb.filter.cutoff', 500);
  assert(
    next[0].reverb?.filter?.cutoff === 500 &&
      next[0].reverb?.filter?.mode === 'highpass' &&
      next[0].reverb?.decay === 0.8,
    'nested param write preserves surrounding sparse fields'
  );
  assert(units[0].reverb?.filter?.cutoff === 350, 'param write does not mutate input');
  assert(setEffectParamByTarget(units, 'category:nope.reverb.decay', 0.1) === units, 'missing target no-op');
}

// ---- cutoff display formatting ----
{
  assert(formatCutoff(500) === '500' && cutoffUnit(500) === 'Hz', 'cutoff below 1 kHz shows whole Hz');
  assert(formatCutoff(999) === '999' && cutoffUnit(999) === 'Hz', 'cutoff just below 1 kHz stays Hz');
  assert(formatCutoff(1000) === '1.00' && cutoffUnit(1000) === 'kHz', 'cutoff at 1 kHz switches to kHz with 2dp');
  assert(formatCutoff(1050) === '1.05' && cutoffUnit(1050) === 'kHz', 'cutoff kHz keeps 2 decimals');
  assert(formatCutoff(12000) === '12.00', 'cutoff kHz always shows 2dp including trailing zeros');
}

// ---- category color blend ----
{
  const category = (name: string, color: string) => ({ name, color, colour: color });
  const config: CategoryConfig = {
    colours: {},
    categories: [
      category('red', '#ff0000'),
      category('blue', '#0000ff'),
      category('mid', '#00ff00'),
    ],
    tags: [],
    phrase: { min: 4, max: 32 },
  };
  assert(blendCategoryColors(config, [undefined, null]) === 'var(--surface)', 'no category → surface');
  assert(blendCategoryColors(config, ['red']) === '#ff0000', 'single category exact color');
  assert(blendCategoryColors(config, ['red', 'red']) === '#ff0000', 'duplicate category treated once');
  const mix = blendCategoryColors(config, ['red', 'blue']);
  assert(/^#[0-9a-f]{6}$/.test(mix) && mix !== '#ff0000' && mix !== '#0000ff', 'two categories blend to hex in hue space');
  const wrap = blendCategoryColors(config, ['red', 'blue', 'mid']);
  assert(/^#[0-9a-f]{6}$/.test(wrap), 'multi-category blend returns hex');
  assert(contrastColor('#0000b0') === 'var(--surface)', 'dark colour box gets theme light text');
  assert(contrastColor('#ffe000') === 'var(--ink)', 'light colour box gets theme dark text');
  assert(contrastColor('#f3edde') === 'var(--ink)', 'beige surface gets theme dark text');
}

// ---- canonicalization: disabled sparse key order, duplicate target dropped ----
{
  const d = canonicalize({
    version: 1,
    drycell: { slug: 's', title: 'S' },
    effects: [{ category: 'drums', filter: { mode: 'lowpass' } }],
    regions: [],
    macros: [
      {
        slug: 'a',
        default: 0.5,
        mappings: [
          {
            target: 'category:drums.filter.cutoff',
            segment: [0, 1],
            range: [200, 12000],
            curve: -5,
            disabled: true,
          },
          { target: 'category:drums.filter.q', range: [1, 2], curve: 0 },
        ],
      },
      {
        slug: 'b',
        default: 0.5,
        mappings: [{ target: 'category:drums.filter.cutoff', range: [200, 1000], curve: 0 }],
      },
    ],
  });
  assert(d.macros.length === 1 && d.macros[0].slug === 'a', 'macro with only duplicate target is dropped');
  assert(d.macros[0].mappings.length === 2, 'duplicate target mapping dropped across macros');
  assert(
    JSON.stringify(Object.keys(d.macros[0].mappings[0])) ===
      JSON.stringify(['target', 'segment', 'range', 'curve', 'disabled']),
    'mapping canonical key order includes disabled last'
  );
  assert(d.macros[0].mappings[0].disabled === true, 'disabled preserved');
  assert(!('disabled' in d.macros[0].mappings[1]), 'enabled mapping omits disabled key');
}

if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('macroMappings: all tests passed');
