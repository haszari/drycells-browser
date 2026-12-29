// Macro mapping helpers shared by the edit UI and engine-facing views:
// target parsing/rewrite, effective/inverse mapping math, default target
// selection and sparse effect-param patching.

import {
  EFFECT_ORDER,
  TOP_LEVEL_PARAM_SPECS,
  fxTargets,
  resolveFilterParams,
  topLevelParamSpec,
  prefilterParamSpec,
  targetParamKey,
  type EffectUnit,
  type FxTarget,
  type ParamSpec,
} from '../../../shared/effects';
import { mapKnob } from '../audio/engine';
import type { Macro, MacroMapping } from './types';

export function targetPathFor(category: string | undefined, kind: string, paramPath: string): string | null {
  if (!category) return null;
  return `category:${category}.${kind}.${paramPath}`;
}

export function parseTarget(
  target: string
): { category: string; kind: string; paramPath: string } | null {
  if (!target.startsWith('category:')) return null;
  const rest = target.slice('category:'.length);
  const i = rest.indexOf('.');
  if (i < 0) return null;
  const category = rest.slice(0, i);
  const afterCat = rest.slice(i + 1);
  const j = afterCat.indexOf('.');
  if (j < 0) return null;
  return { category, kind: afterCat.slice(0, j), paramPath: afterCat.slice(j + 1) };
}

export function targetCategory(target: string): string | null {
  return parseTarget(target)?.category ?? null;
}

export function rewriteTargetCategory(target: string, oldCategory: string, newCategory: string): string {
  const prefix = `category:${oldCategory}.`;
  return target.startsWith(prefix) ? `category:${newCategory}.${target.slice(prefix.length)}` : target;
}

export function rewriteMacroTargetCategory(macros: Macro[], oldCategory: string, newCategory: string): Macro[] {
  let changed = false;
  const next = macros.map((macro) => ({
    ...macro,
    mappings: macro.mappings.map((mapping) => {
      const target = rewriteTargetCategory(mapping.target, oldCategory, newCategory);
      if (target === mapping.target) return mapping;
      changed = true;
      return { ...mapping, target };
    }),
  }));
  return changed ? next : macros;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Retarget rule: same param key (e.g. cutoff→other unit cutoff) preserves
// range/curve/segment; a different key applies the new target preset range/curve
// and keeps segment/disabled.
export function changeMappingTarget(mapping: MacroMapping, target: FxTarget): MacroMapping {
  if (targetParamKey(mapping.target) === target.paramKey) return { ...mapping, target: target.value };
  return { ...mapping, target: target.value, range: target.range, curve: target.curve };
}

export function mappingValue(
  macroPos: number,
  segment: [number, number] | undefined,
  range: [number, number],
  curve: number
): number {
  return mapKnob(macroPos, segment, range, curve);
}

// Inverse of mapKnob: desired param value → macro knob position 0–1.
export function invertMapping(
  paramValue: number,
  segment: [number, number] | undefined,
  range: [number, number],
  curve: number
): number {
  const [r0, r1] = range;
  const [s0, s1] = segment ?? [0, 1];
  if (r1 === r0) return clamp(s0, 0, 1);
  let t = clamp((paramValue - r0) / (r1 - r0), 0, 1);
  if (curve !== 0) {
    const exponent = Math.pow(10, -curve / 10);
    t = Math.pow(t, 1 / exponent);
  }
  return clamp(s0 + t * (s1 - s0), 0, 1);
}

export function targetSpec(effects: EffectUnit[], target: string): ParamSpec | null {
  const parsed = parseTarget(target);
  if (!parsed) return null;
  const unit = effects.find((e) => e.category === parsed.category);
  if (!unit) return null;
  const kind = parsed.kind;
  if (parsed.paramPath.startsWith('filter.')) {
    if (kind !== 'delay' && kind !== 'reverb') return null;
    return prefilterParamSpec(parsed.paramPath.slice('filter.'.length)) ?? null;
  }
  return topLevelParamSpec(kind as 'level' | 'filter' | 'delay' | 'reverb', parsed.paramPath) ?? null;
}

export function clampToSpec(spec: ParamSpec | null, value: number): number {
  if (!spec || typeof spec.min !== 'number' || typeof spec.max !== 'number') return value;
  return clamp(value, spec.min, spec.max);
}

// Param value → normalized knob position 0–1 (same taper as Knob).
export function paramNorm(spec: ParamSpec | null, value: number): number {
  if (!spec || typeof spec.min !== 'number' || typeof spec.max !== 'number') return clamp(value, 0, 1);
  const min = spec.min;
  const max = spec.max;
  if (spec.log && min > 0) return clamp(Math.log(Math.max(min, value) / min) / Math.log(max / min), 0, 1);
  return clamp((value - min) / (max - min), 0, 1);
}

export interface MappingOwner {
  slug: string;
  macro: Macro;
  mappingIndex: number;
  mapping: MacroMapping;
}

// Enabled mappings by target path; later mappings win (matches engine apply order).
export function enabledMappingsByTarget(macros: Macro[]): Map<string, MappingOwner> {
  const map = new Map<string, MappingOwner>();
  for (const macro of macros) {
    macro.mappings.forEach((mapping, mappingIndex) => {
      if (mapping.disabled) return;
      map.set(mapping.target, { slug: macro.slug, macro, mappingIndex, mapping });
    });
  }
  return map;
}

export function effectiveMappedValue(
  effects: EffectUnit[],
  owner: MappingOwner,
  macroPositions: Record<string, number>
): { value: number; spec: ParamSpec | null } {
  const spec = targetSpec(effects, owner.mapping.target);
  const macroPos = macroPositions[owner.slug] ?? owner.macro.default ?? 0.5;
  const raw = mappingValue(macroPos, owner.mapping.segment, owner.mapping.range, owner.mapping.curve);
  return { value: clampToSpec(spec, raw), spec };
}

// All targets already owned by any mapping (disabled mappings still reserve their target).
export function takenTargets(macros: Macro[]): Map<string, { slug: string; index: number }> {
  const map = new Map<string, { slug: string; index: number }>();
  for (const macro of macros) {
    macro.mappings.forEach((mapping, index) => {
      if (!map.has(mapping.target)) map.set(mapping.target, { slug: macro.slug, index });
    });
  }
  return map;
}

function unitEnabledKinds(unit: EffectUnit): string[] {
  const out: string[] = [];
  if (unit.level) out.push('level');
  if (unit.filter && resolveFilterParams(unit.filter).mode !== 'off') out.push('filter');
  if (unit.delay) out.push('delay');
  if (unit.reverb) out.push('reverb');
  return out;
}

// Default target for Add macro/Add mapping:
// 1. last touched target if selectable and free;
// 2. top target param in the last enabled effect unit;
// 3. filter cutoff if free;
// 4. first free target; null when all targets are taken/absent.
export function chooseDefaultTarget(
  effects: EffectUnit[],
  macros: Macro[],
  lastTouchedTarget?: string | null
): FxTarget | null {
  const targets = fxTargets(effects);
  if (targets.length === 0) return null;
  const used = new Set(macros.flatMap((m) => m.mappings.map((mm) => mm.target)));
  const free = (value: string | null | undefined): FxTarget | null => {
    if (!value || used.has(value)) return null;
    return targets.find((t) => t.value === value) ?? null;
  };

  const touched = free(lastTouchedTarget);
  if (touched) return touched;

  for (let i = effects.length - 1; i >= 0; i--) {
    const unit = effects[i];
    if (!unit.category) continue;
    const kinds = unitEnabledKinds(unit);
    if (kinds.length === 0) continue;
    for (const kind of EFFECT_ORDER) {
      if (!kinds.includes(kind)) continue;
      const spec = TOP_LEVEL_PARAM_SPECS[kind].find((p) => p.macroTargetable);
      if (spec) {
        const picked = free(`category:${unit.category}.${kind}.${spec.key}`);
        if (picked) return picked;
      }
    }
  }

  const cutoff = targets.find((t) => t.paramKey === 'cutoff' && !used.has(t.value));
  if (cutoff) return cutoff;
  return targets.find((t) => !used.has(t.value)) ?? null;
}

// Sparse write of a single effect param value by mapping target path.
export function setEffectParamByTarget(
  effects: EffectUnit[],
  target: string,
  value: number | string
): EffectUnit[] {
  const parsed = parseTarget(target);
  if (!parsed) return effects;
  const foundIndex = effects.findIndex((e) => e.category === parsed.category);
  if (foundIndex < 0) return effects;
  const unit = effects[foundIndex];
  const kind = parsed.kind as 'level' | 'filter' | 'delay' | 'reverb';
  const raw = (unit as Record<string, unknown>)[kind];
  const block =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
  if ((kind === 'delay' || kind === 'reverb') && parsed.paramPath.startsWith('filter.')) {
    const sub = parsed.paramPath.slice('filter.'.length);
    const filter =
      block.filter && typeof block.filter === 'object' && !Array.isArray(block.filter)
        ? { ...(block.filter as Record<string, unknown>) }
        : {};
    block.filter = { ...filter, [sub]: value };
  } else {
    block[parsed.paramPath] = value;
  }
  return effects.map((e, i) => (i === foundIndex ? ({ ...e, [kind]: block } as EffectUnit) : e));
}

export { fxTargets };
