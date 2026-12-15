import { ActionIcon, Button, Group, NumberInput, Select } from '@mantine/core';
import { Plus, Trash2 } from 'lucide-react';
import type { Drycell, FxEffect, InstrumentName } from '../data/types';
import { INSTRUMENT_COLORS } from './Deck';

const INSTRUMENTS: InstrumentName[] = ['drums', 'bass', 'lead', 'chords', 'sfx', 'hit', 'sample'];
const FX_KINDS = ['reverb', 'delay', 'filter'] as const;
type FxKind = (typeof FX_KINDS)[number];

const FILTER_MODES = ['lowpass', 'highpass', 'bandpass', 'notch', 'peaking'];

function defaultParams(kind: FxKind): FxEffect {
  if (kind === 'filter') return { mode: 'lowpass', cutoff: 2000, q: 1 };
  if (kind === 'reverb') return { mix: 0.3, decay: 2.5, size: 0.7 };
  return { mix: 0.15, timeBeats: 0.75, feedback: 0.4 };
}

interface Props {
  instruments: Drycell['instruments'];
  onChange: (instruments: Drycell['instruments']) => void;
}

export default function FxEditor({ instruments, onChange }: Props) {
  function add(instrument: InstrumentName, kind: FxKind) {
    const inst = instruments[instrument] ?? { fx: {} };
    const fx = { ...inst.fx, [kind]: defaultParams(kind) };
    onChange({ ...instruments, [instrument]: { fx } });
  }

  function remove(instrument: InstrumentName, kind: FxKind) {
    const inst = instruments[instrument];
    if (!inst) return;
    const fx = { ...inst.fx };
    delete fx[kind];
    const next = { ...instruments };
    if (Object.keys(fx).length === 0) delete next[instrument];
    else next[instrument] = { fx };
    onChange(next);
  }

  function patch(instrument: InstrumentName, kind: FxKind, p: Partial<FxEffect>) {
    const inst = instruments[instrument] ?? { fx: {} };
    const fx = { ...inst.fx, [kind]: { ...(inst.fx[kind] ?? defaultParams(kind)), ...p } };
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
          <NumberInput
            size="xs"
            aria-label="cutoff"
            placeholder="cutoff"
            value={(p.cutoff as number) ?? 2000}
            onChange={(v) => patch(instrument, kind, { cutoff: typeof v === 'number' ? v : 2000 })}
            w={90}
          />
          <NumberInput
            size="xs"
            aria-label="q"
            placeholder="q"
            value={(p.q as number) ?? 1}
            onChange={(v) => patch(instrument, kind, { q: typeof v === 'number' ? v : 1 })}
            decimalScale={2}
            step={0.1}
            w={80}
          />
        </>
      );
    }
    if (kind === 'reverb') {
      return (
        <>
          <NumberInput
            size="xs"
            aria-label="mix"
            placeholder="mix"
            min={0}
            max={1}
            step={0.01}
            value={(p.mix as number) ?? 0.3}
            onChange={(v) => patch(instrument, kind, { mix: typeof v === 'number' ? v : 0 })}
            w={80}
          />
          <NumberInput
            size="xs"
            aria-label="decay"
            placeholder="decay"
            value={(p.decay as number) ?? 2.5}
            onChange={(v) => patch(instrument, kind, { decay: typeof v === 'number' ? v : 0 })}
            decimalScale={2}
            step={0.1}
            w={80}
          />
          <NumberInput
            size="xs"
            aria-label="size"
            placeholder="size"
            min={0}
            max={1}
            step={0.01}
            value={(p.size as number) ?? 0.7}
            onChange={(v) => patch(instrument, kind, { size: typeof v === 'number' ? v : 0 })}
            w={80}
          />
        </>
      );
    }
    return (
      <>
        <NumberInput
          size="xs"
          aria-label="mix"
          placeholder="mix"
          min={0}
          max={1}
          step={0.01}
          value={(p.mix as number) ?? 0.15}
          onChange={(v) => patch(instrument, kind, { mix: typeof v === 'number' ? v : 0 })}
          w={80}
        />
        <NumberInput
          size="xs"
          aria-label="timeBeats"
          placeholder="timeBeats"
          value={(p.timeBeats as number) ?? 0.75}
          onChange={(v) => patch(instrument, kind, { timeBeats: typeof v === 'number' ? v : 0 })}
          decimalScale={2}
          step={0.25}
          w={90}
        />
        <NumberInput
          size="xs"
          aria-label="feedback"
          placeholder="feedback"
          min={0}
          max={0.95}
          step={0.01}
          value={(p.feedback as number) ?? 0.4}
          onChange={(v) => patch(instrument, kind, { feedback: typeof v === 'number' ? v : 0 })}
          w={90}
        />
      </>
    );
  }

  return (
    <div className="FxEditor">
      {INSTRUMENTS.map((name) => {
        const fx = instruments[name]?.fx ?? {};
        const present = FX_KINDS.filter((k) => fx[k]);
        const missing = FX_KINDS.filter((k) => !fx[k]);
        return (
          <div className="FxEditor-instrument" key={name}>
            <div className="FxEditor-head">
              <span className="FxEditor-dot" style={{ background: INSTRUMENT_COLORS[name] }} />
              <span className="FxEditor-name">{name}</span>
              <Group gap={4}>
                {missing.map((k) => (
                  <Button
                    key={k}
                    size="xs"
                    variant="subtle"
                    leftSection={<Plus size={12} />}
                    onClick={() => add(name, k)}
                  >
                    {k}
                  </Button>
                ))}
              </Group>
            </div>
            {present.map((k) => (
              <div className="FxEditor-effect" key={k}>
                <span className="FxEditor-kind">{k}</span>
                {effectFields(name, k, fx[k])}
                <ActionIcon size="sm" variant="subtle" color="red" onClick={() => remove(name, k)}>
                  <Trash2 size={14} />
                </ActionIcon>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
