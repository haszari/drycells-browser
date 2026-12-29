import { Fragment } from 'react';
import { useStore } from 'zustand';
import { ActionIcon, Button, Group } from '@mantine/core';
import { Plus, Trash2 } from 'lucide-react';
import type { CategoryConfig, CategoryName, EffectUnit, Macro, Region } from '../data/types';
import { categoryColor, categoryOptions } from '../data/categories';
import {
  effectiveMappedValue,
  enabledMappingsByTarget,
  invertMapping,
  paramNorm,
  rewriteMacroTargetCategory,
  targetPathFor,
} from '../data/macroMappings';
import { engineStore } from '../audio/deckController';
import {
  EFFECT_ORDER,
  EFFECT_ROW_KEYS,
  FILTER_MODE_OPTIONS,
  PREFILTER_PARAM_SPECS,
  formatCutoff,
  cutoffUnit,
  isPrefilterKey,
  resolvedEffectParams,
  resolvedParamDefault,
  topLevelParamSpec,
  type FilterMode,
  type FxKind,
  type ParamSpec,
} from '../../../shared/effects';
import SelectField from './SelectField';
import Knob, { EnumKnob } from './Knob';
import MappedParamKnob from './MappedParamKnob';
import PillToggle from './PillToggle';
import PillRadio, { type PillRadioOption } from './PillRadio';

const KNOB_SIZE = 48;
const SMALL_KNOB_SIZE = Math.round(KNOB_SIZE * 0.9);
const EMPTY_MACRO_KNOBS: Record<string, number> = {};

function knobSize(tweakable: ParamSpec['tweakable']): number {
  return tweakable === 1 ? KNOB_SIZE : SMALL_KNOB_SIZE;
}

function rawBlock(u: EffectUnit, kind: FxKind): Record<string, unknown> | undefined {
  const block = (u as Record<string, unknown>)[kind];
  return block && typeof block === 'object' && !Array.isArray(block) ? (block as Record<string, unknown>) : undefined;
}

function filterModeOptions(): PillRadioOption<FilterMode>[] {
  return FILTER_MODE_OPTIONS.map((o) => ({ value: o.value as FilterMode, label: o.label }));
}

interface ParamKnobProps {
  label: string;
  disabled?: boolean;
  unit?: string;
  format?: (v: number) => string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  size: number;
  scale?: number;
  log?: boolean;
  decimals?: number;
  onChange: (v: number) => void;
}

function ParamKnob({
  label,
  disabled = false,
  unit,
  format,
  value,
  defaultValue,
  min,
  max,
  step,
  size,
  scale = 1,
  log = false,
  decimals = 2,
  onChange,
}: ParamKnobProps) {
  return (
    <Knob
      label={label}
      unit={unit}
      format={format}
      value={value * scale}
      min={min * scale}
      max={max * scale}
      step={step * scale}
      defaultValue={defaultValue * scale}
      log={log}
      decimals={decimals}
      size={size}
      disabled={disabled}
      onChange={(v) => onChange(v / scale)}
    />
  );
}

interface Props {
  deckId: string;
  categoryConfig: CategoryConfig;
  regions: Region[];
  effects: EffectUnit[];
  macros: Macro[];
  onChange: (effects: EffectUnit[], macros?: Macro[]) => void;
  onTouchTarget?: (target: string) => void;
  onMoveMacroKnob: (slug: string, value: number) => void;
  onCommitMacroKnob: (slug: string, value: number) => void;
}

export default function FxEditor({
  deckId,
  categoryConfig,
  regions,
  effects,
  macros,
  onChange,
  onTouchTarget,
  onMoveMacroKnob,
  onCommitMacroKnob,
}: Props) {
  const macroKnobs = useStore(engineStore, (s) => s.macroKnobs[deckId] ?? EMPTY_MACRO_KNOBS);
  const owners = enabledMappingsByTarget(macros);
  // one unit per category: adding picks the next free category a region uses
  // (else any free category)
  const usedCategories = new Set<string>(effects.flatMap((e) => (e.category ? [e.category] : [])));
  const categories = categoryOptions(categoryConfig, [
    ...regions.map((r) => r.category),
    ...effects.map((e) => e.category),
  ]);
  const regionCategories = categories.filter((c) => regions.some((r) => r.category === c));
  const free = (c: string) => !usedCategories.has(c);
  const addCategory = regionCategories.find(free) ?? categories.find(free);

  function addUnit() {
    if (!addCategory) return;
    onChange([...effects, { category: addCategory as CategoryName }]);
  }

  function removeUnit(idx: number) {
    onChange(effects.filter((_, j) => j !== idx));
  }

  function replaceUnit(idx: number, next: EffectUnit) {
    onChange(effects.map((e, j) => (j === idx ? next : e)));
  }

  function toggleKind(idx: number, kind: FxKind, on: boolean) {
    const unit = effects[idx];
    if (!unit) return;
    if (on) {
      replaceUnit(idx, { ...unit, [kind]: {} } as EffectUnit);
    } else {
      const next = { ...unit };
      delete next[kind as keyof EffectUnit];
      replaceUnit(idx, next);
    }
  }

  // Sparse writes: only the edited param is persisted; defaults resolve on read.
  function patchParam(idx: number, kind: FxKind, paramPath: string, value: number | string) {
    const unit = effects[idx];
    if (!unit) return;
    const raw = rawBlock(unit, kind) ?? {};

    if (kind === 'filter' && paramPath === 'mode') {
      if (value === 'off') {
        const next = { ...unit };
        delete next.filter;
        replaceUnit(idx, next);
        return;
      }
      replaceUnit(idx, { ...unit, filter: { ...raw, mode: value as FilterMode } });
      return;
    }

    if ((kind === 'delay' || kind === 'reverb') && paramPath.startsWith('filter.')) {
      const sub = paramPath.slice('filter.'.length);
      const rawFilter =
        raw.filter && typeof raw.filter === 'object' && !Array.isArray(raw.filter)
          ? { ...(raw.filter as Record<string, unknown>) }
          : {};
      replaceUnit(idx, { ...unit, [kind]: { ...raw, filter: { ...rawFilter, [sub]: value } } } as EffectUnit);
      return;
    }

    replaceUnit(idx, { ...unit, [kind]: { ...raw, [paramPath]: value } } as EffectUnit);
  }

  function colorFor(u: EffectUnit): string {
    return categoryColor(categoryConfig, u.category) ?? 'var(--muted)';
  }

  function targetValue(u: EffectUnit): string | null {
    return u.category ? `category:${u.category}` : null;
  }

  // a unit's picker offers its own category plus categories no other unit uses
  function targetDataFor(idx: number): { value: string; label: string }[] {
    const own = effects[idx]?.category;
    return categories
      .filter((c) => c === own || !effects.some((e, j) => j !== idx && e.category === c))
      .map((c) => ({ value: `category:${c}`, label: c }));
  }

  function changeTarget(idx: number, v: string | null) {
    if (!v) return;
    const name = v.slice(v.indexOf(':') + 1);
    const unit = effects[idx];
    if (!unit) return;
    const next = effects.map((e, j) => (j === idx ? { ...e, category: name as CategoryName } : e));
    const oldCategory = unit.category;
    const nextMacros =
      oldCategory && oldCategory !== name ? rewriteMacroTargetCategory(macros, oldCategory, name) : undefined;
    onChange(next, nextMacros);
  }

  function renderControl(
    idx: number,
    kind: FxKind,
    paramPath: string,
    spec: ParamSpec,
    effective: Map<string, number | string>
  ) {
    const unit = effects[idx];
    const target = unit ? targetPathFor(unit.category, kind, paramPath) : null;
    const owner = target ? owners.get(target) : undefined;
    const defaultValue = resolvedParamDefault(kind, paramPath) ?? spec.default;

    if (owner && target) {
      const { value } = effectiveMappedValue(effects, owner, macroKnobs);
      const min = spec.min ?? 0;
      const max = spec.max ?? 1;
      const range = owner.mapping.range;
      const arc: [number, number] = [paramNorm(spec, range[0]), paramNorm(spec, range[1])];
      const enumSpec = spec.control === 'enum-knob';
      const isCutoff = spec.key === 'cutoff';
      const format =
        enumSpec && spec.options
          ? (v: number) => {
              let best = spec.options![0];
              let bestDist = Infinity;
              for (const o of spec.options!) {
                const d = Math.abs(Number(o.value) - v);
                if (d < bestDist) {
                  best = o;
                  bestDist = d;
                }
              }
              return best?.label ?? '';
            }
          : isCutoff
            ? formatCutoff
            : undefined;
      return (
        <MappedParamKnob
          key={paramPath}
          label={spec.label}
          unit={isCutoff ? cutoffUnit(value) : spec.unit}
          value={value}
          defaultValue={defaultValue as number}
          min={min}
          max={max}
          step={spec.step ?? 0.01}
          size={knobSize(spec.tweakable)}
          scale={spec.scale ?? 1}
          log={spec.log ?? false}
          decimals={spec.decimals ?? 2}
          format={format}
          arc={arc}
          onChange={(v) => {
            onTouchTarget?.(target);
            onMoveMacroKnob(owner.slug, invertMapping(v, owner.mapping.segment, owner.mapping.range, owner.mapping.curve));
          }}
          onChangeEnd={(v) => {
            onTouchTarget?.(target);
            onCommitMacroKnob(owner.slug, invertMapping(v, owner.mapping.segment, owner.mapping.range, owner.mapping.curve));
          }}
        />
      );
    }

    const value = effective.get(paramPath) ?? spec.default;
    const touch = () => {
      if (target) onTouchTarget?.(target);
    };
    if (spec.control === 'enum-knob') {
      return (
        <EnumKnob
          key={paramPath}
          size={knobSize(spec.tweakable)}
          value={value as number}
          defaultValue={defaultValue as number}
          options={spec.options ?? []}
          onChange={(v) => {
            touch();
            patchParam(idx, kind, paramPath, v);
          }}
        />
      );
    }
    if (spec.control === 'knob') {
      return (
        <ParamKnob
          key={paramPath}
          label={spec.label}
          unit={spec.key === 'cutoff' ? cutoffUnit(value as number) : spec.unit}
          format={spec.key === 'cutoff' ? formatCutoff : undefined}
          value={value as number}
          defaultValue={defaultValue as number}
          min={spec.min ?? 0}
          max={spec.max ?? 1}
          step={spec.step ?? 0.01}
          size={knobSize(spec.tweakable)}
          scale={spec.scale ?? 1}
          log={spec.log ?? false}
          decimals={spec.decimals ?? 2}
          onChange={(v) => {
            touch();
            patchParam(idx, kind, paramPath, v);
          }}
        />
      );
    }
    return null;
  }

  function prefilterMode(kind: FxKind, effective: Map<string, number | string>): FilterMode {
    return (effective.get('filter.mode') ?? 'off') as FilterMode;
  }

  function renderEffectRow(idx: number, kind: FxKind) {
    const unit = effects[idx];
    if (!unit) return null;
    const block = rawBlock(unit, kind);

    if (kind === 'filter') {
      const effective = new Map(resolvedEffectParams('filter', block));
      const mode = block ? ((effective.get('mode') ?? 'lowpass') as FilterMode) : 'off';
      const paramKeys = EFFECT_ROW_KEYS.filter.filter((k) => k !== 'mode');
      return (
        <div className={`FxEditor-effect${mode !== 'off' ? ' FxEditor-effect--on' : ''}`} key={kind}>
          <div className="FxEditor-effect-grid FxEditor-effect-grid--single">
            <div className="FxEditor-cell FxEditor-cell--top">
              <PillRadio
                options={filterModeOptions()}
                value={mode}
                label="filter"
                labelSide="left"
                onChange={(v) => patchParam(idx, 'filter', 'mode', v)}
              />
            </div>
            <div className="FxEditor-cell FxEditor-cell--bottom">
              <div className="FxEditor-cell-inner FxEditor-filter-knobs">
                {paramKeys.map((key) => {
                  const spec = topLevelParamSpec('filter', key);
                  return spec ? renderControl(idx, 'filter', key, spec, effective) : null;
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    const enabled = block !== undefined;
    const effective = new Map(resolvedEffectParams(kind, block ?? {}));
    const hasPrefilter = kind === 'delay' || kind === 'reverb';
    const pfMode = hasPrefilter ? prefilterMode(kind, effective) : 'off';

    return (
      <div className={`FxEditor-effect${enabled ? ' FxEditor-effect--on' : ''}`} key={kind}>
        <div className="FxEditor-effect-grid FxEditor-effect-grid--cols">
          {EFFECT_ROW_KEYS[kind].map((key, col) => {
            const pre = isPrefilterKey(kind, key);
            const top =
              col === 0 ? (
                <div className="FxEditor-head-inline">
                  <PillToggle label={kind} on={enabled} onChange={(on) => toggleKind(idx, kind, on)} />
                  {hasPrefilter && enabled && pfMode === 'off' && (
                    <div className="FxEditor-prefilter-head">
                      <PillRadio
                        options={filterModeOptions()}
                        value={pfMode}
                        label="filter"
                        labelSide="left"
                        size="sm"
                        onChange={(v) => patchParam(idx, kind, 'filter.mode', v)}
                      />
                    </div>
                  )}
                </div>
              ) : pre ? (
                enabled && pfMode !== 'off' ? (
                  <div className="FxEditor-prefilter-head">
                    <PillRadio
                      options={filterModeOptions()}
                      value={pfMode}
                      label="filter"
                      labelSide="left"
                      size="sm"
                      onChange={(v) => patchParam(idx, kind, 'filter.mode', v)}
                    />
                  </div>
                ) : null
              ) : null;

            const bottom = pre ? (
              <div
                className={`FxEditor-cell FxEditor-cell--bottom FxEditor-cell--prefilter-params${
                  pfMode === 'off' ? ' FxEditor-cell--hidden' : ''
                }`}
              >
                <div className="FxEditor-cell-inner FxEditor-knobs">
                  {PREFILTER_PARAM_SPECS.filter((s) => s.key !== 'mode').map((spec) =>
                    renderControl(idx, kind, `filter.${spec.key}`, spec, effective)
                  )}
                </div>
              </div>
            ) : (
              (() => {
                const spec = topLevelParamSpec(kind, key);
                return (
                  <div className="FxEditor-cell FxEditor-cell--bottom">
                    <div className="FxEditor-cell-inner">
                      {spec ? renderControl(idx, kind, key, spec, effective) : null}
                    </div>
                  </div>
                );
              })()
            );

            const preTopHidden = pre && (!enabled || pfMode === 'off');
            return (
              <Fragment key={key}>
                <div
                  className={`FxEditor-cell FxEditor-cell--top${top ? '' : ' FxEditor-cell--empty'}${
                    pre ? ' FxEditor-cell--prefilter' : ''
                  }${preTopHidden ? ' FxEditor-cell--hidden' : ''}`}
                >
                  {top}
                </div>
                {bottom}
              </Fragment>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="FxEditor">
      {effects.map((u, i) => (
        <div className="FxEditor-unit" key={i} style={{ background: colorFor(u) }}>
          <div className="FxEditor-head">
            <SelectField size="xs" searchable data={targetDataFor(i)} value={targetValue(u)} onChange={(v) => changeTarget(i, v)} w={180} mode="field" align="left" />
            <ActionIcon size="sm" variant="transparent" color="var(--error)" onClick={() => removeUnit(i)} aria-label="remove effect">
              <Trash2 size={14} />
            </ActionIcon>
          </div>
          <div className="FxEditor-effects">{EFFECT_ORDER.map((kind) => renderEffectRow(i, kind))}</div>
        </div>
      ))}

      <Group gap="xs" mt="sm">
        <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={addUnit} disabled={!addCategory}>
          Add effect
        </Button>
      </Group>
    </div>
  );
}
