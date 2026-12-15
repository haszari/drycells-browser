import { useState } from 'react';
import { ActionIcon, Button, Group, NumberInput, Select, TextInput } from '@mantine/core';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { Drycell, InstrumentName, Region, RegionType } from '../data/types';

const INSTRUMENTS: InstrumentName[] = ['drums', 'bass', 'lead', 'chords', 'sfx', 'hit', 'sample'];

interface Props {
  id: string;
  drycell: Drycell;
  onSaved: () => void;
}

export default function RegionEditor({ id, drycell, onSaved }: Props) {
  const [regions, setRegions] = useState<Region[]>(drycell.regions);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function patch(i: number, patch: Partial<Region>) {
    setRegions((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function addRegion() {
    const n = regions.length + 1;
    setRegions((rs) => [
      ...rs,
      { id: `r${n}`, type: 'loop', instrument: 'bass', start: 0, length: 16 },
    ]);
  }

  function removeRegion(i: number) {
    setRegions((rs) => rs.filter((_, j) => j !== i));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { saveDrycell } = await import('../data/client');
      await saveDrycell(id, { ...drycell, regions });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="RegionEditor">
      <Group gap="xs" mb="sm">
        <Button size="xs" variant="light" leftSection={<Plus size={14} />} onClick={addRegion}>
          Add region
        </Button>
        <Button
          size="xs"
          variant="filled"
          leftSection={<Save size={14} />}
          onClick={save}
          loading={saving}
        >
          Save
        </Button>
        {error && (
          <span className="Drycell-sub" style={{ color: 'var(--error)' }}>
            {error}
          </span>
        )}
      </Group>

      {regions.length === 0 && <p className="Drycell-sub">No regions.</p>}

      {regions.map((r, i) => (
        <div className="RegionEditor-row" key={i}>
          <TextInput
            size="xs"
            aria-label="id"
            value={r.id}
            onChange={(e) => patch(i, { id: e.target.value })}
            w={90}
          />
          <Select
            size="xs"
            aria-label="type"
            data={[
              { value: 'loop', label: 'loop' },
              { value: 'oneshot', label: 'oneshot' },
            ]}
            value={r.type}
            onChange={(v) => patch(i, { type: (v ?? 'loop') as RegionType })}
            w={110}
          />
          <Select
            size="xs"
            aria-label="instrument"
            data={INSTRUMENTS}
            value={r.instrument}
            onChange={(v) => patch(i, { instrument: (v ?? 'bass') as InstrumentName })}
            w={110}
          />
          <NumberInput
            size="xs"
            aria-label="start"
            placeholder="start"
            value={r.start}
            onChange={(v) => patch(i, { start: typeof v === 'number' ? v : 0 })}
            step={1}
            decimalScale={2}
            w={90}
          />
          <NumberInput
            size="xs"
            aria-label="length"
            placeholder="length"
            value={r.length}
            onChange={(v) => patch(i, { length: typeof v === 'number' ? v : 0 })}
            step={1}
            decimalScale={2}
            w={90}
          />
          <TextInput
            size="xs"
            aria-label="scene"
            placeholder="scene"
            value={r.scene ?? ''}
            onChange={(e) => patch(i, { scene: e.target.value || undefined })}
            w={90}
          />
          <TextInput
            size="xs"
            aria-label="label"
            placeholder="label"
            value={r.label ?? ''}
            onChange={(e) => patch(i, { label: e.target.value || undefined })}
            flex={1}
          />
          <ActionIcon size="sm" variant="subtle" color="red" onClick={() => removeRegion(i)}>
            <Trash2 size={14} />
          </ActionIcon>
        </div>
      ))}
    </div>
  );
}
