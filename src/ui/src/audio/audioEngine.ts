// Dumb audio engine: AudioContext, decoded-buffer cache, and per-deck audio.
// Knows nothing about scenes, phrases, triggers or the drycell model — it plays
// overlapping loop copies at exact times and applies fx params.

import {
  getCtx,
  decodeBuffer,
  computePeaks,
  REGION_GAIN,
  FADE_IN_SEC,
  STOP_FADE_SEC,
  STOP_FADE_BEATS,
  beatToSec,
  tailFadeSec,
  buildUnitChain,
  applyFxParam,
  unitTarget,
  unitFx,
  effectsSig,
  type FxLive,
} from './engine';
import type { EffectUnit, Region } from '../data/types';

interface RegionChain {
  input: GainNode;
  output: AudioNode;
  liveByUnitId: Record<string, Record<string, FxLive>>;
}

interface Copy {
  src: AudioBufferSourceNode;
  gain: GainNode;
  start: number; // AudioContext sec this copy starts
  end: number; // AudioContext sec this copy stops
}

interface ActiveLoop {
  region: Region;
  nextCopyTime: number; // AudioContext sec of the next copy start
  startSec: number; // buffer offset of the loop point
  bodySec: number;
  tailSec: number;
  tailFadeSec: number;
  chain: RegionChain;
  copies: Copy[];
}

export class DeckAudio {
  private ctx: AudioContext;
  private buffer: AudioBuffer | null = null;
  peaks: Float32Array | null = null;
  private masterGain: GainNode;
  private effects: EffectUnit[] = [];
  private lastEffectsSig: string | null = null;
  private bpm = 120;
  private firstBeatSec = 0;
  private loops = new Map<string, ActiveLoop>(); // regionId → active loop
  private oneShots: AudioBufferSourceNode[] = [];

  constructor() {
    this.ctx = getCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);
  }

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  async load(url: string): Promise<void> {
    this.buffer = await decodeBuffer(url);
    this.peaks = computePeaks(this.buffer, 2000);
  }

  setTiming(bpm: number, firstBeatSec: number): void {
    this.bpm = bpm;
    this.firstBeatSec = firstBeatSec;
  }

  setLevel(value: number): void {
    this.masterGain.gain.value = value;
  }

  activeRegionIds(): string[] {
    return [...this.loops.keys()];
  }

  // Apply effect config: rebuild chains on topology change, then apply static params.
  applyFx(effects: EffectUnit[]): void {
    this.effects = effects ?? [];
    const sig = effectsSig(this.effects);
    if (sig !== this.lastEffectsSig) {
      this.lastEffectsSig = sig;
      this.rebuildChains();
    }
    this.applyStaticParams();
  }

  private rebuildChains(): void {
    for (const loop of this.loops.values()) {
      const chain = this.buildChain(loop.region);
      for (const c of loop.copies) {
        try {
          c.gain.disconnect();
        } catch {
          // already disconnected
        }
        c.gain.connect(chain.input);
      }
      try {
        loop.chain.output.disconnect();
      } catch {
        // already disconnected
      }
      chain.output.connect(this.masterGain);
      loop.chain = chain;
    }
  }

  private buildChain(region: Region): RegionChain {
    const units = this.effects.filter((e) => e.category && e.category === region.category);
    const input = this.ctx.createGain();
    let current: AudioNode = input;
    const liveByUnitId: Record<string, Record<string, FxLive>> = {};
    for (const u of units) {
      const { input: uIn, output: uOut, live } = buildUnitChain(this.ctx, unitFx(u), this.bpm);
      current.connect(uIn);
      current = uOut;
      liveByUnitId[unitTarget(u)] = live;
    }
    return { input, output: current, liveByUnitId };
  }

  private applyStaticParams(): void {
    for (const u of this.effects) {
      const target = unitTarget(u);
      for (const [kind, p] of Object.entries(unitFx(u))) {
        for (const [param, value] of Object.entries(p)) {
          if (typeof value === 'number') this.setFxParamByTarget(target, kind, param, value);
          else if (kind === 'filter' && param === 'mode') {
            this.setFxParamByTarget(target, kind, param, value as unknown as number);
          }
        }
      }
    }
  }

  setFxParamByTarget(target: string, kind: string, param: string, value: number): void {
    for (const loop of this.loops.values()) {
      const live = loop.chain.liveByUnitId[target]?.[kind];
      if (live) applyFxParam(this.ctx, this.bpm, live, kind, param, value);
    }
  }

  // Begin looping a region (overlapping body+tail copies), first copy at `when`.
  startLoop(region: Region, when: number): void {
    if (!this.buffer || this.loops.has(region.id)) return;
    const spb = 60 / this.bpm;
    const tailBeats = region.tail ?? 0;
    const chain = this.buildChain(region);
    chain.output.connect(this.masterGain);
    this.loops.set(region.id, {
      region,
      nextCopyTime: when,
      startSec: beatToSec(region.start, this.bpm, this.firstBeatSec),
      bodySec: region.length * spb,
      tailSec: tailBeats * spb,
      tailFadeSec: tailFadeSec(tailBeats, spb),
      chain,
      copies: [],
    });
  }

  // Stop looping at a boundary: cancel copies at/after `when`; cut a mid-body
  // copy with a lenient fade; let a copy already in its tail ring out.
  stopLoop(regionId: string, when: number): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    const now = this.ctx.currentTime;
    const fadeSec = STOP_FADE_BEATS * (60 / this.bpm);
    for (const c of loop.copies) {
      if (c.start >= when) {
        if (c.start <= now) {
          // already started: fade out now (no abrupt cut)
          this.fadeCopy(c, now, fadeSec);
        } else {
          // not started yet: prevent it from starting
          try {
            c.src.stop(now);
          } catch {
            // already stopped
          }
        }
      } else if (when < c.start + loop.bodySec) {
        // mid-body: fade out starting at the boundary (lookahead-safe)
        this.fadeCopy(c, Math.max(when, now), fadeSec);
      }
      // else: in tail — let it ring out
    }
    this.loops.delete(regionId);
  }

  private fadeCopy(c: Copy, from: number, dur: number): void {
    try {
      c.gain.gain.cancelScheduledValues(from);
      c.gain.gain.setValueAtTime(c.gain.gain.value, from);
      c.gain.gain.linearRampToValueAtTime(0, from + dur);
    } catch {
      // already stopped
    }
  }

  // Stop a loop immediately (cut, no tail) — for edit-mode solo.
  stopLoopImmediate(regionId: string): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    const now = this.ctx.currentTime;
    for (const c of loop.copies) {
      try {
        c.src.stop(now);
      } catch {
        // already stopped
      }
    }
    this.loops.delete(regionId);
  }

  // Stop every active loop and one-shot immediately.
  stopAll(): void {
    for (const id of this.activeRegionIds()) this.stopLoopImmediate(id);
    const now = this.ctx.currentTime;
    for (const src of this.oneShots) {
      try {
        src.stop(now);
      } catch {
        // already stopped
      }
    }
    this.oneShots = [];
  }

  // Play a region once (solo audition of a one-shot), through its fx chain.
  playOnce(region: Region, when: number): void {
    if (!this.buffer) return;
    const chain = this.buildChain(region);
    chain.output.connect(this.masterGain);
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    const gain = this.ctx.createGain();
    const spb = 60 / this.bpm;
    const startSec = beatToSec(region.start, this.bpm, this.firstBeatSec);
    const dur = (region.length + (region.tail ?? 0)) * spb;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(REGION_GAIN, when + FADE_IN_SEC);
    gain.gain.setValueAtTime(REGION_GAIN, when + dur - STOP_FADE_SEC);
    gain.gain.linearRampToValueAtTime(0, when + dur);
    src.connect(gain);
    gain.connect(chain.input);
    src.start(when, startSec);
    this.oneShots.push(src);
    src.stop(when + dur + STOP_FADE_SEC);
  }

  // Schedule loop copies up to the lookahead horizon.
  tick(now: number, horizon: number): void {
    if (!this.buffer) return;
    for (const loop of this.loops.values()) {
      // drop finished copies so the array doesn't grow unbounded
      loop.copies = loop.copies.filter((c) => c.end > now);
      while (loop.nextCopyTime < now + horizon) {
        this.scheduleCopy(loop, loop.nextCopyTime);
        loop.nextCopyTime += loop.bodySec;
      }
    }
  }

  private scheduleCopy(loop: ActiveLoop, when: number): void {
    if (!this.buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    const gain = this.ctx.createGain();
    const dur = loop.bodySec + loop.tailSec;

    // fade-in: anti-click at the re-attack (transient-preserving)
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(REGION_GAIN, when + FADE_IN_SEC);

    // tail-end fade-out: de-click the ring-out end (only when there is a tail)
    if (loop.tailFadeSec > 0) {
      const fadeStart = when + dur - loop.tailFadeSec;
      gain.gain.setValueAtTime(REGION_GAIN, fadeStart);
      gain.gain.linearRampToValueAtTime(0, when + dur);
    }

    const end = when + dur + (loop.tailFadeSec > 0 ? STOP_FADE_SEC : 0);
    src.connect(gain);
    gain.connect(loop.chain.input);
    src.start(when, loop.startSec);
    src.stop(end);
    loop.copies.push({ src, gain, start: when, end });
  }

  // Immediate stop on dispose: cut sources and reap the chains via masterGain.
  dispose(): void {
    const now = this.ctx.currentTime;
    for (const loop of this.loops.values()) {
      for (const c of loop.copies) {
        try {
          c.src.stop(now);
        } catch {
          // already stopped
        }
      }
    }
    this.loops.clear();
    this.masterGain.disconnect();
  }
}
