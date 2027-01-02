import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useStore } from 'zustand';
import {
  configureEngine,
  createDeckController,
  engineStore,
  setTransportTempo,
  type DeckController,
} from '../audio/deckController';
import Deck from '../components/Deck';
import Knob from '../components/Knob';
import RatingStars from '../components/RatingStars';
import SelectField from '../components/SelectField';
import TagPills from '../components/TagPills';
import { fetchConfig, fetchDrycell, fetchIndex } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';
import type { CategoryConfig, Drycell } from '../data/types';

interface SlotProps {
  deckId: string;
  index: { id: string; title: string; yml: boolean }[];
  categoryConfig: CategoryConfig;
}

function DeckSlot({ deckId, index, categoryConfig }: SlotProps) {
  const [controller, setController] = useState<DeckController | null>(null);
  const [drycell, setDrycell] = useState<Drycell | null>(null);
  const selectRef = useRef<HTMLInputElement | null>(null);
  const pickSeq = useRef(0); // guards out-of-order fetchDrycell responses

  const deckState = useStore(engineStore, (s) => s.decks[deckId]);
  const visual = deckState?.visual ?? 'idle';
  const level = deckState?.level ?? 1;

  // create the controller once per slot
  useEffect(() => {
    configureEngine({ phrase: categoryConfig.phrase });
    const c = createDeckController({ deckId });
    setController(c);
    return () => {
      c.dispose();
      setController(null);
    };
  }, [deckId, categoryConfig]);

  // Only drycells with metadata (a sidecar with regions) can play correctly.
  const options = index.filter((i) => i.yml).map((i) => ({ value: i.id, label: i.title }));

  function pickDrycell(id: string | null) {
    if (!id || !controller) return;
    const seq = ++pickSeq.current;
    fetchDrycell(id)
      .then((d) => {
        if (pickSeq.current !== seq) return; // a newer pick won
        setDrycell(d);
        controller.dispatch({ type: 'loadDeckDrycell', deckId, d });
      })
      .catch((e) => console.error(e));
  }

  function togglePlay() {
    const v = engineStore.getState().decks[deckId]?.visual ?? 'idle';
    const stop = v === 'playing' || v === 'willPlay';
    controller?.dispatch({ type: stop ? 'untriggerDeck' : 'triggerDeck', deckId });
  }

  const meta = drycell?.drycell;

  return (
    <div className="DeckSlot">
      <div className="DeckSlot-header" onClick={() => selectRef.current?.focus()} role="button" tabIndex={0}>
        <SelectField
          ref={selectRef}
          size="lg"
          className="DeckSlot-header-select"
          aria-label="drycell"
          placeholder="Pick a drycell"
          data={options}
          value={meta ? meta.slug : null}
          onChange={(v) => pickDrycell(v)}
          disabled={visual !== 'idle'}
          searchable
        />
        {meta && (meta.bpm !== null || meta.key !== null) && (
          <span className="DeckSlot-header-meta">
            {[meta.bpm !== null ? `${meta.bpm} bpm` : '', meta.key ?? ''].filter(Boolean).join(' ')}
          </span>
        )}
        {meta && meta.rating > 0 && <RatingStars value={meta.rating} size={12} ariaLabel={`${meta.rating} stars`} />}
        {meta && <TagPills tags={meta.tags} />}
      </div>
      {controller && drycell && (
        <Deck
          key={drycell.drycell.slug}
          id={deckId}
          regions={drycell.regions}
          bpm={drycell.drycell.bpm ?? 120}
          firstBeatSec={drycell.drycell.firstBeatSec ?? 0}
          macros={drycell.macros}
          categoryConfig={categoryConfig}
          controller={controller}
          soloEnabled={false}
          soloing={null}
          transportEnd={
            <Knob
              label="level"
              value={level}
              defaultValue={1}
              onChange={(v) => controller.dispatch({ type: 'setDeckLevel', deckId, level: v })}
            />
          }
          onPlayRegion={() => {}}
          onTogglePlay={togglePlay}
          onSceneChange={(sceneGroupId, scene) =>
            controller.dispatch({ type: 'triggerDeckScene', deckId, sceneGroupId, scene })
          }
          onToggleCategory={(category, on) =>
            controller.dispatch({ type: 'toggleDeckCategory', deckId, category, on })
          }
          onTogglePart={(partName, on) =>
            controller.dispatch({ type: 'toggleDeckPart', deckId, partName, on })
          }
        />
      )}
    </div>
  );
}

export default function TwoDeckPage() {
  usePageTitle('Decks · Drycells');

  const { data: index } = useQuery({ queryKey: ['drycells'], queryFn: fetchIndex });
  const { data: categoryConfig } = useQuery({ queryKey: ['config'], queryFn: fetchConfig });
  const transport = useStore(engineStore, (s) => s.transport);

  if (!index || !categoryConfig) return <p>Loading…</p>;

  const pending = transport.pendingTempo !== null;
  const formatTempo = (b: number) => b.toFixed(1); // always x.y — fixed width, no jumping

  return (
    <div className="TwoDeckPage">
      <div className="TwoDeckPage-tempo">
        <div className="TwoDeckPage-tempo-box">
          <Knob
            label="tempo"
            min={50}
            max={200}
            step={0.5}
            value={transport.pendingTempo ?? transport.tempo}
            unit="bpm"
            mode="value"
            format={formatTempo}
            onChange={(v) => setTransportTempo(v)}
          />
          <span className={`TwoDeckPage-tempo-value${pending ? ' TwoDeckPage-tempo-value--pending' : ''}`}>
            {formatTempo(transport.tempo)} bpm
          </span>
        </div>
      </div>
      <div className="TwoDeckPage-decks">
        <DeckSlot deckId="deck-a" index={index.items} categoryConfig={categoryConfig} />
        <DeckSlot deckId="deck-b" index={index.items} categoryConfig={categoryConfig} />
      </div>
    </div>
  );
}
