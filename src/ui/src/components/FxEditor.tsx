import { ActionIcon, Select } from '@mantine/core';
import { Power } from 'lucide-react';
import type { Drycell, FxChain, FxEffect, InstrumentName, Region } from '../data/types';
import { INSTRUMENT_COLORS } from './Deck';
import Knob from './Knob';

const INSTRUMENTS: InstrumentName[] = ['drums', 'bass', 'lead', 'chords', 'sfx', 'hit', 'sample'];
// canonical chain order (D5): filter ⇒ delay ⇒ reverb. YAML block order is authoritative.
const FX_KINDS = ['filter', 'delay', 'reverb'] as const;
type FxKind = (typeof FX_KINDS)[number];

const FILTER_MODES = ['lowpass', 'highpass', 'bandpass', 'notch', 'peaking'];

// classic sync delay times, in beats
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

// Rebuild in canonical order so enable/disable/patch always emit filter ⇒ delay ⇒ reverb.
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
  instruments: Drycell['instruments'];
  onChange: (instruments: Drycell['instruments']) => void;
}

export default function FxEditor({ regions, instruments, onChange }: Props) {
  // only instruments in use (referenced by a region), plus any with existing fx
  const used = new Set<InstrumentName>(
    regions.map((r) => r.instrument).filter((i): i is InstrumentName => !!i)
  );
  const shown = INSTRUMENTS.filter(
    (n) => used.has(n) || (instruments[n]?.fx && Object.keys(instruments[n].fx).length > 0)
  );

  if (shown.length === 0) {
    return <p className="Drycell-sub">No instruments in use yet — add regions first.</p>;
  }

  function toggle(instrument: InstrumentName, kind: FxKind) {
    const inst = instruments[instrument] ?? { fx: {} };
    const fx = { ...inst.fx };
    if (fx[kind]) delete fx[kind];
    else fx[kind] = defaultParams(kind);
    const ordered = orderFx(fx);
    const next = { ...instruments };
    if (Object.keys(ordered).length === 0) delete next[instrument];
    else next[instrument] = { fx: ordered };
    onChange(next);
  }

  function patch(instrument: InstrumentName, kind: FxKind, p: FxEffect) {
    const inst = instruments[instrument] ?? { fx: {} };
    const fx = orderFx({ ...inst.fx, [kind]: { ...(inst.fx[kind] ?? defaultParams(kind)), ...p } });
    onChange({ ...instruments, [instrument]: { fx } });
  }

  function effectFields(instrument: InstrumentName, kind: FxKind, p: FxEffect) {
    if (kind === 'filter') {
      return (
        <>
          <Select
            size="xs"
            data={FILTER_MODES}
            value={(p.mode as string) ?? 'lowpass'}
            onChange={(v) => patch(instrument, kind, { mode: v ?? 'lowpass' })}
            w={120}
          />
          <ParamKnob
            label="cutoff"
            unit="Hz"
            value={num(p.cutoff, 2000)}
            defaultValue={2000}
            min={20}
            max={20000}
            step={1}
            log
            decimals={0}
            onChange={(v) => patch(instrument, kind, { cutoff: v })}
          />
          <ParamKnob
            label="q"
            value={num(p.q, 1)}
            defaultValue={1}
            min={0.1}
            max={20}
            step={0.1}
            decimals={1}
            onChange={(v) => patch(instrument, kind, { q: v })}
          />
        </>
      );
    }
    if (kind === 'reverb') {
      return (
        <>
          <ParamKnob
            label="mix"
            unit="%"
            value={num(p.mix, 0.3)}
            defaultValue={0.3}
            min={0}
            max={1}
            step={0.01}
            scale={100}
            decimals={0}
            onChange={(v) => patch(instrument, kind, { mix: v })}
          />
          <ParamKnob
            label="decay"
            unit="s"
            value={num(p.decay, 2.5)}
            defaultValue={2.5}
            min={0.1}
            max={10}
            step={0.1}
            decimals={1}
            onChange={(v) => patch(instrument, kind, { decay: v })}
          />
          <ParamKnob
            label="size"
            unit="%"
            value={num(p.size, 0.7)}
            defaultValue={0.7}
            min={0}
            max={1}
            step={0.01}
            scale={100}
            decimals={0}
            onChange={(v) => patch(instrument, kind, { size: v })}
          />
        </>
      );
    }
    return (
      <>
        <ParamKnob
          label="mix"
          unit="%"
          value={num(p.mix, 0.15)}
          defaultValue={0.15}
          min={0}
          max={1}
          step={0.01}
          scale={100}
          decimals={0}
          onChange={(v) => patch(instrument, kind, { mix: v })}
        />
        <div className="FxEditor-time">
          <span className="Knob-label">time</span>
          <Select
            size="xs"
            data={DELAY_TIMES}
            value={String(num(p.timeBeats, 0.5))}
            onChange={(v) => patch(instrument, kind, { timeBeats: parseFloat(v ?? '0.5') })}
            w={90}
          />
          <span className="Knob-unit">beats</span>
        </div>
        <ParamKnob
          label="feedback"
          unit="%"
          value={num(p.feedback, 0.4)}
          defaultValue={0.4}
          min={0}
          max={0.95}
          step={0.01}
          scale={100}
          decimals={0}
          onChange={(v) => patch(instrument, kind, { feedback: v })}
        />
      </>
    );
  }

  return (
    <div className="FxEditor">
      {shown.map((name) => {
        const fx = instruments[name]?.fx ?? {};
        return (
          <div
            className="FxEditor-instrument"
            key={name}
            style={{ background: INSTRUMENT_COLORS[name] }}
          >
            <div className="FxEditor-head">
              <span className="FxEditor-name">{name}</span>
            </div>
            {FX_KINDS.map((kind) => {
              const enabled = !!fx[kind];
              return (
                <div
                  className={`FxEditor-row${enabled ? '' : ' FxEditor-row--disabled'}`}
                  key={kind}
                >
                  <span className="FxEditor-kind">{kind}</span>
                  <ActionIcon
                    size="sm"
                    variant="transparent"
                    onClick={() => toggle(name, kind)}
                    title={enabled ? `disable ${kind}` : `enable ${kind}`}
                  >
                    <Power size={14} />
                  </ActionIcon>
                  {enabled && effectFields(name, kind, fx[kind])}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
