import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NumberInput, Select, Slider } from '@mantine/core';
import { useStore } from 'zustand';
import {
  configureEngine,
  createDeckController,
  engineStore,
  setTransportTempo,
  type DeckController,
} from '../audio/deckController';
import Deck from '../components/Deck';
import { fetchConfig, fetchDrycell, fetchIndex } from '../data/client';
import type { CategoryConfig, Drycell } from '../data/types';

interface SlotProps {
  deckId: string;
  index: { id: string; title: string }[];
  categoryConfig: CategoryConfig;
}

function DeckSlot({ deckId, index, categoryConfig }: SlotProps) {
  const [controller, setController] = useState<DeckController | null>(null);
  const [drycell, setDrycell] = useState<Drycell | null>(null);

  const deckState = useStore(engineStore, (s) => s.decks[deckId]);
  const visual = deckState?.visual ?? 'idle';
  const sourceTempo = deckState?.sourceTempo ?? 120;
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

  function pickDrycell(id: string | null) {
    if (!id || !controller) return;
    fetchDrycell(id)
      .then((d) => {
        setDrycell(d);
        controller.dispatch({ type: 'loadDeckDrycell', deckId, d });
      })
      .catch((e) => console.error(e));
  }

  function togglePlay() {
    const v = engineStore.getState().decks[deckId]?.visual ?? 'idle';
    const stop = v === 'playing' || v === 'armed';
    controller?.dispatch({ type: stop ? 'untriggerDeck' : 'triggerDeck', deckId });
  }

  return (
    <div className="DeckSlot">
      <Select
        size="xs"
        aria-label="drycell"
        placeholder="Pick a drycell"
        data={index.map((i) => ({ value: i.id, label: i.title }))}
        value={drycell ? drycell.drycell.slug : null}
        onChange={(v) => pickDrycell(v)}
        disabled={visual !== 'idle'}
        searchable
      />
      {controller && drycell && (
        <Deck
          id={deckId}
          drycell={drycell}
          categoryConfig={categoryConfig}
          controller={controller}
          soloEnabled={false}
          soloing={null}
          transportEnd={
            <div className="DeckSlot-controls">
              <NumberInput
                size="xs"
                aria-label="source tempo"
                label="bpm"
                value={sourceTempo}
                min={50}
                max={200}
                onChange={(v) =>
                  typeof v === 'number' && controller.dispatch({ type: 'setDeckSourceTempo', deckId, bpm: v })
                }
              />
              <Slider
                size="xs"
                aria-label="level"
                value={level * 100}
                onChange={(v) => controller.dispatch({ type: 'setDeckLevel', deckId, level: v / 100 })}
              />
            </div>
          }
          onPlayRegion={() => {}}
          onTogglePlay={togglePlay}
          onSceneChange={(sceneGroupId, scene) =>
            controller.dispatch({ type: 'triggerDeckScene', deckId, sceneGroupId, scene })
          }
        />
      )}
    </div>
  );
}

export default function TwoDeckPage() {
  const { data: index } = useQuery({ queryKey: ['drycells'], queryFn: fetchIndex });
  const { data: categoryConfig } = useQuery({ queryKey: ['config'], queryFn: fetchConfig });
  const transport = useStore(engineStore, (s) => s.transport);

  if (!index || !categoryConfig) return <p>Loading…</p>;

  return (
    <div className="TwoDeckPage">
      <div className="TwoDeckPage-tempo">
        <span>Global tempo</span>
        <NumberInput
          size="xs"
          aria-label="global tempo"
          value={transport.tempo}
          min={50}
          max={200}
          onChange={(v) => typeof v === 'number' && setTransportTempo(v)}
        />
        <span>bpm</span>
      </div>
      <div className="TwoDeckPage-decks">
        <DeckSlot deckId="deck-a" index={index.items} categoryConfig={categoryConfig} />
        <DeckSlot deckId="deck-b" index={index.items} categoryConfig={categoryConfig} />
      </div>
    </div>
  );
}
