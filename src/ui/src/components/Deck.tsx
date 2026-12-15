import { useEffect, useRef, useState } from 'react';
import { Button, Group, Text } from '@mantine/core';
import { Play, Square } from 'lucide-react';
import { DrycellDeck } from '../audio/engine';
import { audioUrl } from '../data/client';
import type { Drycell, InstrumentName, Region } from '../data/types';
import Knob from './Knob';

export const INSTRUMENT_COLORS: Record<InstrumentName, string> = {
  drums: 'var(--drums)',
  bass: 'var(--bass)',
  lead: 'var(--lead)',
  chords: 'var(--chords)',
  sfx: 'var(--sfx)',
  hit: 'var(--hit)',
  sample: 'var(--sample)',
};

interface DeckProps {
  id: string;
  drycell: Drycell;
}

export default function Deck({ id, drycell }: DeckProps) {
  const deckRef = useRef<DrycellDeck | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const knobRef = useRef<Record<string, number>>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [playing, setPlaying] = useState<'all' | string | null>(null);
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

  // Rebuild fx from static config, then apply perform defaults (perform owns its targets).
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
        draw();
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
      deck.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // rebuild fx + redraw when metadata changes (after save)
  useEffect(() => {
    const deck = deckRef.current;
    if (deck && status === 'ready') {
      deck.stop();
      setPlaying(null);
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

    // waveform peaks
    const peaks = deck.peaks;
    const n = peaks.length;
    const mid = h / 2;
    ctx.fillStyle = 'rgba(59, 54, 40, 0.45)';
    const colW = w / n;
    for (let i = 0; i < n; i++) {
      const amp = peaks[i] * mid * 0.92;
      ctx.fillRect(i * colW, mid - amp, Math.max(1, colW), amp * 2);
    }

    // bar gridlines
    const dur = deck.duration;
    if (dur > 0 && bpm > 0) {
      const spb = 60 / bpm;
      const totalBeats = (dur - firstBeatSec) / spb;
      const nBars = Math.ceil(totalBeats / 4);
      ctx.strokeStyle = 'rgba(59, 54, 40, 0.14)';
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
      deck.playLoops(drycell.regions, bpm, firstBeatSec);
      setPlaying('all');
    }
  }

  function onKnob(id: string, v: number) {
    const next = { ...knobRef.current, [id]: v };
    knobRef.current = next;
    setKnob(next);
    deckRef.current?.setPerform(drycell.perform, next);
  }

  if (status === 'loading') return <p>Decoding…</p>;
  if (status === 'error') return <p>Failed to decode audio.</p>;

  return (
    <div className="Deck">
      <div className="Deck-waveform" style={{ position: 'relative', height: 120 }}>
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
        {duration > 0 &&
          drycell.regions.map((r) => {
            const left = (secOfBeat(r.start) / duration) * 100;
            const width = ((r.length * (60 / bpm)) / duration) * 100;
            const active = playing === r.id;
            return (
              <button
                key={r.id}
                className="Deck-region"
                title={`${r.instrument ?? '?'}${r.label ? ' · ' + r.label : ''} (${r.start}–${r.start + r.length}b)`}
                style={{
                  left: `${left}%`,
                  width: `${Math.max(width, 0.5)}%`,
                  background: r.instrument
                    ? (INSTRUMENT_COLORS[r.instrument] ?? 'var(--muted)')
                    : 'var(--muted)',
                  outline: active ? '2px solid var(--ink)' : 'none',
                }}
                onClick={() => playRegion(r)}
              />
            );
          })}
      </div>

      <Group gap="sm" mt="sm">
        <Button
          size="xs"
          variant={playing ? 'filled' : 'light'}
          leftSection={playing ? <Square size={14} /> : <Play size={14} />}
          onClick={togglePlay}
        >
          {playing ? 'Stop' : 'Play'}
        </Button>
        {playing && (
          <Text size="xs" c="dimmed">
            {playing === 'all' ? 'all loops' : `region: ${playing}`}
          </Text>
        )}
      </Group>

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
