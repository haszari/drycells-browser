// Dumb audio engine: AudioContext, decoded-buffer cache, and per-deck audio.
// Knows nothing about scenes, phrases, triggers or the drycell model — it plays
// overlapping loop copies at exact times and applies fx params.
//
// Copy-scheduling decisions live in loopScheduler.ts (pure, deterministic);
// this file only applies those decisions to real Web Audio nodes.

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
import {
  advanceCopies,
  stopLoop as planStop,
  isFinished,
  type LoopState,
  type LoopCopy,
} from './loopScheduler';
import { debugLog } from './debug';
import type { EffectUnit, Region } from '../data/types';

interface RegionChain {
  input: GainNode;
  output: AudioNode;
  liveByUnitId: Record<string, Record<string, FxLive>>;
}

interface ActiveLoop {
  region: Region;
  state: LoopState;
  startSec: number; // buffer offset of the loop point
  chain: RegionChain;
  nodes: Map<number, { src: AudioBufferSourceNode; gain: GainNode }>; // keyed by copy start
}

export class DeckAudio {
  private ctx: AudioContext;
  private now: () => number;
  buffer: AudioBuffer | null = null; // public so tests can stub it without decoding
  peaks: Float32Array | null = null;
  private masterGain: GainNode;
  private effects: EffectUnit[] = [];
  private lastEffectsSig: string | null = null;
  private sourceBpm = 120;
  private targetBpm = 120; // target = source means native tempo (no stretch)
  private firstBeatSec = 0;
  private loops = new Map<string, ActiveLoop>(); // regionId → active loop
  private oneShots: AudioBufferSourceNode[] = [];

  constructor(opts?: { now?: () => number; ctx?: AudioContext }) {
    this.ctx = opts?.ctx ?? getCtx();
    this.now = opts?.now ?? (() => this.ctx.currentTime);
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

  setTiming(sourceBpm: number, firstBeatSec: number): void {
    this.sourceBpm = sourceBpm;
    this.targetBpm = sourceBpm; // default: play at the audio's native tempo
    this.firstBeatSec = firstBeatSec;
  }

  // The audio's recorded bpm (buffer offsets + the stretch ratio).
  setSourceTempo(sourceBpm: number): void {
    this.sourceBpm = sourceBpm;
  }

  // The tempo the deck plays at (loop durations + playbackRate).
  setTargetTempo(targetBpm: number): void {
    this.targetBpm = targetBpm;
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
      for (const node of loop.nodes.values()) {
        try {
          node.gain.disconnect();
        } catch {
          // already disconnected
        }
        node.gain.connect(chain.input);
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
      const { input: uIn, output: uOut, live } = buildUnitChain(this.ctx, unitFx(u), this.targetBpm);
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
      if (live) applyFxParam(this.ctx, this.targetBpm, live, kind, param, value);
    }
  }

  // Begin looping a region (overlapping body+tail copies), first copy at `when`.
  startLoop(region: Region, when: number): void {
    if (!this.buffer || this.loops.has(region.id)) return;
    const spb = 60 / this.targetBpm;
    const tailBeats = region.tail ?? 0;
    const chain = this.buildChain(region);
    chain.output.connect(this.masterGain);
    this.loops.set(region.id, {
      region,
      state: {
        nextCopyTime: when,
        bodySec: region.length * spb,
        tailSec: tailBeats * spb,
        tailFadeSec: tailFadeSec(tailBeats, spb),
        stopAt: null,
        copies: [],
      },
      startSec: beatToSec(region.start, this.sourceBpm, this.firstBeatSec),
      chain,
      nodes: new Map(),
    });
    debugLog('startLoop', region.id, 'when', when.toFixed(3));
  }

  // Stop looping at a boundary. Marks `stopAt`; the copy scheduler refuses to
  // schedule at/after it, so nothing needs cancelling. Mid-body copies fade.
  stopLoop(regionId: string, when: number): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    const now = this.now();
    const fadeSec = STOP_FADE_BEATS * (60 / this.targetBpm);
    const fades = planStop(loop.state, when, now, fadeSec);
    for (const f of fades) {
      const node = loop.nodes.get(f.copy.start);
      if (node) this.fadeNode(node.gain, f.from, fadeSec);
    }
    debugLog('stopLoop', regionId, 'when', when.toFixed(3), 'fades', fades.length);
  }

  // Fade all current copies and restart every loop at `when` with the current
  // tempos — used when a tempo change lands at a phrase boundary.
  retempo(when: number): void {
    const now = this.now();
    const fadeSec = STOP_FADE_BEATS * (60 / this.targetBpm);
    const regions = [...this.loops.values()].map((l) => l.region);
    for (const loop of this.loops.values()) {
      for (const node of loop.nodes.values()) this.fadeNode(node.gain, now, fadeSec);
    }
    this.loops.clear();
    for (const region of regions) this.startLoop(region, when);
    debugLog('retempo', 'when', when.toFixed(3), 'regions', regions.length);
  }

  // Stop a loop immediately (cut, no tail) — for edit-mode solo.
  stopLoopImmediate(regionId: string): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    const now = this.now();
    for (const node of loop.nodes.values()) {
      try {
        node.src.stop(now);
      } catch {
        // already stopped
      }
    }
    this.loops.delete(regionId);
  }

  // Stop every active loop and one-shot immediately.
  stopAll(): void {
    for (const id of this.activeRegionIds()) this.stopLoopImmediate(id);
    const now = this.now();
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
    const spb = 60 / this.targetBpm;
    const startSec = beatToSec(region.start, this.sourceBpm, this.firstBeatSec);
    const dur = (region.length + (region.tail ?? 0)) * spb;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(REGION_GAIN, when + FADE_IN_SEC);
    gain.gain.setValueAtTime(REGION_GAIN, when + dur - STOP_FADE_SEC);
    gain.gain.linearRampToValueAtTime(0, when + dur);
    src.connect(gain);
    gain.connect(chain.input);
    src.playbackRate.value = this.targetBpm / this.sourceBpm;
    src.start(when, startSec);
    this.oneShots.push(src);
    src.stop(when + dur + STOP_FADE_SEC);
  }

  // Schedule loop copies up to the lookahead horizon; clean up finished loops.
  tick(now: number, horizon: number): void {
    if (!this.buffer) return;
    for (const loop of this.loops.values()) {
      const scheduled = advanceCopies(loop.state, now, horizon, STOP_FADE_SEC);
      for (const copy of scheduled) this.scheduleCopySource(loop, copy);
    }
    for (const [id, loop] of this.loops) {
      if (isFinished(loop.state)) this.loops.delete(id);
    }
  }

  private scheduleCopySource(loop: ActiveLoop, copy: LoopCopy): void {
    if (!this.buffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    const gain = this.ctx.createGain();
    const when = copy.start;
    const dur = loop.state.bodySec + loop.state.tailSec;

    // fade-in: anti-click at the re-attack (transient-preserving)
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(REGION_GAIN, when + FADE_IN_SEC);

    // A copy scheduled after the stop was marked can still start just below
    // the boundary (advanceCopies allows start < stopAt). If the stop lands
    // in its body, bake the stop fade into its envelope — it must not play on.
    // (Stop in the tail = the deliberate ring-out; no fade, like planned stops.)
    const stopAt = loop.state.stopAt;
    const stopFades =
      stopAt !== null && when < stopAt && stopAt < when + loop.state.bodySec;

    // tail-end fade-out: de-click the ring-out end (only when there is a tail
    // and no stop fade overrides it — its later events would reset the gain)
    if (loop.state.tailFadeSec > 0 && !stopFades) {
      const fadeStart = when + dur - loop.state.tailFadeSec;
      gain.gain.setValueAtTime(REGION_GAIN, fadeStart);
      gain.gain.linearRampToValueAtTime(0, when + dur);
    }

    if (stopFades) {
      const fadeSec = STOP_FADE_BEATS * (60 / this.targetBpm);
      gain.gain.setValueAtTime(REGION_GAIN, stopAt as number);
      gain.gain.linearRampToValueAtTime(0, (stopAt as number) + fadeSec);
    }

    src.connect(gain);
    gain.connect(loop.chain.input);
    src.playbackRate.value = this.targetBpm / this.sourceBpm;
    src.start(when, loop.startSec);
    src.stop(copy.end);
    loop.nodes.set(copy.start, { src, gain });
    debugLog('copy', loop.region.id, 'start', when.toFixed(3), 'end', copy.end.toFixed(3));
  }

  private fadeNode(gain: GainNode, from: number, dur: number): void {
    try {
      gain.gain.cancelScheduledValues(from);
      gain.gain.setValueAtTime(gain.gain.value, from);
      gain.gain.linearRampToValueAtTime(0, from + dur);
    } catch {
      // already stopped
    }
  }

  // Immediate stop on dispose: cut sources and reap the chains via masterGain.
  dispose(): void {
    const now = this.now();
    for (const loop of this.loops.values()) {
      for (const node of loop.nodes.values()) {
        try {
          node.src.stop(now);
        } catch {
          // already stopped
        }
      }
    }
    this.loops.clear();
    this.masterGain.disconnect();
  }
}
