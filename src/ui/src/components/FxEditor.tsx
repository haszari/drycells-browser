import { ActionIcon, Button, Checkbox, Group, Select } from '@mantine/core';
import { Plus, Trash2 } from 'lucide-react';
import type { CategoryConfig, CategoryName, EffectUnit, FxEffect, Region } from '../data/types';
import { categoryColor, categoryOptions } from '../data/categories';
import Knob from './Knob';

// canonical order (D5): filter ⇒ delay ⇒ reverb
const FX_KINDS = ['filter', 'delay', 'reverb'] as const;
type FxKind = (typeof FX_KINDS)[number];

const FILTER_MODES = ['lowpass', 'highpass', 'bandpass', 'notch', 'peaking'];

const DELAY_TIMES = [
  { value: '0.25', label: '1/16' },
  { value: '0.5', label: '1/8' },
  { value: '0.75', label: '1/8.' },
  { value: '1', label: '1/4' },
  { value: '1.5', label: '1/4.' },
  { value: '2', label: '1/2' },
  { value: '3', label: '1/2.' },
  { value: '4', label: '1/1' },
];

function defaultParams(kind: FxKind): FxEffect {
  if (kind === 'filter') return { mode: 'lowpass', cutoff: 2000, q: 1 };
  if (kind === 'reverb') return { mix: 0.3, decay: 2.5, size: 0.7 };
  return { mix: 0.15, timeBeats: 0.5, feedback: 0.4 };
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
  function addUnit() {
    const defaultCategory = categoryConfig.categories[0]?.name ?? 'drums';
    onChange([...effects, { category: defaultCategory as CategoryName }]);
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

  const categories = categoryOptions(categoryConfig, [
    ...regions.map((r) => r.category),
    ...effects.map((e) => e.category),
  ]);
  const targetData = categories.map((i) => ({ value: `category:${i}`, label: i }));

  function targetValue(u: EffectUnit): string | null {
    return u.category ? `category:${u.category}` : null;
  }

  function changeTarget(idx: number, v: string | null) {
    if (!v) return;
    const name = v.slice(v.indexOf(':') + 1);
    patchUnit(idx, { category: name as CategoryName });
  }

  function effectFields(idx: number, kind: FxKind, p: FxEffect) {
    if (kind === 'filter') {
      return (
        <>
          <Select
            size="xs"
            data={FILTER_MODES}
            value={(p.mode as string) ?? 'lowpass'}
            onChange={(v) => patchFx(idx, kind, { mode: v ?? 'lowpass' })}
            w={110}
            aria-label="mode"
          />
          <ParamKnob label="cutoff" unit="Hz" value={num(p.cutoff, 2000)} defaultValue={2000} min={20} max={20000} step={1} log decimals={0} onChange={(v) => patchFx(idx, kind, { cutoff: v })} />
          <ParamKnob label="q" value={num(p.q, 1)} defaultValue={1} min={0.1} max={20} step={0.1} decimals={1} onChange={(v) => patchFx(idx, kind, { q: v })} />
        </>
      );
    }
    if (kind === 'reverb') {
      return (
        <>
          <ParamKnob label="mix" unit="%" value={num(p.mix, 0.3)} defaultValue={0.3} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { mix: v })} />
          <ParamKnob label="decay" unit="s" value={num(p.decay, 2.5)} defaultValue={2.5} min={0.1} max={10} step={0.1} decimals={1} onChange={(v) => patchFx(idx, kind, { decay: v })} />
          <ParamKnob label="size" unit="%" value={num(p.size, 0.7)} defaultValue={0.7} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { size: v })} />
        </>
      );
    }
    return (
      <>
        <ParamKnob label="mix" unit="%" value={num(p.mix, 0.15)} defaultValue={0.15} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { mix: v })} />
        <span className="FxEditor-select-label">time</span>
        <Select
          size="xs"
          data={DELAY_TIMES}
          value={String(num(p.timeBeats, 0.5))}
          onChange={(v) => patchFx(idx, kind, { timeBeats: parseFloat(v ?? '0.5') })}
          w={80}
          aria-label="time"
        />
        <ParamKnob label="feedback" unit="%" value={num(p.feedback, 0.4)} defaultValue={0.4} min={0} max={0.95} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(idx, kind, { feedback: v })} />
      </>
    );
  }

  return (
    <div className="FxEditor">
      <Group gap="xs" mb="sm">
        <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={addUnit}>
          Add effect
        </Button>
      </Group>

      {effects.map((u, i) => (
        <div className="FxEditor-unit" key={i} style={{ background: colorFor(u) }}>
          <div className="FxEditor-head">
            <Select size="xs" searchable data={targetData} value={targetValue(u)} onChange={(v) => changeTarget(i, v)} w={180} />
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
                    <Checkbox size="xs" checked={enabled} onChange={() => toggle(i, kind)} aria-label={`enable ${kind}`} />
                    <span className="FxEditor-kind">{kind}</span>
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
    </div>
  );
}
