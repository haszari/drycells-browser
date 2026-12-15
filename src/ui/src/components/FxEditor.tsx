import { ActionIcon, Button, Group, Select, TextInput } from '@mantine/core';
import { Plus, Power, Trash2 } from 'lucide-react';
import type { EffectUnit, FxChain, FxEffect, InstrumentName, Region } from '../data/types';
import { INSTRUMENT_COLORS } from './Deck';
import Knob from './Knob';

const INSTRUMENTS: InstrumentName[] = ['drums', 'bass', 'lead', 'chords', 'sfx', 'hit', 'sample'];

// canonical chain order (D5): filter ⇒ delay ⇒ reverb. YAML block order is authoritative.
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

function orderFx(fx: FxChain): FxChain {
  const out: FxChain = {};
  for (const k of FX_KINDS) {
    if (fx[k]) out[k] = fx[k];
  }
  return out;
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
  regions: Region[];
  effects: EffectUnit[];
  onChange: (effects: EffectUnit[]) => void;
}

export default function FxEditor({ regions, effects, onChange }: Props) {
  function addUnit() {
    const id = `fx-${effects.length + 1}`;
    onChange([...effects, { id, instrument: 'drums', fx: {} }]);
  }

  function removeUnit(id: string) {
    onChange(effects.filter((e) => e.id !== id));
  }

  function patchUnit(id: string, p: Partial<EffectUnit>) {
    onChange(effects.map((e) => (e.id === id ? { ...e, ...p } : e)));
  }

  function toggle(id: string, kind: FxKind) {
    const unit = effects.find((e) => e.id === id);
    if (!unit) return;
    const fx = { ...(unit.fx ?? {}) };
    if (fx[kind]) delete fx[kind];
    else fx[kind] = defaultParams(kind);
    patchUnit(id, { fx: orderFx(fx) });
  }

  function patchFx(id: string, kind: FxKind, p: FxEffect) {
    const unit = effects.find((e) => e.id === id);
    if (!unit) return;
    const fx = orderFx({ ...(unit.fx ?? {}), [kind]: { ...(unit.fx?.[kind] ?? defaultParams(kind)), ...p } });
    patchUnit(id, { fx });
  }

  function colorFor(u: EffectUnit): string {
    if (u.instrument) return INSTRUMENT_COLORS[u.instrument as InstrumentName];
    const r = regions.find((rr) => rr.channel === u.channel);
    return r?.instrument ? INSTRUMENT_COLORS[r.instrument] : 'var(--muted)';
  }

  function effectFields(id: string, kind: FxKind, p: FxEffect) {
    if (kind === 'filter') {
      return (
        <>
          <Select size="xs" data={FILTER_MODES} value={(p.mode as string) ?? 'lowpass'} onChange={(v) => patchFx(id, kind, { mode: v ?? 'lowpass' })} w={120} />
          <ParamKnob label="cutoff" unit="Hz" value={num(p.cutoff, 2000)} defaultValue={2000} min={20} max={20000} step={1} log decimals={0} onChange={(v) => patchFx(id, kind, { cutoff: v })} />
          <ParamKnob label="q" value={num(p.q, 1)} defaultValue={1} min={0.1} max={20} step={0.1} decimals={1} onChange={(v) => patchFx(id, kind, { q: v })} />
        </>
      );
    }
    if (kind === 'reverb') {
      return (
        <>
          <ParamKnob label="mix" unit="%" value={num(p.mix, 0.3)} defaultValue={0.3} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(id, kind, { mix: v })} />
          <ParamKnob label="decay" unit="s" value={num(p.decay, 2.5)} defaultValue={2.5} min={0.1} max={10} step={0.1} decimals={1} onChange={(v) => patchFx(id, kind, { decay: v })} />
          <ParamKnob label="size" unit="%" value={num(p.size, 0.7)} defaultValue={0.7} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(id, kind, { size: v })} />
        </>
      );
    }
    return (
      <>
        <ParamKnob label="mix" unit="%" value={num(p.mix, 0.15)} defaultValue={0.15} min={0} max={1} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(id, kind, { mix: v })} />
        <div className="FxEditor-time">
          <span className="Knob-label">time</span>
          <Select size="xs" data={DELAY_TIMES} value={String(num(p.timeBeats, 0.5))} onChange={(v) => patchFx(id, kind, { timeBeats: parseFloat(v ?? '0.5') })} w={90} />
          <span className="Knob-unit">beats</span>
        </div>
        <ParamKnob label="feedback" unit="%" value={num(p.feedback, 0.4)} defaultValue={0.4} min={0} max={0.95} step={0.01} scale={100} decimals={0} onChange={(v) => patchFx(id, kind, { feedback: v })} />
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

      {effects.length === 0 && <p className="Drycell-sub">No effects yet.</p>}

      {effects.map((u) => {
        const isInstrument = u.instrument != null;
        const fx = u.fx ?? {};
        return (
          <div className="FxEditor-instrument" key={u.id} style={{ background: colorFor(u) }}>
            <div className="FxEditor-head">
              <span className="FxEditor-name">{u.id}</span>
              <Select
                size="xs"
                data={[
                  { value: 'instrument', label: 'instrument' },
                  { value: 'channel', label: 'channel' },
                ]}
                value={isInstrument ? 'instrument' : 'channel'}
                onChange={(v) =>
                  patchUnit(u.id, v === 'instrument' ? { instrument: 'drums', channel: undefined } : { channel: '', instrument: undefined })
                }
                w={120}
              />
              {isInstrument ? (
                <Select
                  size="xs"
                  data={INSTRUMENTS}
                  value={u.instrument ?? 'drums'}
                  onChange={(v) => patchUnit(u.id, { instrument: (v as InstrumentName) ?? 'drums' })}
                  w={110}
                />
              ) : (
                <TextInput
                  size="xs"
                  placeholder="channel"
                  value={u.channel ?? ''}
                  onChange={(e) => patchUnit(u.id, { channel: e.target.value })}
                  w={110}
                />
              )}
              <ActionIcon size="sm" variant="transparent" color="var(--error)" onClick={() => removeUnit(u.id)}>
                <Trash2 size={14} />
              </ActionIcon>
            </div>
            {FX_KINDS.map((kind) => {
              const enabled = !!fx[kind];
              return (
                <div className={`FxEditor-row${enabled ? '' : ' FxEditor-row--disabled'}`} key={kind}>
                  <span className="FxEditor-kind">{kind}</span>
                  <ActionIcon size="sm" variant="transparent" onClick={() => toggle(u.id, kind)} title={enabled ? `disable ${kind}` : `enable ${kind}`}>
                    <Power size={14} />
                  </ActionIcon>
                  {enabled && effectFields(u.id, kind, fx[kind])}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
