// Web Audio deck engine — decode a drycell, loop regions through
// per-instrument fx chains, apply song-level perform macros.
// Framework-agnostic; wrapped by useDeck / Deck.

import type {
  Drycell,
  FxChain,
  InstrumentName,
  PerformParam,
  Region,
} from '../data/types';

export interface ParamHandle {
  // key = "<kind>.<param>", e.g. "filter.cutoff"
  [kindParam: string]: AudioParam;
}

export interface FxParamHandles {
  [instrument: string]: ParamHandle;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Map a 0–1 knob value through a segment + range + curve (D7).
export function mapKnob(
  v: number,
  segment: [number, number] | undefined,
  range: [number, number],
  curve: PerformParam['map'][number]['curve']
): number {
  const [s0, s1] = segment ?? [0, 1];
  let t = (v - s0) / (s1 - s0);
  t = clamp(t, 0, 1); // off-segment clamps at segment ends
  if (curve === 'exp') t = t * t;
  else if (curve === 'log') t = Math.sqrt(t);
  else if (curve === 'invert') t = 1 - t;
  return range[0] + t * (range[1] - range[0]);
}

function makeImpulse(ctx: AudioContext, decay: number, size: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const seconds = clamp(decay * size + 0.5, 0.5, 8);
  const length = Math.floor(rate * seconds);
  const ir = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c);
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, Math.max(decay, 0.3));
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return ir;
}

export function computePeaks(buffer: AudioBuffer, columns: number): Float32Array {
  const data = buffer.getChannelData(0);
  const peaks = new Float32Array(columns);
  const step = Math.max(1, Math.floor(data.length / columns));
  for (let c = 0; c < columns; c++) {
    let max = 0;
    const start = c * step;
    const end = Math.min(start + step, data.length);
    for (let i = start; i < end; i++) {
      const a = Math.abs(data[i]);
      if (a > max) max = a;
    }
    peaks[c] = max;
  }
  return peaks;
}

// Shared AudioContext + decoded-buffer cache: avoids re-decoding large
// WAVs on StrictMode double-mount and keeps a single audio context alive.
let sharedCtx: AudioContext | null = null;
function getCtx(): AudioContext {
  sharedCtx ??= new AudioContext();
  return sharedCtx;
}

const bufferCache = new Map<string, AudioBuffer>();

export async function decodeBuffer(url: string): Promise<AudioBuffer> {
  const ctx = getCtx();
  let buf = bufferCache.get(url);
  if (!buf) {
    const res = await fetch(url);
    const arrayBuffer = await res.arrayBuffer();
    buf = await ctx.decodeAudioData(arrayBuffer);
    bufferCache.set(url, buf);
  }
  return buf;
}

export class DrycellDeck {
  ctx: AudioContext;
  buffer: AudioBuffer | null = null;
  peaks: Float32Array | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private instrumentInputs: Partial<Record<InstrumentName, GainNode>> = {};
  private paramHandles: FxParamHandles = {};

  constructor() {
    this.ctx = getCtx();
  }

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  async load(url: string): Promise<void> {
    this.buffer = await decodeBuffer(url);
    this.peaks = computePeaks(this.buffer, 2000);
  }

  dispose(): void {
    this.stop();
    for (const input of Object.values(this.instrumentInputs)) {
      input.disconnect();
    }
    this.instrumentInputs = {};
    this.paramHandles = {};
  }
  // Build (or rebuild) the per-instrument fx chains from metadata.
  applyDrycell(d: Drycell): void {
    // disconnect old inputs
    for (const input of Object.values(this.instrumentInputs)) {
      input.disconnect();
    }
    this.instrumentInputs = {};
    this.paramHandles = {};

    for (const [name, inst] of Object.entries(d.instruments)) {
      if (!inst) continue;
      const { input, handles } = this.buildChain(inst.fx, d.drycell.bpm ?? 120);
      this.instrumentInputs[name as InstrumentName] = input;
      this.paramHandles[name] = handles;
    }
  }

  private buildChain(fx: FxChain, bpm: number): { input: GainNode; handles: ParamHandle } {
    const input = this.ctx.createGain();
    let current: AudioNode = input;
    const handles: ParamHandle = {};

    for (const [kind, p] of Object.entries(fx)) {
      if (kind === 'filter') {
        const f = this.ctx.createBiquadFilter();
        f.type = (p.mode as BiquadFilterType) ?? 'lowpass';
        if (typeof p.cutoff === 'number') f.frequency.value = p.cutoff;
        if (typeof p.q === 'number') f.Q.value = p.q;
        current.connect(f);
        current = f;
        handles['filter.cutoff'] = f.frequency;
        handles['filter.q'] = f.Q;
      } else if (kind === 'reverb') {
        const wet = this.ctx.createGain();
        wet.gain.value = typeof p.mix === 'number' ? p.mix : 0;
        const convolver = this.ctx.createConvolver();
        convolver.buffer = makeImpulse(
          this.ctx,
          typeof p.decay === 'number' ? p.decay : 2.5,
          typeof p.size === 'number' ? p.size : 0.7
        );
        current.connect(convolver);
        convolver.connect(wet);
        const sum = this.ctx.createGain();
        current.connect(sum); // dry
        wet.connect(sum); // wet
        current = sum;
        handles['reverb.mix'] = wet.gain;
      } else if (kind === 'delay') {
        const delay = this.ctx.createDelay(5);
        delay.delayTime.value =
          (typeof p.timeBeats === 'number' ? p.timeBeats : 0.5) * (60 / bpm);
        const fb = this.ctx.createGain();
        fb.gain.value = typeof p.feedback === 'number' ? p.feedback : 0.3;
        const wet = this.ctx.createGain();
        wet.gain.value = typeof p.mix === 'number' ? p.mix : 0;
        current.connect(delay);
        delay.connect(fb);
        fb.connect(delay);
        delay.connect(wet);
        const sum = this.ctx.createGain();
        current.connect(sum); // dry
        wet.connect(sum); // wet
        current = sum;
        handles['delay.mix'] = wet.gain;
        handles['delay.timeBeats'] = delay.delayTime;
        handles['delay.feedback'] = fb.gain;
      }
      // unknown kinds are skipped (lenient)
    }

    current.connect(this.ctx.destination);

    return { input, handles };
  }

  beatToSec(beats: number, bpm: number, firstBeatSec: number): number {
    return firstBeatSec + beats * (60 / bpm);
  }

  private startRegion(r: Region, bpm: number, firstBeatSec: number, when: number): void {
    if (!this.buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    const startSec = this.beatToSec(r.start, bpm, firstBeatSec);
    const endSec = this.beatToSec(r.start + r.length, bpm, firstBeatSec);
    if (r.type !== 'oneshot') {
      src.loop = true;
      src.loopStart = Math.max(0, startSec);
      src.loopEnd = Math.min(this.buffer.duration, endSec);
    } else {
      src.loop = false;
    }
    const input =
      (r.instrument && this.instrumentInputs[r.instrument]) ?? this.ctx.destination;
    src.connect(input);
    src.start(when, startSec);
    this.sources.push(src);
  }

  // Solo one region (loop) — for testing a single part.
  playRegion(r: Region, bpm: number, firstBeatSec: number): void {
    this.stop();
    this.startRegion(r, bpm, firstBeatSec, 0);
  }

  // Play all loop regions in the default scene, looped and in phase.
  playLoops(regions: Region[], bpm: number, firstBeatSec: number): void {
    this.stop();
    const loops = regions.filter((r) => r.type !== 'oneshot');
    const when = this.ctx.currentTime + 0.05;
    for (const r of loops) this.startRegion(r, bpm, firstBeatSec, when);
  }

  stop(): void {
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
      src.disconnect();
    }
    this.sources = [];
  }

  // Apply perform macro knob values to the mapped fx params.
  setPerform(perform: PerformParam[], knob: Record<string, number>): void {
    for (const p of perform) {
      const v = knob[p.id] ?? p.default ?? 0.5;
      for (const m of p.map) {
        const parts = m.target.split('.');
        // target = instrument.fx.<kind>.<param>
        const instrument = parts[0];
        const kindParam = parts.slice(2).join('.');
        const handle = this.paramHandles[instrument]?.[kindParam];
        if (!handle) continue;
        handle.value = mapKnob(v, m.segment, m.range, m.curve);
      }
    }
  }
}
