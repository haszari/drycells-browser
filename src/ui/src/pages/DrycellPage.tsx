import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@mantine/core';
import { Pencil, Save, Star } from 'lucide-react';
import { audioUrl, fetchConfig, fetchDrycell, saveDrycell } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';
import { draftRegions, nextOnsetBeat, snapToBar } from '../audio/segment';
import { getCtx } from '../audio/engine';
import { createDeckController, engineStore, type DeckController } from '../audio/deckController';
import Deck from '../components/Deck';
import RegionEditor from '../components/RegionEditor';
import FxEditor from '../components/FxEditor';
import TagField from '../components/TagField';
import type { CategoryName, Drycell, Region } from '../data/types';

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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [soloing, setSoloing] = useState<string | null>(null);
  const [controller, setController] = useState<DeckController | null>(null);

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

  // create the deck controller once per drycell id / config
  useEffect(() => {
    if (!categoryConfig) return;
    const c = createDeckController({ deckId: id, phraseConfig: categoryConfig.phrase });
    setController(c);
    return () => {
      c.dispose();
      setController(null);
    };
  }, [id, categoryConfig]);

  // load (or refresh) the drycell into the deck — audio loads once, metadata applies live
  useEffect(() => {
    if (!controller || !data) return;
    controller.dispatch({
      type: 'loadDeckDrycell',
      deckId: id,
      d: editMode ? { ...data, regions, effects } : data,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, controller, data, editMode, regions, effects]);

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

  if (isLoading || configLoading) return <p>Loading…</p>;
  if (isError || configError || !data || !categoryConfig) return <p>Failed to load drycell.</p>;

  const drycell = data;
  const meta = drycell.drycell;
  const bpm = meta.bpm ?? 120;
  const firstBeatSec = meta.firstBeatSec ?? 0;

  // The deck reflects live edits while in edit mode; persisted only on Save.
  const liveDrycell = editMode ? { ...drycell, regions, effects } : drycell;

  function playRegion(r: Region) {
    if (!controller) return;
    if (soloing === r.id) {
      controller.audio.stopLoop(r.id);
      setSoloing(null);
      return;
    }
    if (soloing) controller.audio.stopLoop(soloing);
    const when = getCtx().currentTime + 0.05;
    if (r.type === 'oneshot') controller.audio.playOnce(r, when);
    else controller.audio.startLoop(r, when);
    setSoloing(r.id);
  }

  function togglePlay() {
    const playing = engineStore.getState().decks[id]?.playing ?? false;
    controller?.dispatch({ type: playing ? 'untriggerDeck' : 'triggerDeck', deckId: id });
  }

  function onSceneChange(sceneGroupId: string, scene: string) {
    controller?.dispatch({ type: 'triggerDeckScene', deckId: id, sceneGroupId, scene });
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

  async function addRegion() {
    setAdding(true);
    try {
      const last = regions[regions.length - 1];
      const lastEnd = regions.reduce((m, r) => Math.max(m, r.start + r.length), 0);
      const fromSec = firstBeatSec + lastEnd * (60 / bpm);
      const onset = await nextOnsetBeat(audioUrl(id), bpm, firstBeatSec, fromSec);
      const start = snapToBar(onset ?? lastEnd);
      setRegions([
        ...regions,
        {
          id: `r${regions.length + 1}`,
          type: 'loop',
          category: last?.category ?? (categoryConfig?.categories[0]?.name as CategoryName | undefined),
          start,
          length: last?.length ?? 16,
        },
      ]);
      setDirty(true);
    } catch (e) {
      console.error(e);
    } finally {
      setAdding(false);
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
              const off = n > rating;
              const preview = hoverRating !== null && n > rating && n <= hoverRating;
              const cls = preview ? ' RatingStar--preview' : off ? ' RatingStar--off' : '';
              return (
                <button
                  key={n}
                  type="button"
                  className={`RatingStar${cls}`}
                  aria-label={`${n} stars`}
                  aria-pressed={n === rating}
                  title={`${n} stars`}
                  onMouseEnter={() => setHoverRating(n)}
                  onClick={() => {
                    setRating(n === rating ? 0 : n);
                    setDirty(true);
                  }}
                >
                  <Star size={14} fill="currentColor" />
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

      {controller && (
        <Deck
          id={id}
          drycell={liveDrycell}
          categoryConfig={categoryConfig}
          controller={controller}
          soloEnabled={editMode}
          soloing={soloing}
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
      )}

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
            onAddRegion={addRegion}
            adding={adding}
            playing={soloing}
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
