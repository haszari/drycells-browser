import { ActionIcon, Button, Checkbox, Group } from '@mantine/core';
import { Plus, Trash2 } from 'lucide-react';
import type { CategoryConfig, CategoryName, EffectUnit, FxEffect, Region } from '../data/types';
import { categoryColor, categoryOptions } from '../data/categories';
import { FX_DEFAULTS } from '../audio/engine';
import SelectField from './SelectField';
import Knob, { EnumKnob } from './Knob';

// canonical order (D5): filter ⇒ delay ⇒ reverb
const FX_KINDS = ['filter', 'delay', 'reverb'] as const;
type FxKind = (typeof FX_KINDS)[number];

const FILTER_MODES = [
  { value: 'lowpass', label: 'lowpass' },
  { value: 'bandpass', label: 'bandpass' },
  { value: 'highpass', label: 'highpass' },
];

const DELAY_TIMES = [
  { value: 0.25, label: '1/16' },
  { value: 0.5, label: '1/8' },
  { value: 0.75, label: '3/16' },
  { value: 1, label: '1/4' },
  { value: 1.5, label: '3/8' },
  { value: 2, label: '1/2' },
  { value: 3, label: '3/4' },
  { value: 4, label: '1' },
  { value: 8, label: '2/1' },
  { value: 16, label: '4/1' },
];

function defaultParams(kind: FxKind): FxEffect {
  return { ...FX_DEFAULTS[kind] };
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' ? v : fallback;
}

interface ParamKnobProps {
  label: string;
  unit?: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  scale?: number;
  log?: boolean;
  decimals?: number;
  onChange: (v: number) => void;
}

function ParamKnob({
  label,
  unit,
  value,
  defaultValue,
  min,
  max,
  step,
  scale = 1,
  log = false,
  decimals = 2,
  onChange,
}: ParamKnobProps) {
  return (
    <Knob
      label={label}
      unit={unit}
      value={value * scale}
      min={min * scale}
      max={max * scale}
      step={step * scale}
      defaultValue={defaultValue * scale}
      log={log}
      decimals={decimals}
      onChange={(v) => onChange(v / scale)}
    />
  );
}

interface Props {
  categoryConfig: CategoryConfig;
  regions: Region[];
  effects: EffectUnit[];
  onChange: (effects: EffectUnit[]) => void;
}

export default function FxEditor({ categoryConfig, regions, effects, onChange }: Props) {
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

  function patchUnit(idx: number, p: Partial<EffectUnit>) {
    onChange(effects.map((e, j) => (j === idx ? { ...e, ...p } : e)));
  }

  function toggle(idx: number, kind: FxKind) {
    const u = effects[idx];
    if (!u) return;
    const next = { ...u };
    if (next[kind]) delete next[kind];
    else next[kind] = defaultParams(kind);
    // replace the whole unit — patchUnit's shallow merge can't delete a kind
    onChange(effects.map((e, j) => (j === idx ? next : e)));
  }

  function patchFx(idx: number, kind: FxKind, p: FxEffect) {
    const u = effects[idx];
    if (!u) return;
    const merged = { ...(u[kind] ?? defaultParams(kind)), ...p };
    patchUnit(idx, { [kind]: merged } as Partial<EffectUnit>);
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
    patchUnit(idx, { category: name as CategoryName });
  }

  function effectFields(idx: number, kind: FxKind, p: FxEffect) {
    if (kind === 'filter') {
      const d = FX_DEFAULTS.filter;
      return (
        <>
          <EnumKnob value={(p.mode as string) ?? d.mode} defaultValue={d.mode} options={FILTER_MODES} onChange={(v) => patchFx(idx, kind, { mode: v })} />
          <ParamKnob label="cutoff" unit="Hz" value={num(p.cutoff, d.cutoff)} defaultValue={d.cutoff} min={20} max={20000} step={1} log decimals={0} onChange={(v) => patchFx(idx, kind, { cutoff: v })} />
          <ParamKnob label="q" value={num(p.q, d.q)} defaultValue={d.q} min={0.1} max={20} step={0.1} decimals={1} onChange={(v) => patchFx(idx, kind, { q: v })} />
        </>
      );
    }
    if (kind === 'reverb') {
      const d = FX_DEFAULTS.reverb;
      return (
        <>
          <ParamKnob label="mix" unit="%" value={num(p.mix, d.mix)} defaultValue={d.mix} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { mix: v })} />
          <ParamKnob label="decay" unit="s" value={num(p.decay, d.decay)} defaultValue={d.decay} min={0.1} max={10} step={0.1} decimals={1} onChange={(v) => patchFx(idx, kind, { decay: v })} />
          <ParamKnob label="size" unit="%" value={num(p.size, d.size)} defaultValue={d.size} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { size: v })} />
        </>
      );
    }
    const d = FX_DEFAULTS.delay;
    return (
      <>
        <ParamKnob label="mix" unit="%" value={num(p.mix, d.mix)} defaultValue={d.mix} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { mix: v })} />
        <EnumKnob value={num(p.timeBeats, d.timeBeats)} defaultValue={d.timeBeats} options={DELAY_TIMES} onChange={(v) => patchFx(idx, kind, { timeBeats: v })} />
        <ParamKnob label="feedback" unit="%" value={num(p.feedback, d.feedback)} defaultValue={d.feedback} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { feedback: v })} />
      </>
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
          <div className="FxEditor-effects">
            {FX_KINDS.map((kind) => {
              const enabled = !!u[kind];
              return (
                <div className={`FxEditor-effect${enabled ? ' FxEditor-effect--on' : ''}`} key={kind}>
                  <div className="FxEditor-effect-head">
                    <Checkbox size="xs" label={kind} checked={enabled} onChange={() => toggle(i, kind)} />
                  </div>
                  <div className="FxEditor-knobs-wrap">
                    <div className="FxEditor-knobs" inert={!enabled}>
                      {effectFields(i, kind, u[kind] ?? defaultParams(kind))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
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
