import { ActionIcon, Autocomplete, Button, Group, NumberInput, Select, TextInput } from '@mantine/core';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Play, Plus, Power, Save, Sparkles, Square, Trash2 } from 'lucide-react';
import type { CategoryConfig, CategoryName, Region, RegionType } from '../data/types';
import { categoryColor, categoryOptions } from '../data/categories';

interface Props {
  categoryConfig: CategoryConfig;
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
  categoryConfig,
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
    const defaultCategory = categoryConfig.categories[0]?.name;
    onChange([
      ...regions,
      {
        id: `r${regions.length + 1}`,
        type: 'loop',
        category: defaultCategory as CategoryName | undefined,
        start: lastEnd,
        length: 16,
      },
    ]);
  }

  function removeRegion(i: number) {
    onChange(regions.filter((_, j) => j !== i));
  }

  const sceneSuggestions = [...new Set(regions.map((r) => r.scene).filter((s): s is string => !!s))];
  const categories = categoryOptions(categoryConfig, regions.map((r) => r.category));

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

      {regions.length > 0 && (
        <div className="RegionEditor-head">
          <span />
          <span />
          <span className="RegionEditor-th">id</span>
          <span className="RegionEditor-th RegionEditor-th--right">type</span>
          <span className="RegionEditor-th RegionEditor-th--right">category</span>
          <span className="RegionEditor-th RegionEditor-th--center">start</span>
          <span className="RegionEditor-th RegionEditor-th--right RegionEditor-th--length">length</span>
          <span className="RegionEditor-th">scene</span>
          <span className="RegionEditor-th">label</span>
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
              : (categoryColor(categoryConfig, r.category) ?? 'transparent'),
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
          <Select size="xs" aria-label="category" data={categories} value={r.category ?? null} onChange={(v) => patch(i, { category: (v as CategoryName) ?? undefined })} />

          <div className="RegionEditor-group RegionEditor-group--start">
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
            />
            <ActionIcon size="xs" variant="transparent" onClick={() => patch(i, { start: r.start + 4 })} title="forward 1 bar">
              <ChevronRight size={12} />
            </ActionIcon>
          </div>

          <div className="RegionEditor-group RegionEditor-group--length">
            <NumberInput
              size="xs"
              aria-label="length"
              value={r.length}
              onChange={(v) => patch(i, { length: typeof v === 'number' ? v : 0 })}
              hideControls
              decimalScale={2}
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

          <Autocomplete size="xs" aria-label="scene" data={sceneSuggestions} value={r.scene ?? ''} onChange={(v) => patch(i, { scene: v || undefined })} />
          <TextInput size="xs" aria-label="label" value={r.label ?? ''} onChange={(e) => patch(i, { label: e.target.value || undefined })} />
          <ActionIcon size="sm" variant="transparent" onClick={() => removeRegion(i)}>
            <Trash2 size={14} />
          </ActionIcon>
        </div>
      ))}
    </div>
  );
}
