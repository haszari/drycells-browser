import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@mantine/core';
import { Play, Volume2 } from 'lucide-react';
import { useStore } from 'zustand';
import { engineStore, type DeckController } from '../audio/deckController';
import type { CategoryConfig, Drycell, Region } from '../data/types';
import { categoryColor } from '../data/categories';
import Knob from './Knob';

interface DeckProps {
  id: string;
  drycell: Drycell;
  categoryConfig: CategoryConfig;
  controller: DeckController;
  soloEnabled: boolean;
  soloing: string | null;
  transportEnd?: ReactNode;
  onPlayRegion: (r: Region) => void;
  onTogglePlay: () => void;
  onSceneChange: (sceneGroupId: string, scene: string) => void;
}

export default function Deck({
  id,
  drycell,
  categoryConfig,
  controller,
  soloEnabled,
  soloing,
  transportEnd,
  onPlayRegion,
  onTogglePlay,
  onSceneChange,
}: DeckProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const knobRef = useRef<Record<string, number>>({});
  const [knob, setKnob] = useState<Record<string, number>>(() => {
    const init = Object.fromEntries(drycell.perform.map((p) => [p.id, p.default ?? 0.5]));
    knobRef.current = init;
    return init;
  });

  const deckState = useStore(engineStore, (s) => s.decks[id]);
  const loaded = deckState?.loaded ?? false;
  const deckTriggered = deckState?.triggered ?? false;
  const deckPlaying = deckState?.playing ?? false;
  const sceneGroups = deckState?.sceneGroups ?? [];
  const deckActive = deckTriggered || deckPlaying;

  const bpm = drycell.drycell.bpm ?? 120;
  const firstBeatSec = drycell.drycell.firstBeatSec ?? 0;

  function secOfBeat(b: number): number {
    return firstBeatSec + b * (60 / bpm);
  }

  // draw once the audio is decoded; redraw on resize and on drycell edits
  useEffect(() => {
    if (!loaded) return;
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, drycell]);

  function draw() {
    const canvas = canvasRef.current;
    const audio = controller.audio;
    if (!canvas || !audio.peaks) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.max(1, w * dpr);
    canvas.height = Math.max(1, h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const peaks = audio.peaks;
    const n = peaks.length;
    const mid = h / 2;
    const colW = w / n;
    const dur = audio.duration;
    const spb = 60 / bpm;

    const drawCols = (c0: number, c1: number, color: string) => {
      ctx.fillStyle = color;
      for (let i = c0; i < c1; i++) {
        const amp = peaks[i] * mid * 0.92;
        ctx.fillRect(i * colW, mid - amp, Math.max(1, colW), amp * 2);
      }
    };

    // base: gaps (muted)
    drawCols(0, n, '#8b8270');

    // colour: waveform per region
    if (dur > 0) {
      for (const r of drycell.regions) {
        const startSec = secOfBeat(r.start);
        const endSec = secOfBeat(r.start + r.length);
        const c0 = Math.max(0, Math.floor((startSec / dur) * n));
        const c1 = Math.min(n, Math.ceil((endSec / dur) * n));
        if (c1 <= c0) continue;
        const color = r.disabled
          ? '#b0aca2'
          : r.category
            ? (categoryColor(categoryConfig, r.category) ?? '#8b8270')
            : '#8b8270';
        drawCols(c0, c1, color);

        // tail: a triangle extending past the loop point
        const tailBeats = r.tail ?? 0;
        if (tailBeats > 0) {
          const tailEndSec = secOfBeat(r.start + r.length + tailBeats);
          const x0 = (endSec / dur) * w;
          const x1 = Math.min(w, (tailEndSec / dur) * w);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x1, mid);
          ctx.lineTo(x0, h);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // bar gridlines (over)
    if (dur > 0 && bpm > 0) {
      const totalBeats = (dur - firstBeatSec) / spb;
      const nBars = Math.ceil(totalBeats / 4);
      ctx.strokeStyle = '#d8d2c0';
      ctx.lineWidth = 1;
      for (let b = 0; b <= nBars; b++) {
        const x = ((firstBeatSec + b * 4 * spb) / dur) * w;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    }
  }

  const duration = controller.audio.duration;

  function onKnob(knobId: string, v: number) {
    const next = { ...knobRef.current, [knobId]: v };
    knobRef.current = next;
    setKnob(next);
    controller.dispatch({ type: 'moveDeckMacroKnob', deckId: id, knobId, value: v });
  }

  const playLit = deckPlaying;
  const playArmed = deckTriggered && !deckPlaying;
  const playStopping = !deckTriggered && deckPlaying;
  const playCls = playArmed ? ' StateToggle--armed' : playStopping ? ' StateToggle--stopping' : '';

  return (
    <div className="Deck">
      <div className="Deck-waveform" style={{ position: 'relative', height: 120 }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
        {duration > 0 &&
          drycell.regions.map((r) => {
            const left = (secOfBeat(r.start) / duration) * 100;
            const width = ((r.length * (60 / bpm)) / duration) * 100;
            const active = soloing === r.id;
            const color = r.disabled
              ? 'var(--ink)'
              : r.category
                ? (categoryColor(categoryConfig, r.category) ?? 'var(--muted)')
                : 'var(--muted)';
            return (
              <button
                key={r.id}
                className={`Deck-region${soloEnabled ? '' : ' Deck-region--static'}`}
                disabled={!soloEnabled}
                title={`${r.category ?? '?'}${r.label ? ' · ' + r.label : ''} (${r.start}–${r.start + r.length}b)${r.disabled ? ' · disabled' : ''}`}
                style={{
                  left: `${left}%`,
                  width: `${Math.max(width, 0.5)}%`,
                  outline: active ? '2px solid var(--ink)' : 'none',
                }}
                onClick={() => onPlayRegion(r)}
              >
                <span className="Deck-region-label" style={{ color }}>
                  {r.id}
                  {soloing === r.id && <Volume2 size={10} />}
                </span>
              </button>
            );
          })}
      </div>

      <div className="Deck-transport">
        <Button
          size="xs"
          variant="subtle"
          className={`StateToggle${playCls}`}
          aria-pressed={playLit || playArmed || playStopping}
          leftSection={<Play size={14} />}
          onClick={onTogglePlay}
        >
          Play
        </Button>

        <div className="Deck-scene-groups">
          {sceneGroups.map((group) => {
            const label = group.categories.filter((c) => c !== '~').join(', ');
            return (
              <div key={group.id} className="Deck-scene-group">
                {sceneGroups.length > 1 && label && <span className="Deck-scene-label">{label}</span>}
                <span className="Deck-scene-pill">
                  {group.scenes.map((s) => {
                    const selected = s.triggered;
                    const playing = s.playing;
                    // pulsation only while the deck is active; on a stopped deck the
                    // selected scene is a plain accent (radio look), not a pulse
                    const accent = playing || (!deckActive && selected);
                    const armed = deckActive && selected && !playing;
                    const stopping = deckActive && !selected && playing;
                    const cls = accent
                      ? ' Deck-scene-tag--active'
                      : armed
                        ? ' Deck-scene-tag--armed'
                        : stopping
                          ? ' Deck-scene-tag--stopping'
                          : '';
                    return (
                      <button
                        key={s.scene}
                        type="button"
                        className={`Deck-scene-tag${cls}`}
                        aria-pressed={selected}
                        onClick={() => onSceneChange(group.id, s.scene)}
                      >
                        {s.scene}
                      </button>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </div>

        {transportEnd && <div className="Deck-transport-end">{transportEnd}</div>}
      </div>

      {drycell.perform.length > 0 && (
        <div className="Deck-perform">
          {drycell.perform.map((p) => (
            <Knob
              key={p.id}
              label={p.name}
              value={knob[p.id] ?? p.default ?? 0.5}
              defaultValue={p.default ?? 0.5}
              onChange={(v) => onKnob(p.id, v)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
