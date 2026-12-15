import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Group } from '@mantine/core';
import { Pencil, X } from 'lucide-react';
import { fetchDrycell } from '../data/client';
import Deck from '../components/Deck';
import RegionEditor from '../components/RegionEditor';

export default function DrycellPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const [editMode, setEditMode] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycell', id],
    queryFn: () => fetchDrycell(id),
  });

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycell.</p>;

  const meta = data.drycell;

  return (
    <div>
      <div className="Drycell-meta">
        <span className="Drycell-title">{meta.title}</span>
        <span className="Drycell-sub">
          {meta.bpm ?? '—'} bpm · {meta.key ?? '—'}
        </span>
        <span className="Drycell-sub">{data.regions.length} regions</span>
        <Link to="/" className="Drycell-sub">
          ← index
        </Link>
        <span style={{ marginLeft: 'auto' }}>
          <Button
            size="xs"
            variant={editMode ? 'filled' : 'light'}
            leftSection={editMode ? <X size={14} /> : <Pencil size={14} />}
            onClick={() => setEditMode((m) => !m)}
          >
            {editMode ? 'Done' : 'Edit'}
          </Button>
        </span>
      </div>

      {editMode ? (
        <RegionEditor
          id={id}
          drycell={data}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ['drycell', id] })}
        />
      ) : (
        <>
          <Deck id={id} drycell={data} />
          {data.regions.length === 0 && (
            <p className="Drycell-sub">
              No regions yet — hit Edit to add markers, or draft them (next).
            </p>
          )}
        </>
      )}
    </div>
  );
}
