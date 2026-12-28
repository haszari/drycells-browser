import { useEffect, useRef, useState, Fragment } from 'react';
import type { ReactNode } from 'react';
import { Play, Volume2 } from 'lucide-react';
import { useStore } from 'zustand';
import { engineStore, getTransportBeat, type DeckController } from '../audio/deckController';
import type { CategoryConfig, Macro, Region } from '../data/types';
import type { SceneVisual, PartState } from '../audio/deckState';
import { categoryColor } from '../data/categories';
import Knob from './Knob';

// Mix two #rrggbb colours; t=0 → a, t=1 → b.
function mixHex(a: string, b: string, t: number): string {
  const chan = (s: string, o: number) => parseInt(s.slice(o + 1, o + 3), 16);
  const mix = (o: number) => Math.round(chan(a, o) + (chan(b, o) - chan(a, o)) * t);
  return `#${[0, 2, 4].map((o) => mix(o).toString(16).padStart(2, '0')).join('')}`;
}

// Internal config: pulse length in beats (one bar).
// Tempo-synced via the transport beat.
const PULSE_BAR_BEATS = 4;

interface DeckProps {
  id: string;
  regions: Region[];
  bpm: number;
  firstBeatSec: number;
  macros: Macro[];
  showMacros?: boolean;
  categoryConfig: CategoryConfig;
  controller: DeckController;
  soloEnabled: boolean;
  soloing: string | null;
  transportEnd?: ReactNode;
  onPlayRegion: (r: Region) => void;
  onTogglePlay: () => void;
  onSceneChange: (sceneGroupId: string, scene: string) => void;
  onToggleCategory: (category: string, on: boolean) => void;
  onTogglePart: (partName: string, on: boolean) => void;
}

interface DeckWaveformProps {
  regions: Region[];
  bpm: number;
  firstBeatSec: number;
  categoryConfig: CategoryConfig;
  controller: DeckController;
  loaded: boolean;
  soloEnabled: boolean;
  soloing: string | null;
  onPlayRegion: (r: Region) => void;
}

// Waveform canvas + region overlay. Owns the canvas ref/draw/resize effect so
// the canvas redraws only when drawn inputs change.
function DeckWaveform({
  regions,
  bpm,
  firstBeatSec,
  categoryConfig,
  controller,
  loaded,
  soloEnabled,
  soloing,
  onPlayRegion,
}: DeckWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  function secOfBeat(b: number): number {
    return firstBeatSec + b * (60 / bpm);
  }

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
      for (const r of regions) {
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

        // tail: fade the region colour over the ring-out range
        const tailBeats = r.tail ?? 0;
        if (tailBeats > 0) {
          const tailEndSec = secOfBeat(r.start + r.length + tailBeats);
          const t0 = Math.max(0, Math.floor((endSec / dur) * n));
          const t1 = Math.min(n, Math.ceil((tailEndSec / dur) * n));
          if (t1 > t0) drawCols(t0, t1, mixHex(color, '#8b8270', 0.5));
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

  // draw once the audio is decoded; redraw on resize and drawn-input changes
  useEffect(() => {
    if (!loaded) return;
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, regions, bpm, firstBeatSec, categoryConfig, controller]);

  const duration = controller.audio.duration;

  return (
    <div className="Deck-waveform" style={{ position: 'relative', height: 120 }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
      {duration > 0 &&
        regions.map((r) => {
          const left = (secOfBeat(r.start) / duration) * 100;
          const width = ((r.length * (60 / bpm)) / duration) * 100;
          const active = soloing === r.id;
          const tailPct = r.length > 0 ? ((r.tail ?? 0) / r.length) * 100 : 0;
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
              }}
              onClick={() => onPlayRegion(r)}
            >
              <span className="Deck-region-label" style={{ color }}>
                {r.id}
                {soloing === r.id && <Volume2 size={10} />}
              </span>
              {active && (
                <svg
                  className="Deck-region-outline"
                  preserveAspectRatio="none"
                  viewBox={`0 0 ${100 + tailPct} 100`}
                  style={{ width: `${100 + tailPct}%` }}
                >
                  <polygon points={`0,0 ${100},0 ${100 + tailPct},50 ${100},100 0,100`} />
                </svg>
              )}
            </button>
          );
        })}
    </div>
  );
}

interface DeckMacrosProps {
  id: string;
  controller: DeckController;
  macros: Macro[];
}

// Macro knobs for the deck. Owns the local knob positions so a drag rerenders
// only this row, not the rest of the deck.
function DeckMacros({ id, controller, macros }: DeckMacrosProps) {
  const knobRef = useRef<Record<string, number>>({});
  const [knob, setKnob] = useState<Record<string, number>>({});

  // Keep local knob state in step with the macro list: new macros join at their
  // default, removed ones drop, and the performer's live positions are preserved
  // across metadata re-applies.
  useEffect(() => {
    const defaults = Object.fromEntries(macros.map((m) => [m.slug, m.default ?? 0.5]));
    setKnob((prev) => {
      const next: Record<string, number> = {};
      for (const slug of Object.keys(defaults)) {
        next[slug] = prev[slug] !== undefined ? prev[slug] : defaults[slug];
      }
      knobRef.current = next;
      return next;
    });
  }, [macros]);

  function onKnob(slug: string, v: number) {
    const next = { ...knobRef.current, [slug]: v };
    knobRef.current = next;
    setKnob(next);
    controller.dispatch({ type: 'moveDeckMacroKnob', deckId: id, slug, value: v });
  }

  return (
    <div className="Deck-macros">
      {macros.map((m) => (
        <Knob
          key={m.slug}
          label={m.slug}
          value={knob[m.slug] ?? m.default ?? 0.5}
          defaultValue={m.default ?? 0.5}
          format={(v) => String(Math.round(v * 100))}
          unit="%"
          onChange={(v) => onKnob(m.slug, v)}
        />
      ))}
    </div>
  );
}

// State→class mapping shared by scene tags and trigger pills.
function unitCls(visual: SceneVisual, inert: boolean): string {
  let cls = '';
  if (visual === 'playing') cls = ' Deck-unit--active';
  else if (visual === 'willPlay') cls = ' Deck-unit--willPlay';
  else if (visual === 'willStop') cls = ' Deck-unit--willStop';
  else if (visual === 'selected') cls = ' Deck-unit--selected';
  if (inert) cls += ' Deck-unit--inert';
  return cls;
}

const unitOn = (visual: SceneVisual): boolean =>
  visual === 'playing' || visual === 'willPlay' || visual === 'selected';

// Group parts by scene for sub-captions: a part confined to one scene goes
// under that scene's caption; un-scened or multi-scene parts stay uncaptioned.
function sceneSegments(parts: PartState[]): { scene: string | null; parts: PartState[] }[] {
  const segments: { scene: string | null; parts: PartState[] }[] = [];
  for (const p of parts) {
    const segScene = p.scenes.length === 1 ? p.scenes[0] : null;
    let seg = segments.find((s) => s.scene === segScene);
    if (!seg) {
      seg = { scene: segScene, parts: [] };
      segments.push(seg);
    }
    seg.parts.push(p);
  }
  return segments.sort((a, b) => (a.scene === null ? -1 : b.scene === null ? 1 : 0));
}

export default function Deck({
  id,
  regions,
  bpm,
  firstBeatSec,
  macros,
  showMacros = true,
  categoryConfig,
  controller,
  soloEnabled,
  soloing,
  transportEnd,
  onPlayRegion,
  onTogglePlay,
  onSceneChange,
  onToggleCategory,
  onTogglePart,
}: DeckProps) {
  const deckRootRef = useRef<HTMLDivElement | null>(null);

  const deckState = useStore(engineStore, (s) => s.decks[id]);
  const loaded = deckState?.loaded ?? false;
  const deckVisual = deckState?.visual ?? 'idle';
  const sceneGroups = deckState?.sceneGroups ?? [];

  // drive the pulse from the transport beat so every button shares one phase
  useEffect(() => {
    if (deckVisual === 'idle') return;
    let raf = 0;
    const el = deckRootRef.current;
    const loop = () => {
      if (el) {
        const beat = getTransportBeat();
        const phase = (beat % PULSE_BAR_BEATS) / PULSE_BAR_BEATS;
        const level = 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI);
        el.style.setProperty('--pulse-level', level.toFixed(3));
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [deckVisual]);

  // Play sounds only playable loops (not oneshots, not disabled) — nothing to play otherwise
  const canPlay = regions.some((r) => r.type !== 'oneshot' && !r.disabled);

  const playCls = deckVisual === 'playing'
    ? ' Deck-play--lit'
    : deckVisual === 'willPlay'
      ? ' Deck-play--willPlay'
      : deckVisual === 'willStop'
        ? ' Deck-play--willStop'
        : '';

  return (
    <div className="Deck" ref={deckRootRef}>
      <DeckWaveform
        regions={regions}
        bpm={bpm}
        firstBeatSec={firstBeatSec}
        categoryConfig={categoryConfig}
        controller={controller}
        loaded={loaded}
        soloEnabled={soloEnabled}
        soloing={soloing}
        onPlayRegion={onPlayRegion}
      />

      <div className="Deck-transport">
        <button
          type="button"
          className={`Deck-play${playCls}`}
          aria-pressed={deckVisual !== 'idle'}
          disabled={!canPlay}
          onClick={onTogglePlay}
        >
          <Play size={14} />
          Play
        </button>

        <div className="Deck-scene-groups">
          {sceneGroups.map((group) => {
            const label = group.categories.map((c) => (c === '~' ? 'other' : c)).join(', ');
            return (
              <div key={group.id} className="Deck-scene-group">
                {label && <span className="Deck-scene-label">{label}</span>}
                {group.scenes.length === 1 ? (
                  <span className="Deck-scene-single">{group.scenes[0].scene}</span>
                ) : (
                  <span className="Deck-scene-pill">
                  {group.scenes.map((s) => {
                    const on = unitOn(s.visual);
                    return (
                      <button
                        key={s.scene}
                        type="button"
                        className={`Deck-scene-tag${unitCls(s.visual, false)}`}
                        aria-pressed={on}
                        onClick={() => onSceneChange(group.id, s.scene)}
                      >
                        {s.scene}
                      </button>
                    );
                  })}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {(transportEnd || (showMacros && macros.length > 0)) && (
          <div className="Deck-transport-end">
            {showMacros && macros.length > 0 && (
              <DeckMacros id={id} controller={controller} macros={macros} />
            )}
            {transportEnd}
          </div>
        )}
      </div>

      {deckState && deckState.categories.length > 0 && (
        <div className="Deck-triggers">
          {deckState.categories.map((cat) => (
            <div key={cat.name} className="Deck-trigger-row">
              <button
                type="button"
                className={`Deck-trigger-pill${unitCls(cat.visual, cat.inert)}`}
                aria-pressed={unitOn(cat.visual)}
                onClick={() => onToggleCategory(cat.name, !unitOn(cat.visual))}
              >
                {cat.label}
              </button>
              <div className="Deck-trigger-parts">
              {cat.parts.length === 1 ? (
                <button
                  type="button"
                  disabled
                  className={`Deck-trigger-pill${unitCls(cat.parts[0].visual, cat.parts[0].inert)}`}
                >
                  {cat.parts[0].label}
                </button>
              ) : (
                sceneSegments(cat.parts).map((seg) => (
                  <Fragment key={seg.scene ?? 'unscened'}>
                    {seg.scene && <span className="Deck-trigger-scene-label">{seg.scene}</span>}
                    {seg.parts.map((p) =>
                      p.triggerable ? (
                        <button
                          key={p.name}
                          type="button"
                          className={`Deck-trigger-pill${unitCls(p.visual, p.inert)}`}
                          aria-pressed={unitOn(p.visual)}
                          onClick={() => onTogglePart(p.name, !unitOn(p.visual))}
                        >
                          {p.label}
                        </button>
                      ) : (
                        <button
                          key={p.name}
                          type="button"
                          disabled
                          className={`Deck-trigger-pill${unitCls(p.visual, p.inert)}`}
                        >
                          {p.label}
                        </button>
                      )
                    )}
                  </Fragment>
                ))
              )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
