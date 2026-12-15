import { ActionIcon, Button, Group, NumberInput, Select, TextInput } from '@mantine/core';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Play, Plus, Power, Save, Sparkles, Square, Trash2 } from 'lucide-react';
import type { InstrumentName, Region, RegionType } from '../data/types';
import { INSTRUMENT_COLORS } from './Deck';

const INSTRUMENTS: InstrumentName[] = ['drums', 'bass', 'lead', 'chords', 'sfx', 'hit', 'sample'];

interface Props {
  regions: Region[];
  onChange: (regions: Region[]) => void;
  onSave: () => void;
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
        <Button size="xs" variant="subtle" leftSection={<Sparkles size={14} />} onClick={onGuessRemaining} loading={drafting}>
          Detect regions
        </Button>
        <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={addRegion}>
          Add region
        </Button>
        <Button size="xs" variant="filled" leftSection={<Save size={14} />} onClick={onSave} loading={saving}>
          Save
        </Button>
        {dirty && <span className="Drycell-sub">unsaved</span>}
      </Group>

      {regions.length === 0 && <p className="Drycell-sub">No regions. Detect or add markers.</p>}

      {regions.length > 0 && (
        <div className="RegionEditor-head">
          <span />
          <span />
          <span className="RegionEditor-th">id</span>
          <span className="RegionEditor-th RegionEditor-th--right">type</span>
          <span className="RegionEditor-th RegionEditor-th--right">instrument</span>
          <span className="RegionEditor-th" style={{ paddingLeft: '1.25rem' }}>channel</span>
          <span className="RegionEditor-th RegionEditor-th--center">start</span>
          <span className="RegionEditor-th RegionEditor-th--right RegionEditor-th--length">length</span>
          <span className="RegionEditor-th" style={{ paddingLeft: '1.5rem' }}>scene</span>
          <span className="RegionEditor-th" style={{ paddingLeft: '1.5rem' }}>label</span>
          <span />
        </div>
      )}

      {regions.map((r, i) => (
        <div
          className="RegionEditor-row"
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
          <TextInput size="xs" aria-label="id" value={r.id} onChange={(e) => patch(i, { id: e.target.value })} />
          <Select
            size="xs"
            aria-label="type"
            data={[
              { value: 'loop', label: 'loop' },
              { value: 'oneshot', label: 'oneshot' },
            ]}
            value={r.type ?? 'loop'}
            onChange={(v) => patch(i, { type: (v as RegionType) ?? 'loop' })}
          />
          <Select size="xs" aria-label="instrument" data={INSTRUMENTS} value={r.instrument ?? null} onChange={(v) => patch(i, { instrument: (v as InstrumentName) ?? undefined })} />
          <TextInput size="xs" aria-label="channel" value={r.channel ?? ''} onChange={(e) => patch(i, { channel: e.target.value || undefined })} />

          <div className="RegionEditor-group">
            <ActionIcon size="xs" variant="transparent" onClick={() => patch(i, { start: r.start - 4 })} title="back 1 bar">
              <ChevronLeft size={12} />
            </ActionIcon>
            <NumberInput
              size="xs"
              aria-label="start"
              value={r.start}
              onChange={(v) => patch(i, { start: typeof v === 'number' ? v : 0 })}
              hideControls
              decimalScale={2}
              style={{ flex: 1 }}
              styles={{ input: { textAlign: 'center' } }}
            />
            <ActionIcon size="xs" variant="transparent" onClick={() => patch(i, { start: r.start + 4 })} title="forward 1 bar">
              <ChevronRight size={12} />
            </ActionIcon>
          </div>

          <div className="RegionEditor-group">
            <NumberInput
              size="xs"
              aria-label="length"
              value={r.length}
              onChange={(v) => patch(i, { length: typeof v === 'number' ? v : 0 })}
              hideControls
              decimalScale={2}
              style={{ flex: 1 }}
              styles={{ input: { textAlign: 'right' } }}
            />
            <div className="RegionEditor-stepper-btns">
              <ActionIcon size="xs" variant="transparent" onClick={() => patch(i, { length: r.length * 2 })} title="double length">
                <ChevronUp size={12} />
              </ActionIcon>
              <ActionIcon size="xs" variant="transparent" onClick={() => patch(i, { length: r.length / 2 })} title="half length">
                <ChevronDown size={12} />
              </ActionIcon>
            </div>
          </div>

          <TextInput size="xs" aria-label="scene" value={r.scene ?? ''} onChange={(e) => patch(i, { scene: e.target.value || undefined })} />
          <TextInput size="xs" aria-label="label" value={r.label ?? ''} onChange={(e) => patch(i, { label: e.target.value || undefined })} />
          <ActionIcon size="sm" variant="transparent" onClick={() => removeRegion(i)}>
            <Trash2 size={14} />
          </ActionIcon>
        </div>
      ))}
    </div>
  );
}
