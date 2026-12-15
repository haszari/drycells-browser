import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@mantine/core';
import { Pencil, X } from 'lucide-react';
import { audioUrl, fetchDrycell, saveDrycell } from '../data/client';
import { draftRegions } from '../audio/segment';
import { defaultSelection, type DrycellDeck } from '../audio/engine';
import Deck from '../components/Deck';
import RegionEditor from '../components/RegionEditor';
import FxEditor from '../components/FxEditor';
import type { Drycell, Region } from '../data/types';

export default function DrycellPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const editMode = location.pathname.endsWith('/edit');

  const [initialized, setInitialized] = useState(false);
  const [regions, setRegions] = useState<Region[]>([]);
  const [effects, setEffects] = useState<Drycell['effects']>([]);
  const [selectedScenes, setSelectedScenes] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDraft, setConfirmDraft] = useState(false);
  const [playing, setPlaying] = useState<'all' | string | null>(null);
  const deckRef = useRef<DrycellDeck | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycell', id],
    queryFn: () => fetchDrycell(id),
  });

  // seed edit state when entering edit mode (once), reset when leaving
  useEffect(() => {
    if (editMode && data && !initialized) {
      setRegions(data.regions.map((r) => ({ ...r })));
      setEffects(structuredClone(data.effects));
      setDirty(false);
      setInitialized(true);
    } else if (!editMode) {
      setInitialized(false);
    }
  }, [editMode, data, initialized]);

  // default scene selection: first scene per group; keep user's picks for existing groups
  useEffect(() => {
    if (data) {
      setSelectedScenes((prev) => ({ ...defaultSelection(data), ...prev }));
    }
  }, [data]);

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycell.</p>;

  const drycell = data;
  const meta = drycell.drycell;
  const bpm = meta.bpm ?? 120;
  const firstBeatSec = meta.firstBeatSec ?? 0;

  // The deck reflects live edits while in edit mode; persisted only on Save.
  const liveDrycell = editMode ? { ...drycell, regions, effects } : drycell;

  function playRegion(r: Region) {
    deckRef.current?.playRegion(r, bpm, firstBeatSec);
    setPlaying(r.id);
  }

  function togglePlay() {
    const deck = deckRef.current;
    if (!deck) return;
    if (playing) {
      deck.stop();
      setPlaying(null);
    } else {
      deck.playLoops(liveDrycell, selectedScenes, bpm, firstBeatSec);
      setPlaying('all');
    }
  }

  function onSceneChange(group: string, scene: string) {
    const next = { ...selectedScenes, [group]: scene };
    setSelectedScenes(next);
    const deck = deckRef.current;
    if (deck && playing) {
      deck.playLoops(liveDrycell, next, bpm, firstBeatSec);
    }
  }

  function done() {
    if (dirty) setConfirmDiscard(true);
    else navigate(`/drycells/${id}`);
  }

  async function save() {
    setSaving(true);
    try {
      await saveDrycell(id, { ...drycell, regions, effects });
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['drycell', id] });
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function draft() {
    setDrafting(true);
    try {
      const drafts = await draftRegions(audioUrl(id), bpm, firstBeatSec);
      setRegions(drafts.map((d, i) => ({ id: `r${i + 1}`, start: d.start, length: d.length, type: d.type, disabled: true })));
      setDirty(true);
    } catch (e) {
      console.error(e);
    } finally {
      setDrafting(false);
    }
  }

  async function guessRemaining() {
    setDrafting(true);
    try {
      const lastEnd = regions.reduce((m, r) => Math.max(m, r.start + r.length), 0);
      const fromSec = firstBeatSec + lastEnd * (60 / bpm);
      const drafts = await draftRegions(audioUrl(id), bpm, firstBeatSec, undefined, fromSec);
      const base = regions.length;
      setRegions([
        ...regions,
        ...drafts.map((d, i) => ({ id: `r${base + i + 1}`, start: d.start, length: d.length, type: d.type, disabled: true })),
      ]);
      setDirty(true);
    } catch (e) {
      console.error(e);
    } finally {
      setDrafting(false);
    }
  }

  return (
    <div>
      <div className="Drycell-meta">
        <span className="Drycell-title">{meta.title}</span>
        <span className="Drycell-sub">
          {meta.bpm ?? '—'} bpm · {meta.key ?? '—'}
        </span>
        <span className="Drycell-sub">{editMode ? regions.length : drycell.regions.length} regions</span>
        <span style={{ marginLeft: 'auto' }}>
          <Button
            size="xs"
            variant={editMode ? 'filled' : 'subtle'}
            leftSection={editMode ? <X size={14} /> : <Pencil size={14} />}
            onClick={() => (editMode ? done() : navigate(`/drycells/${id}/edit`))}
          >
            {editMode ? 'Done' : 'Edit'}
          </Button>
        </span>
      </div>

      <Deck
        id={id}
        drycell={liveDrycell}
        deckRef={deckRef}
        playing={playing}
        selectedScenes={selectedScenes}
        onPlayRegion={playRegion}
        onTogglePlay={togglePlay}
        onSceneChange={onSceneChange}
      />

      {editMode && (
        <>
          <RegionEditor
            regions={regions}
            onChange={(rs) => {
              setRegions(rs);
              setDirty(true);
            }}
            onSave={save}
            onDraft={() => (regions.length ? setConfirmDraft(true) : draft())}
            onGuessRemaining={guessRemaining}
            saving={saving}
            drafting={drafting}
            dirty={dirty}
            playing={playing}
            onPlayRegion={playRegion}
          />
          <h3 className="Section-heading">Effects</h3>
          <FxEditor
            regions={regions}
            effects={effects}
            onChange={(es) => {
              setEffects(es);
              setDirty(true);
            }}
          />
        </>
      )}

      <Modal
        opened={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes?"
        centered
        size="sm"
      >
        <p className="Drycell-sub">You have unsaved region edits.</p>
        <div className="Modal-actions">
          <Button
            size="xs"
            variant="filled"
            onClick={() => {
              setConfirmDiscard(false);
              navigate(`/drycells/${id}`);
            }}
          >
            Discard
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setConfirmDiscard(false)}>
            Keep editing
          </Button>
        </div>
      </Modal>

      <Modal
        opened={confirmDraft}
        onClose={() => setConfirmDraft(false)}
        title="Replace regions?"
        centered
        size="sm"
      >
        <p className="Drycell-sub">Draft markers will replace the existing {regions.length} regions.</p>
        <div className="Modal-actions">
          <Button
            size="xs"
            variant="filled"
            onClick={() => {
              setConfirmDraft(false);
              draft();
            }}
          >
            Replace
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setConfirmDraft(false)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  );
}
