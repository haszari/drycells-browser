import { ActionIcon, Button, Group, NumberInput, Select, TextInput } from '@mantine/core';
import { ChevronLeft, ChevronRight, Play, Plus, Power, Save, Sparkles, Square, Trash2 } from 'lucide-react';
import type { InstrumentName, Region, RegionType } from '../data/types';
import { INSTRUMENT_COLORS } from './Deck';

const INSTRUMENTS: InstrumentName[] = ['drums', 'bass', 'lead', 'chords', 'sfx', 'hit', 'sample'];

// length quick-set, in bars (1 bar = 4 beats)
const BAR_OPTIONS = [1, 2, 4, 8, 16].map((b) => ({ value: String(b), label: `${b} bar${b > 1 ? 's' : ''}` }));

function barsOf(beats: number): string | null {
  const b = beats / 4;
  return BAR_OPTIONS.some((o) => o.value === String(b)) ? String(b) : null;
}

interface Props {
  regions: Region[];
  onChange: (regions: Region[]) => void;
  onSave: () => void;
  onDraft: () => void;
  onGuessRemaining: () => void;
  saving: boolean;
  drafting: boolean;
  dirty: boolean;
  playing: 'all' | string | null;
  onPlayRegion: (r: Region) => void;
}

export default function RegionEditor({
  regions,
  onChange,
  onSave,
  onDraft,
  onGuessRemaining,
  saving,
  drafting,
  dirty,
  playing,
  onPlayRegion,
}: Props) {
  function patch(i: number, p: Partial<Region>) {
    onChange(regions.map((r, j) => (j === i ? { ...r, ...p } : r)));
  }

  function addRegion() {
    const lastEnd = regions.reduce((m, r) => Math.max(m, r.start + r.length), 0);
    onChange([
      ...regions,
      { id: `r${regions.length + 1}`, type: 'loop', instrument: 'bass', start: lastEnd, length: 16 },
    ]);
  }

  function removeRegion(i: number) {
    onChange(regions.filter((_, j) => j !== i));
  }

  return (
    <div className="RegionEditor">
      <Group gap="xs" mb="sm">
        <Button size="xs" variant="subtle" leftSection={<Sparkles size={14} />} onClick={onDraft} loading={drafting}>
          Draft markers
        </Button>
        <Button size="xs" variant="subtle" leftSection={<Sparkles size={14} />} onClick={onGuessRemaining} loading={drafting}>
          Guess remaining
        </Button>
        <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={addRegion}>
          Add region
        </Button>
        <Button size="xs" variant="filled" leftSection={<Save size={14} />} onClick={onSave} loading={saving}>
          Save
        </Button>
        {dirty && <span className="Drycell-sub">unsaved</span>}
      </Group>

      {regions.length === 0 && <p className="Drycell-sub">No regions. Draft or add markers.</p>}

      {regions.map((r, i) => (
        <div
          className={`RegionEditor-row${!r.disabled && r.instrument ? ' RegionEditor-row--coloured' : ''}`}
          key={i}
          style={{
            background: r.disabled
              ? 'var(--pale-grey)'
              : r.instrument
                ? INSTRUMENT_COLORS[r.instrument]
                : 'transparent',
          }}
        >
          <ActionIcon size="sm" variant="transparent" onClick={() => onPlayRegion(r)} title="play region">
            {playing === r.id ? <Square size={14} /> : <Play size={14} />}
          </ActionIcon>
          <ActionIcon size="sm" variant="transparent" onClick={() => patch(i, { disabled: !r.disabled })} title={r.disabled ? 'disabled (off)' : 'enabled (on)'}>
            <Power size={14} />
          </ActionIcon>
          <TextInput size="xs" aria-label="id" value={r.id} onChange={(e) => patch(i, { id: e.target.value })} w={90} />
          <Select
            size="xs"
            aria-label="type"
            placeholder="type"
            clearable
            data={[
              { value: 'loop', label: 'loop' },
              { value: 'oneshot', label: 'oneshot' },
            ]}
            value={r.type ?? null}
            onChange={(v) => patch(i, { type: (v as RegionType) ?? undefined })}
            w={100}
          />
          <Select
            size="xs"
            aria-label="instrument"
            placeholder="instrument"
            clearable
            data={INSTRUMENTS}
            value={r.instrument ?? null}
            onChange={(v) => patch(i, { instrument: (v as InstrumentName) ?? undefined })}
            w={100}
          />
          <TextInput size="xs" aria-label="channel" placeholder="channel" value={r.channel ?? ''} onChange={(e) => patch(i, { channel: e.target.value || undefined })} w={80} />

          <ActionIcon size="sm" variant="transparent" onClick={() => patch(i, { start: r.start - 4 })} title="back 1 bar">
            <ChevronLeft size={14} />
          </ActionIcon>
          <NumberInput
            size="xs"
            aria-label="start"
            placeholder="start"
            value={r.start}
            onChange={(v) => patch(i, { start: typeof v === 'number' ? v : 0 })}
            step={4}
            decimalScale={2}
            w={70}
          />
          <ActionIcon size="sm" variant="transparent" onClick={() => patch(i, { start: r.start + 4 })} title="forward 1 bar">
            <ChevronRight size={14} />
          </ActionIcon>

          <NumberInput
            size="xs"
            aria-label="length"
            placeholder="length"
            value={r.length}
            onChange={(v) => patch(i, { length: typeof v === 'number' ? v : 0 })}
            step={4}
            decimalScale={2}
            w={70}
          />
          <Select
            size="xs"
            aria-label="bars"
            placeholder="bars"
            clearable
            data={BAR_OPTIONS}
            value={barsOf(r.length)}
            onChange={(v) => (v ? patch(i, { length: parseInt(v, 10) * 4 }) : null)}
            w={90}
          />

          <TextInput size="xs" aria-label="scene" placeholder="scene" value={r.scene ?? ''} onChange={(e) => patch(i, { scene: e.target.value || undefined })} w={80} />
          <TextInput size="xs" aria-label="label" placeholder="label" value={r.label ?? ''} onChange={(e) => patch(i, { label: e.target.value || undefined })} flex={1} />
          <ActionIcon size="sm" variant="transparent" onClick={() => removeRegion(i)}>
            <Trash2 size={14} />
          </ActionIcon>
        </div>
      ))}
    </div>
  );
}
