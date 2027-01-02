import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@mantine/core';
import { Plus, Save } from 'lucide-react';
import { fetchConfig, fetchIndex, saveConfig } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';
import { contrastColor } from '../data/categories';
import VocabPill from '../components/VocabPill';

interface CategoryRow {
  key: number;
  name: string;
  colour: string;
}

interface PendingDelete {
  title: string;
  name: string;
  run: () => void;
}

export default function ConfigPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['config'],
    queryFn: fetchConfig,
  });
  const { data: indexData } = useQuery({
    queryKey: ['drycells'],
    queryFn: fetchIndex,
  });
  usePageTitle('Config · Drycells');
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [colours, setColours] = useState<Record<string, string>>({});
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragKey, setDragKey] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const nextKey = useRef(1);
  // Config defines two vocabularies — lists of allowed labels:
  //  - categories: region/effect labels, colour-grouped (terms sit in colour
  //    boxes and are dragged between groups)
  //  - style tags: drycell tag labels, one group, no colour
  // Both are definition editing (VocabPill / VocabSuggestion) — not content
  // tags, which are read/selected with the Tag component.

  useEffect(() => {
    if (data && !initialized) {
      setColours(data.colours);
      setCategories(
        data.categories.map((c) => ({ key: nextKey.current++, name: c.name, colour: c.colour }))
      );
      setTags(data.tags ?? []);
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
        tags,
      });
      setColours(saved.colours);
      setCategories(
        saved.categories.map((c) => ({ key: nextKey.current++, name: c.name, colour: c.colour }))
      );
      setTags(saved.tags ?? []);
      queryClient.setQueryData(['config'], saved);
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  function pill(c: CategoryRow, i: number) {
    return (
      <VocabPill
        key={c.key}
        value={c.name}
        onChange={(v) => patch(i, { name: v })}
        onRemove={() =>
          setPendingDelete({
            title: 'Delete category?',
            name: c.name || 'Category',
            run: () => remove(c.key),
          })
        }
        inputLabel="category name"
        removeLabel="remove category"
        drag={{
          onDragStart: (e) => {
            e.dataTransfer.setData('text/plain', String(c.key));
            e.dataTransfer.effectAllowed = 'move';
            setDragKey(c.key);
          },
          onDragEnd: () => {
            setDragKey(null);
            setOver(null);
          },
        }}
      />
    );
  }

  const loose = categories.map((c, i) => ({ c, i })).filter(({ c }) => !colourNames.includes(c.colour));
  // Style tag vocabulary: the known tag names offered as suggestions in editors.
  const allTags = [...new Set((indexData?.items ?? []).flatMap((item) => item.tags))];
  const unrecognised = allTags.filter((t) => !tags.includes(t));

  function patchTag(i: number, value: string) {
    setTags((ts) => ts.map((t, j) => (j === i ? value : t)));
  }

  function removeTag(i: number) {
    setTags((ts) => ts.filter((_, j) => j !== i));
  }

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
          style={{ background: colours[colour], color: contrastColor(colours[colour]) }}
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

      {loose.length > 0 && (
        <div
          className={`ConfigLoose${over === '' ? ' ConfigLoose--over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver('');
          }}
          onDragLeave={() => setOver((o) => (o === '' ? null : o))}
          onDrop={(e) => onDrop(e, '')}
        >
          <div className="ConfigLoose-name">unrecognised</div>
          <div className="Vocab-pills">
            {loose.map(({ c, i }) => pill(c, i))}
          </div>
        </div>
      )}

      <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={add}>
        Add category
      </Button>

      <div className="Vocab">
        <div className="Vocab-pills">
          {tags.map((tag, i) => (
            <VocabPill
              key={i}
              value={tag}
              onChange={(v) => patchTag(i, v)}
              onRemove={() =>
                setPendingDelete({
                  title: 'Delete tag?',
                  name: tag || 'Tag',
                  run: () => removeTag(i),
                })
              }
              inputLabel="style tag"
              removeLabel="remove tag"
              tone="tag"
            />
          ))}
        </div>
        {unrecognised.length > 0 && (
          <div className="ConfigLoose Vocab-unrecognised">
            <div className="ConfigLoose-name">unrecognised</div>
            <div className="Vocab-pills">
              {unrecognised.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="VocabSuggestion"
                  onClick={() => setTags((ts) => [...ts, tag])}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        )}
        <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={() => setTags((ts) => [...ts, ''])}>
          Add tag
        </Button>
      </div>

      <Modal
        opened={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={pendingDelete?.title}
        centered
        size="sm"
      >
        <p className="Drycell-sub">{pendingDelete?.name}</p>
        <div className="Modal-actions">
          <Button
            size="xs"
            variant="filled"
            onClick={() => {
              pendingDelete?.run();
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

      <Button component={Link} to="/components" size="xs" variant="subtle" className="ConfigEditor-components-link">
        Component library
      </Button>
    </div>
  );
}
