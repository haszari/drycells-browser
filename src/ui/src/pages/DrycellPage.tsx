import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@mantine/core';
import { Pencil, Save, Star } from 'lucide-react';
import { audioUrl, fetchConfig, fetchDrycell, saveDrycell } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';
import { draftRegions } from '../audio/segment';
import { defaultSelection, type DrycellDeck } from '../audio/engine';
import Deck from '../components/Deck';
import RegionEditor from '../components/RegionEditor';
import FxEditor from '../components/FxEditor';
import TagField from '../components/TagField';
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
  const [tags, setTags] = useState<string[]>([]);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [selectedScenes, setSelectedScenes] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [playing, setPlaying] = useState<'all' | string | null>(null);
  const deckRef = useRef<DrycellDeck | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycell', id],
    queryFn: () => fetchDrycell(id),
  });
  const { data: categoryConfig, isLoading: configLoading, isError: configError } = useQuery({
    queryKey: ['config'],
    queryFn: fetchConfig,
  });
  usePageTitle(
    data
      ? `${data.drycell.title}${editMode ? ' · edit' : ''} · Drycells`
      : 'Drycells'
  );

  // seed edit state when entering edit mode (once), reset when leaving
  useEffect(() => {
    if (editMode && data && !initialized) {
      setRegions(data.regions.map((r) => ({ ...r })));
      setEffects(structuredClone(data.effects));
      setTags(data.drycell.tags ?? []);
      setRating(data.drycell.rating ?? 0);
      setDirty(false);
      setInitialized(true);
    } else if (!editMode) {
      setInitialized(false);
    }
  }, [editMode, data, initialized]);

  // default scene selection: first scene per scope; keep user's picks for existing scopes
  useEffect(() => {
    if (data) {
      setSelectedScenes((prev) => ({ ...defaultSelection(data), ...prev }));
    }
  }, [data]);

  if (isLoading || configLoading) return <p>Loading…</p>;
  if (isError || configError || !data || !categoryConfig) return <p>Failed to load drycell.</p>;

  const drycell = data;
  const meta = drycell.drycell;
  const bpm = meta.bpm ?? 120;
  const firstBeatSec = meta.firstBeatSec ?? 0;

  // The deck reflects live edits while in edit mode; persisted only on Save.
  const liveDrycell = editMode ? { ...drycell, regions, effects } : drycell;

  function playRegion(r: Region) {
    const deck = deckRef.current;
    if (!deck) return;
    if (playing === r.id) {
      deck.stop();
      setPlaying(null);
      return;
    }
    deck.playRegion(r, bpm, firstBeatSec);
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

  function onSceneChange(scopeKey: string, scene: string) {
    const next = { ...selectedScenes, [scopeKey]: scene };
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
      await saveDrycell(id, {
        ...drycell,
        drycell: { ...drycell.drycell, tags, rating },
        regions,
        effects,
      });
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['drycell', id] });
      queryClient.invalidateQueries({ queryKey: ['drycells'] });
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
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
        <Button
          size="xs"
          variant="subtle"
          className="StateToggle Drycell-edit-btn"
          aria-pressed={editMode}
          aria-label="Edit"
          onClick={() => (editMode ? done() : navigate(`/drycells/${id}/edit`))}
        >
          <Pencil size={14} />
        </Button>
        <span className="Drycell-sub">
          {meta.bpm ?? '—'} bpm {meta.key ?? '—'}
        </span>
        {editMode && (
          <span
            className="Drycell-rating"
            aria-label="rating"
            onMouseLeave={() => setHoverRating(null)}
          >
            {[1, 2, 3, 4, 5].map((n) => {
              const shown = hoverRating ?? rating;
              const filled = n <= shown;
              const preview = hoverRating !== null && n > rating && n <= hoverRating;
              return (
                <button
                  key={n}
                  type="button"
                  className={`RatingStar${preview ? ' RatingStar--preview' : ''}`}
                  aria-label={`${n} stars`}
                  aria-pressed={n === rating}
                  title={`${n} stars`}
                  onMouseEnter={() => setHoverRating(n)}
                  onClick={() => {
                    setRating(n === rating ? 0 : n);
                    setDirty(true);
                  }}
                >
                  <Star size={14} fill={filled ? 'currentColor' : 'none'} />
                </button>
              );
            })}
          </span>
        )}
        {editMode && (
          <span className="Drycell-actions">
            <Button size="xs" variant="subtle" onClick={done}>
              Cancel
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
          </span>
        )}
      </div>

      <Deck
        id={id}
        drycell={liveDrycell}
        categoryConfig={categoryConfig}
        deckRef={deckRef}
        playing={playing}
        soloEnabled={editMode}
        selectedScenes={selectedScenes}
        transportEnd={
          editMode ? (
            <TagField
              value={tags}
              suggestions={categoryConfig.tags}
              onChange={(next) => {
                setTags(next);
                setDirty(true);
              }}
            />
          ) : undefined
        }
        onPlayRegion={playRegion}
        onTogglePlay={togglePlay}
        onSceneChange={onSceneChange}
      />

      {editMode && (
        <>
          <RegionEditor
            categoryConfig={categoryConfig}
            regions={regions}
            onChange={(rs) => {
              setRegions(rs);
              setDirty(true);
            }}
            onGuessRemaining={guessRemaining}
            drafting={drafting}
            playing={playing}
            onPlayRegion={playRegion}
          />
          <FxEditor
            categoryConfig={categoryConfig}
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
        <p className="Drycell-sub">You have unsaved edits.</p>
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
    </div>
  );
}
