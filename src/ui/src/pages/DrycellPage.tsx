import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '@mantine/core';
import { Pencil, Save } from 'lucide-react';
import { audioUrl, fetchConfig, fetchDrycell, saveDrycell } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';
import { nextOnsetBeat, snapToBar } from '../audio/segment';
import { configureEngine, createDeckController, engineStore, setTransportTempo, type DeckController } from '../audio/deckController';
import Deck from '../components/Deck';
import RegionEditor from '../components/RegionEditor';
import FxEditor from '../components/FxEditor';
import MacroEditor from '../components/MacroEditor';
import RatingStars from '../components/RatingStars';
import TagPills from '../components/TagPills';
import TagField from '../components/TagField';
import type { CategoryName, Drycell, Region } from '../data/types';

export default function DrycellPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const editMode = location.pathname.endsWith('/edit');

  const [draft, setDraft] = useState<Drycell | null>(null);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [soloing, setSoloing] = useState<string | null>(null);
  const [lastTouchedTarget, setLastTouchedTarget] = useState<string | null>(null);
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

  // create the deck controller once per drycell id / config / mode: entering or
  // leaving edit is a clean deck (the old controller is disposed, stopping audio)
  useEffect(() => {
    if (!categoryConfig) return;
    configureEngine({ phrase: categoryConfig.phrase });
    const c = createDeckController({ deckId: id });
    setController(c);
    return () => {
      c.dispose();
      setController(null);
    };
  }, [id, categoryConfig, editMode]);

  // load (or refresh) the drycell into the deck — audio loads once, metadata applies live.
  // Macro changes have their own targeted effect below; they do not replay the
  // whole drycell.
  useEffect(() => {
    if (!controller || !data) return;
    setTransportTempo(data.drycell.bpm ?? 120); // single-deck page plays at the drycell's own bpm
    controller.dispatch({
      type: 'loadDeckDrycell',
      deckId: id,
      d: draft ?? data,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    id,
    controller,
    data,
    draft?.drycell.slug,
    draft?.drycell.bpm,
    draft?.drycell.firstBeatSec,
    draft?.effects,
    draft?.regions,
  ]);

  // Macro definition changes are a targeted controller update (default-only
  // changes skip audio work).
  useEffect(() => {
    if (!controller || !draft) return;
    controller.dispatch({ type: 'setDeckMacros', deckId: id, macros: draft.macros });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, controller, draft?.macros]);

  // The draft is the whole working drycell and exists only in edit mode.
  // View mode reads `data` directly — the draft is never a display source.
  useEffect(() => {
    if (editMode && data && !draft) {
      setDraft(structuredClone(data));
      setDirty(false);
    } else if (!editMode && draft) {
      setDraft(null);
    }
  }, [editMode, data, draft]);

  // A fresh controller (mode switch, controller recreate) clears solo state.
  useEffect(() => {
    setSoloing(null);
  }, [editMode, controller]);

  // Last-touched mapping target is an edit-session hint, reset per drycell/mode.
  useEffect(() => {
    setLastTouchedTarget(null);
  }, [id, editMode]);

  if (isLoading || configLoading) return <p>Loading…</p>;
  if (isError || configError || !data || !categoryConfig) return <p>Failed to load drycell.</p>;

  const meta = data.drycell;
  const bpm = meta.bpm ?? 120;
  const firstBeatSec = meta.firstBeatSec ?? 0;

  // The deck reflects the working draft in edit mode; view mode plays the persisted drycell.
  const liveDrycell = draft ?? data;

  function patchDraft(patch: Partial<Pick<Drycell, 'effects' | 'macros'>>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  }

  function commitMacroDefault(slug: string, value: number) {
    setDraft((prev) =>
      prev
        ? { ...prev, macros: prev.macros.map((m) => (m.slug === slug ? { ...m, default: value } : m)) }
        : prev
    );
    setDirty(true);
  }

  function playRegion(r: Region) {
    if (!controller) return;
    if (soloing === r.id) {
      controller.soloStop();
      setSoloing(null);
      return;
    }
    controller.soloStart(r);
    setSoloing(r.id);
  }

  function togglePlay() {
    if (!controller) return;
    const visual = engineStore.getState().decks[id]?.visual ?? 'idle';
    const stop = visual === 'playing' || visual === 'willPlay';
    // Deck Play owns the transport: stop any edit-mode row solo first so the
    // deck and a soloed row can never sound together.
    if (soloing) {
      controller.soloStop();
      setSoloing(null);
    }
    controller.dispatch({ type: stop ? 'untriggerDeck' : 'triggerDeck', deckId: id });
  }

  function onSceneChange(sceneGroupId: string, scene: string) {
    controller?.dispatch({ type: 'triggerDeckScene', deckId: id, sceneGroupId, scene });
  }

  function done() {
    if (dirty) setConfirmDiscard(true);
    else navigate(`/drycells/${id}`);
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      await saveDrycell(id, draft);
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['drycell', id] });
      queryClient.invalidateQueries({ queryKey: ['drycells'] });
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function addRegion() {
    if (!draft) return;
    setAdding(true);
    try {
      const last = draft.regions[draft.regions.length - 1];
      const lastEnd = draft.regions.reduce((m, r) => Math.max(m, r.start + r.length), 0);
      const fromSec = firstBeatSec + lastEnd * (60 / bpm);
      const onset = await nextOnsetBeat(audioUrl(id), bpm, firstBeatSec, fromSec);
      const start = snapToBar(onset ?? lastEnd);
      // new region copies everything from the last row except identity and start
      // (type, category, length, tail, scene, label); first region uses defaults
      const base: Omit<Region, 'id' | 'start'> = last
        ? {
            type: last.type,
            category: last.category,
            length: last.length,
            tail: last.tail,
            scene: last.scene,
            label: last.label,
          }
        : {
            type: 'loop',
            category: categoryConfig?.categories[0]?.name as CategoryName | undefined,
            length: 16,
          };
      const used = new Set(draft.regions.map((r) => r.id));
      let n = draft.regions.length + 1;
      while (used.has(`r${n}`)) n++;
      setDraft({
        ...draft,
        regions: [...draft.regions, { id: `r${n}`, start, ...base }],
      });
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
        {editMode ? (
          <Button
            size="xs"
            variant="subtle"
            className="StateToggle Drycell-edit-btn"
            aria-pressed
            aria-label="Done editing"
            onClick={done}
          >
            <Pencil size={14} />
          </Button>
        ) : (
          <Button
            component={Link}
            to={`/drycells/${id}/edit`}
            size="xs"
            variant="subtle"
            className="StateToggle Drycell-edit-btn"
            aria-pressed={false}
            aria-label="Edit"
          >
            <Pencil size={14} />
          </Button>
        )}
        {(meta.bpm !== null || meta.key !== null) && (
          <span className="Drycell-sub">
            {[meta.bpm !== null ? `${meta.bpm} bpm` : '', meta.key ?? ''].filter(Boolean).join(' ')}
          </span>
        )}
        {editMode && draft ? (
          <RatingStars
            value={draft.drycell.rating}
            onChange={(n) => {
              setDraft({ ...draft, drycell: { ...draft.drycell, rating: n } });
              setDirty(true);
            }}
            hover={hoverRating}
            onHover={setHoverRating}
          />
        ) : (
          meta.rating > 0 && <RatingStars value={meta.rating} ariaLabel={`${meta.rating} stars`} />
        )}
        {editMode && draft ? (
          <TagField
            value={draft.drycell.tags}
            suggestions={categoryConfig.tags}
            onChange={(next) => {
              setDraft({ ...draft, drycell: { ...draft.drycell, tags: next } });
              setDirty(true);
            }}
          />
        ) : (
          <TagPills tags={meta.tags} />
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
          key={liveDrycell.drycell.slug}
          id={id}
          regions={liveDrycell.regions}
          bpm={liveDrycell.drycell.bpm ?? 120}
          firstBeatSec={liveDrycell.drycell.firstBeatSec ?? 0}
          macros={liveDrycell.macros}
          macrosMapped={editMode}
          categoryConfig={categoryConfig}
          controller={controller}
          soloEnabled={editMode}
          soloing={soloing}
          onPlayRegion={playRegion}
          onTogglePlay={togglePlay}
          onSceneChange={onSceneChange}
          onToggleCategory={(category, on) =>
            controller.dispatch({ type: 'toggleDeckCategory', deckId: id, category, on })
          }
          onTogglePart={(partName, on) =>
            controller.dispatch({ type: 'toggleDeckPart', deckId: id, partName, on })
          }
        />
      )}

      {editMode && draft && (
        <>
          <RegionEditor
            categoryConfig={categoryConfig}
            regions={draft.regions}
            onChange={(rs) => {
              setDraft({ ...draft, regions: rs });
              setDirty(true);
            }}
            onAddRegion={addRegion}
            adding={adding}
            playing={soloing}
            onPlayRegion={playRegion}
          />
          <FxEditor
            deckId={id}
            categoryConfig={categoryConfig}
            regions={draft.regions}
            effects={draft.effects}
            macros={draft.macros}
            onChange={(es, ms) =>
              patchDraft({ effects: es, ...(ms ? { macros: ms } : {}) })
            }
            onTouchTarget={setLastTouchedTarget}
            onMoveMacroKnob={(slug, value) =>
              controller?.dispatch({ type: 'moveDeckMacroKnob', deckId: id, slug, value })
            }
            onCommitMacroKnob={commitMacroDefault}
          />
          <MacroEditor
            deckId={id}
            effects={draft.effects}
            macros={draft.macros}
            categoryConfig={categoryConfig}
            lastTouchedTarget={lastTouchedTarget}
            onChange={(ms, es) =>
              patchDraft({ macros: ms, ...(es ? { effects: es } : {}) })
            }
            onMoveKnob={(slug, value) =>
              controller?.dispatch({ type: 'moveDeckMacroKnob', deckId: id, slug, value })
            }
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
