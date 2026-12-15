import { ActionIcon, Select, TextInput } from '@mantine/core';
import { Power } from 'lucide-react';
import type { Channel, Drycell, FxChain, FxEffect, Region } from '../data/types';
import { INSTRUMENT_COLORS } from './Deck';
import Knob from './Knob';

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
  channels: Drycell['channels'];
  onChange: (channels: Drycell['channels']) => void;
}

export default function FxEditor({ regions, channels, onChange }: Props) {
  // effective channels in file order, plus any channels already carrying fx/group
  const order: string[] = [];
  const seen = new Set<string>();
  for (const r of regions) {
    const ch = r.channel ?? r.id;
    if (!seen.has(ch)) {
      seen.add(ch);
      order.push(ch);
    }
  }
  for (const name of Object.keys(channels)) {
    if (!seen.has(name)) {
      seen.add(name);
      order.push(name);
    }
  }

  if (order.length === 0) {
    return <p className="Drycell-sub">No regions yet — add regions first.</p>;
  }

  function colorFor(ch: string): string {
    const r = regions.find((rr) => (rr.channel ?? rr.id) === ch);
    return r?.instrument ? INSTRUMENT_COLORS[r.instrument] : 'var(--muted)';
  }

  function patchChannel(name: string, p: Partial<Channel>) {
    const chan = channels[name] ?? { fx: {} };
    onChange({ ...channels, [name]: { ...chan, ...p } });
  }

  function toggle(name: string, kind: FxKind) {
    const chan = channels[name] ?? { fx: {} };
    const fx = { ...(chan.fx ?? {}) };
    if (fx[kind]) delete fx[kind];
    else fx[kind] = defaultParams(kind);
    onChange({ ...channels, [name]: { ...chan, fx: orderFx(fx) } });
  }

  function patch(name: string, kind: FxKind, p: FxEffect) {
    const chan = channels[name] ?? { fx: {} };
    const fx = orderFx({ ...(chan.fx ?? {}), [kind]: { ...(chan.fx?.[kind] ?? defaultParams(kind)), ...p } });
    onChange({ ...channels, [name]: { ...chan, fx } });
  }

  function effectFields(name: string, kind: FxKind, p: FxEffect) {
    if (kind === 'filter') {
      return (
        <>
          <Select
            size="xs"
            data={FILTER_MODES}
            value={(p.mode as string) ?? 'lowpass'}
            onChange={(v) => patch(name, kind, { mode: v ?? 'lowpass' })}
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
            onChange={(v) => patch(name, kind, { cutoff: v })}
          />
          <ParamKnob
            label="q"
            value={num(p.q, 1)}
            defaultValue={1}
            min={0.1}
            max={20}
            step={0.1}
            decimals={1}
            onChange={(v) => patch(name, kind, { q: v })}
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
            onChange={(v) => patch(name, kind, { mix: v })}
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
            onChange={(v) => patch(name, kind, { decay: v })}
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
            onChange={(v) => patch(name, kind, { size: v })}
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
          onChange={(v) => patch(name, kind, { mix: v })}
        />
        <div className="FxEditor-time">
          <span className="Knob-label">time</span>
          <Select
            size="xs"
            data={DELAY_TIMES}
            value={String(num(p.timeBeats, 0.5))}
            onChange={(v) => patch(name, kind, { timeBeats: parseFloat(v ?? '0.5') })}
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
          onChange={(v) => patch(name, kind, { feedback: v })}
        />
      </>
    );
  }

  return (
    <div className="FxEditor">
      {order.map((ch) => {
        const chan = channels[ch] ?? { fx: {} };
        const fx = chan.fx ?? {};
        return (
          <div className="FxEditor-instrument" key={ch} style={{ background: colorFor(ch) }}>
            <div className="FxEditor-head">
              <span className="FxEditor-name">{ch}</span>
              <TextInput
                size="xs"
                placeholder="group"
                value={chan.group ?? ''}
                onChange={(e) => patchChannel(ch, { group: e.target.value || undefined })}
                w={120}
              />
            </div>
            {FX_KINDS.map((kind) => {
              const enabled = !!fx[kind];
              return (
                <div className={`FxEditor-row${enabled ? '' : ' FxEditor-row--disabled'}`} key={kind}>
                  <span className="FxEditor-kind">{kind}</span>
                  <ActionIcon
                    size="sm"
                    variant="transparent"
                    onClick={() => toggle(ch, kind)}
                    title={enabled ? `disable ${kind}` : `enable ${kind}`}
                  >
                    <Power size={14} />
                  </ActionIcon>
                  {enabled && effectFields(ch, kind, fx[kind])}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
