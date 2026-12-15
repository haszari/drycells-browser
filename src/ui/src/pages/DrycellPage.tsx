import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@mantine/core';
import { Pencil, X } from 'lucide-react';
import { audioUrl, fetchDrycell, saveDrycell } from '../data/client';
import { draftRegions } from '../audio/segment';
import type { DrycellDeck } from '../audio/engine';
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
  const [instruments, setInstruments] = useState<Drycell['instruments']>({});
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
      setInstruments(structuredClone(data.instruments));
      setDirty(false);
      setInitialized(true);
    } else if (!editMode) {
      setInitialized(false);
    }
  }, [editMode, data, initialized]);

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycell.</p>;

  const drycell = data;
  const meta = drycell.drycell;
  const bpm = meta.bpm ?? 120;
  const firstBeatSec = meta.firstBeatSec ?? 0;

  // The deck reflects live edits while in edit mode; persisted only on Save.
  const liveDrycell = editMode ? { ...drycell, regions, instruments } : drycell;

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
      const loops = editMode ? regions : drycell.regions;
      deck.playLoops(loops, bpm, firstBeatSec);
      setPlaying('all');
    }
  }

  function done() {
    if (dirty) setConfirmDiscard(true);
    else navigate(`/drycells/${id}`);
  }

  async function save() {
    setSaving(true);
    try {
      await saveDrycell(id, { ...drycell, regions, instruments });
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
      setRegions(drafts.map((d, i) => ({ id: `r${i + 1}`, start: d.start, length: d.length, type: d.type })));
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
        onPlayRegion={playRegion}
        onTogglePlay={togglePlay}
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
            saving={saving}
            drafting={drafting}
            dirty={dirty}
            playing={playing}
            onPlayRegion={playRegion}
          />
          <h3 className="Section-heading">Instruments / FX</h3>
          <FxEditor
            regions={regions}
            instruments={instruments}
            onChange={(ins) => {
              setInstruments(ins);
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
