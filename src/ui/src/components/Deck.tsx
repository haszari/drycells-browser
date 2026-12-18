import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { Button, Group } from '@mantine/core';
import { Play, Volume2 } from 'lucide-react';
import { DrycellDeck, sceneScopes, sceneSelection } from '../audio/engine';
import { audioUrl } from '../data/client';
import type { CategoryName, Drycell, Region } from '../data/types';
import Knob from './Knob';

export const CATEGORY_COLORS: Record<CategoryName, string> = {
  drums: 'var(--drums)',
  bass: 'var(--bass)',
  lead: 'var(--lead)',
  chords: 'var(--chords)',
  sfx: 'var(--sfx)',
  hit: 'var(--hit)',
  sample: 'var(--sample)',
};

// resolve a CSS var (e.g. 'var(--bass)') to its hex for canvas use
function resolveVarColor(cssVar: string): string {
  const m = cssVar.match(/var\(\s*(--[\w-]+)\s*\)/);
  if (!m) return cssVar;
  const v = getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim();
  return v || '#8b8270';
}

interface DeckProps {
  id: string;
  drycell: Drycell;
  deckRef: MutableRefObject<DrycellDeck | null>;
  playing: 'all' | string | null;
  soloEnabled: boolean;
  selectedScenes: Record<string, string>;
  onPlayRegion: (r: Region) => void;
  onTogglePlay: () => void;
  onSceneChange: (scopeKey: string, scene: string) => void;
}

export default function Deck({
  id,
  drycell,
  deckRef,
  playing,
  soloEnabled,
  selectedScenes,
  onPlayRegion,
  onTogglePlay,
  onSceneChange,
}: DeckProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const knobRef = useRef<Record<string, number>>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [knob, setKnob] = useState<Record<string, number>>(() => {
    const init = Object.fromEntries(drycell.perform.map((p) => [p.id, p.default ?? 0.5]));
    knobRef.current = init;
    return init;
  });

  const bpm = drycell.drycell.bpm ?? 120;
  const firstBeatSec = drycell.drycell.firstBeatSec ?? 0;

  function secOfBeat(b: number): number {
    return firstBeatSec + b * (60 / bpm);
  }

  // Rebuild fx (topology-aware) + apply perform defaults. Never stops playback.
  function applyAndSync(deck: DrycellDeck, d: Drycell) {
    deck.applyDrycell(d);
    const base = { ...knobRef.current };
    for (const p of d.perform) {
      if (base[p.id] == null) base[p.id] = p.default ?? 0.5;
    }
    knobRef.current = base;
    deck.setPerform(d.perform, base);
  }

  // load audio once per drycell
  useEffect(() => {
    let cancelled = false;
    const deck = new DrycellDeck();
    deckRef.current = deck;
    setStatus('loading');
    deck
      .load(audioUrl(id))
      .then(() => {
        if (cancelled) return;
        applyAndSync(deck, drycell);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
      deck.dispose();
      deckRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // draw once the canvas is actually mounted (status flips to ready); redraw on resize
  useEffect(() => {
    if (status !== 'ready') return;
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  // live-apply fx + redraw when metadata changes (edit mode) — no stop
  useEffect(() => {
    const deck = deckRef.current;
    if (deck && status === 'ready') {
      applyAndSync(deck, drycell);
      draw();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drycell]);

  function draw() {
    const canvas = canvasRef.current;
    const deck = deckRef.current;
    if (!canvas || !deck?.peaks) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.max(1, w * dpr);
    canvas.height = Math.max(1, h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const peaks = deck.peaks;
    const n = peaks.length;
    const mid = h / 2;
    const colW = w / n;
    const dur = deck.duration;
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
            ? resolveVarColor(CATEGORY_COLORS[r.category])
            : '#8b8270';
        drawCols(c0, c1, color);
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

  const duration = deckRef.current?.duration ?? 0;

  function onKnob(id: string, v: number) {
    const next = { ...knobRef.current, [id]: v };
    knobRef.current = next;
    setKnob(next);
    deckRef.current?.setPerform(drycell.perform, next);
  }

  if (status === 'loading') return <p>Decoding…</p>;
  if (status === 'error') return <p>Failed to decode audio.</p>;

  const scopes = sceneScopes(drycell);
  const selection = sceneSelection(drycell, selectedScenes);

  return (
    <div className="Deck">
      <div className="Deck-waveform" style={{ position: 'relative', height: 120 }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
        {duration > 0 &&
          drycell.regions.map((r) => {
            const left = (secOfBeat(r.start) / duration) * 100;
            const width = ((r.length * (60 / bpm)) / duration) * 100;
            const active = playing === r.id;
            const color = r.disabled
              ? 'var(--ink)'
              : r.category
                ? CATEGORY_COLORS[r.category]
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
                  {playing === r.id && <Volume2 size={10} />}
                </span>
              </button>
            );
          })}
      </div>

      <div className="Deck-transport">
        <Button
          size="xs"
          variant="subtle"
          className="StateToggle"
          aria-pressed={!!playing}
          leftSection={<Play size={14} />}
          onClick={onTogglePlay}
        >
          Play
        </Button>

        <div className="Deck-scene-groups">
          {scopes.map((scope) => {
            const selected = selection[scope.key];
            const label = scope.categories.filter((c) => c !== '~').join(', ');
            return (
              <div key={scope.key} className="Deck-scene-group">
                {scopes.length > 1 && label && <span className="Deck-scene-label">{label}</span>}
                <span className="Deck-scene-pill">
                  {scope.scenes.map((s) => {
                    const active = selected === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        className={`Deck-scene-tag${active ? ' Deck-scene-tag--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => onSceneChange(scope.key, s)}
                      >
                        {s}
                      </button>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </div>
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
