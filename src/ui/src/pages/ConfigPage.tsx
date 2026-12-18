import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ActionIcon, Button, Modal } from '@mantine/core';
import { Plus, Save, Trash2 } from 'lucide-react';
import { fetchConfig, saveConfig } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';

interface CategoryRow {
  key: number;
  name: string;
  colour: string;
}

export default function ConfigPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['config'],
    queryFn: fetchConfig,
  });
  usePageTitle('Config · Drycells');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [colours, setColours] = useState<Record<string, string>>({});
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragKey, setDragKey] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CategoryRow | null>(null);
  const nextKey = useRef(1);

  useEffect(() => {
    if (data && !initialized) {
      setColours(data.colours);
      setCategories(
        data.categories.map((c) => ({ key: nextKey.current++, name: c.name, colour: c.colour }))
      );
      setInitialized(true);
    }
  }, [data, initialized]);

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load config.</p>;

  const colourNames = Object.keys(colours);

  function patch(i: number, p: Partial<CategoryRow>) {
    setCategories((cats) => cats.map((c, j) => (j === i ? { ...c, ...p } : c)));
  }

  function remove(key: number) {
    setCategories((cats) => cats.filter((c) => c.key !== key));
  }

  function add() {
    setCategories((cats) => [...cats, { key: nextKey.current++, name: '', colour: '' }]);
  }

  function move(key: number, colour: string) {
    setCategories((cats) => cats.map((c) => (c.key === key ? { ...c, colour } : c)));
    setDragKey(null);
    setOver(null);
  }

  function onDrop(e: React.DragEvent, colour: string) {
    e.preventDefault();
    const key = Number(e.dataTransfer.getData('text/plain'));
    if (Number.isFinite(key)) move(key, colour);
  }

  async function save() {
    setSaving(true);
    try {
      const saved = await saveConfig({
        colours,
        categories: categories.map((c) => ({ name: c.name, colour: c.colour })),
      });
      setColours(saved.colours);
      setCategories(
        saved.categories.map((c) => ({ key: nextKey.current++, name: c.name, colour: c.colour }))
      );
      queryClient.setQueryData(['config'], saved);
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  function pill(c: CategoryRow, i: number) {
    return (
      <div
        key={c.key}
        className="CategoryPill"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', String(c.key));
          e.dataTransfer.effectAllowed = 'move';
          setDragKey(c.key);
        }}
        onDragEnd={() => {
          setDragKey(null);
          setOver(null);
        }}
      >
        <input
          className="CategoryPill-input"
          aria-label="category name"
          value={c.name}
          onChange={(e) => patch(i, { name: e.target.value })}
        />
        <ActionIcon size="xs" variant="transparent" onClick={() => setPendingDelete(c)} aria-label="remove category">
          <Trash2 size={12} />
        </ActionIcon>
      </div>
    );
  }

  const loose = categories.map((c, i) => ({ c, i })).filter(({ c }) => !colourNames.includes(c.colour));

  return (
    <div className="ConfigEditor">
      <div className="ConfigEditor-actions">
        <Button size="xs" variant="filled" leftSection={<Save size={14} />} onClick={save} loading={saving}>
          Save
        </Button>
      </div>

      {colourNames.map((colour) => (
        <div
          key={colour}
          className={`ColourBox${over === colour ? ' ColourBox--over' : ''}`}
          style={{ background: colours[colour] }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(colour);
          }}
          onDragLeave={() => setOver((o) => (o === colour ? null : o))}
          onDrop={(e) => onDrop(e, colour)}
        >
          <div className="ColourBox-name">{colour}</div>
          <div className="ColourBox-pills">
            {categories
              .map((c, i) => ({ c, i }))
              .filter(({ c }) => c.colour === colour)
              .map(({ c, i }) => pill(c, i))}
          </div>
        </div>
      ))}

      <div
        className={`ConfigLoose${over === '' ? ' ConfigLoose--over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver('');
        }}
        onDragLeave={() => setOver((o) => (o === '' ? null : o))}
        onDrop={(e) => onDrop(e, '')}
      >
        {loose.map(({ c, i }) => pill(c, i))}
      </div>

      <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={add}>
        Add category
      </Button>

      <Modal
        opened={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Delete category?"
        centered
        size="sm"
      >
        <p className="Drycell-sub">{pendingDelete?.name || 'Category'}</p>
        <div className="Modal-actions">
          <Button
            size="xs"
            variant="filled"
            onClick={() => {
              if (pendingDelete) remove(pendingDelete.key);
              setPendingDelete(null);
            }}
          >
            Delete
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setPendingDelete(null)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  );
}
