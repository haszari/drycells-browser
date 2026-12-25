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

function fadeNode(gain: GainNode, from: number, dur: number, level: number): void {
  try {
    gain.gain.cancelScheduledValues(from);
    // never read gain.value: a not-yet-started source reads 1 (its intrinsic
    // value), not the envelope level — always set the intended level
    gain.gain.setValueAtTime(level, from);
    gain.gain.linearRampToValueAtTime(0, from + dur);
  } catch {
    // already stopped
  }
}

// One region playing as overlapping copies — the play-loop instance. Owns its
// copy schedule, its envelopes (fade-in, tail-end fade, stop fade) and its
// sources. A stop marks the boundary in the schedule; every copy's envelope is
// decided from its own data at scheduling time, so fades and tail are never
// managed separately.
class PlayingLoop {
  region: Region;
  state: LoopState;
  startSec: number; // buffer offset of the loop point
  chain: RegionChain;
  nodes = new Map<number, { src: AudioBufferSourceNode; gain: GainNode }>(); // keyed by copy start

  constructor(region: Region, state: LoopState, startSec: number, chain: RegionChain) {
    this.region = region;
    this.state = state;
    this.startSec = startSec;
    this.chain = chain;
  }

  // Schedule copies up to the horizon; each copy's full envelope derives from
  // its own data (fade-in, tail-end fade, stop fade).
  scheduleCopies(
    now: number,
    horizon: number,
    ctx: AudioContext,
    buffer: AudioBuffer,
    playbackRate: number,
    stopFadeDur: number
  ): void {
    const scheduled = advanceCopies(this.state, now, horizon, STOP_FADE_SEC);
    for (const copy of scheduled) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      const when = copy.start;
      this.applyPlayEnvelope(gain, copy, now);

      // stop fade — decided when the copy was scheduled (its body spans stopAt)
      if (copy.stopFadeAt !== null) {
        gain.gain.setValueAtTime(REGION_GAIN, copy.stopFadeAt);
        gain.gain.linearRampToValueAtTime(0, copy.stopFadeAt + stopFadeDur);
      }

      src.connect(gain);
      gain.connect(this.chain.input);
      src.playbackRate.value = playbackRate;
      src.start(when, this.startSec);
      src.stop(copy.end);
      this.nodes.set(copy.start, { src, gain });
      debugLog('copy', this.region.id, 'start', when.toFixed(3), 'end', copy.end.toFixed(3));
    }
    // drop sources whose copies have ended (the schedule pruned them)
    const liveStarts = new Set(this.state.copies.map((c) => c.start));
    for (const start of this.nodes.keys()) {
      if (!liveStarts.has(start)) this.nodes.delete(start);
    }
  }

  // Apply the "playing" envelope (fade-in + tail-end fade) to a copy's gain.
  // Used both when scheduling a fresh copy and when resuming a copy whose stop
  // was cancelled. A copy already sounding (start <= now) resumes from `now`
  // instead of re-ramping from its (past) start.
  private applyPlayEnvelope(gain: GainNode, copy: LoopCopy, now: number): void {
    const when = copy.start;
    gain.gain.cancelScheduledValues(now);
    if (when > now) {
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(REGION_GAIN, when + FADE_IN_SEC);
    } else {
      gain.gain.setValueAtTime(REGION_GAIN, now);
    }
    if (this.state.tailFadeSec > 0 && copy.stopFadeAt === null) {
      const end = when + this.state.bodySec + this.state.tailSec;
      const fadeStart = end - this.state.tailFadeSec;
      gain.gain.setValueAtTime(REGION_GAIN, fadeStart);
      gain.gain.linearRampToValueAtTime(0, end);
    }
  }

  // Mark a stop at `when` synchronously (at action time, before the boundary
  // tick): set the schedule boundary and mute any copy already scheduled to
  // start at/after it. Mid-body copies are left for the boundary tick's fade,
  // so a boundary copy can never be scheduled (or start) after a stop request.
  markStopEarly(when: number, now: number): void {
    if (this.state.stopAt === null || when < this.state.stopAt) this.state.stopAt = when;
    for (const c of this.state.copies) {
      if (c.start >= when) {
        const node = this.nodes.get(c.start);
        if (node) fadeNode(node.gain, now, STOP_FADE_SEC, 0);
      }
    }
  }

  // Un-do a pending (future) stop: clear the boundary and restore the playing
  // envelope on copies that were muted or given a stop fade. A stop whose
  // boundary has already passed is committed and left alone.
  resume(now: number): void {
    const boundary = this.state.stopAt;
    if (boundary === null || boundary <= now) return;
    this.state.stopAt = null;
    for (const c of this.state.copies) {
      if (c.start >= boundary || c.stopFadeAt !== null) {
        c.stopFadeAt = null;
        const node = this.nodes.get(c.start);
        if (node) this.applyPlayEnvelope(node.gain, c, now);
      }
    }
  }

  // Mark a stop at the boundary: the schedule refuses copies at/after it, and
  // already-scheduled sources that must not play on fade here (mid-body and
  // at/after-boundary copies; tail copies ring out — lenient stop).
  stop(when: number, now: number, fadeDur: number): void {
    const fades = planStop(this.state, when, now, fadeDur);
    for (const f of fades) {
      const node = this.nodes.get(f.copy.start);
      if (node) fadeNode(node.gain, f.from, fadeDur, f.mute ? 0 : REGION_GAIN);
    }
    debugLog('stopLoop', this.region.id, 'when', when.toFixed(3), 'fades', fades.length);
  }

  // Cut every source now — solo takeover / dispose.
  cut(now: number): void {
    for (const node of this.nodes.values()) {
      try {
        node.src.stop(now);
      } catch {
        // already stopped
      }
    }
    this.nodes.clear();
  }

  finished(): boolean {
    return isFinished(this.state);
  }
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
  private loops = new Map<string, PlayingLoop>(); // regionId → play-loop instance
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
    this.loops.set(
      region.id,
      new PlayingLoop(
        region,
        {
          nextCopyTime: when,
          bodySec: region.length * spb,
          tailSec: tailBeats * spb,
          tailFadeSec: tailFadeSec(tailBeats, spb),
          stopAt: null,
          copies: [],
        },
        beatToSec(region.start, this.sourceBpm, this.firstBeatSec),
        chain
      )
    );
    debugLog('startLoop', region.id, 'when', when.toFixed(3));
  }

  // Stop looping at a boundary — the loop instance owns the fade decision.
  stopLoop(regionId: string, when: number): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    loop.stop(when, this.now(), STOP_FADE_BEATS * (60 / this.targetBpm));
  }

  // Synchronously mark a stop boundary (at action time, before the boundary
  // tick) so no copy at/after `when` is ever scheduled or heard.
  markStop(regionId: string, when: number): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    loop.markStopEarly(when, this.now());
  }

  // Cancel a pending stop and restore the region's playing copies.
  resumeLoop(regionId: string): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    loop.resume(this.now());
  }

  // Fade all current copies and restart every loop at `when` with the current
  // tempos — used when a tempo change lands at a phrase boundary. Scheduled
  // ahead: the fade lands exactly at `when`, the fresh copies start at `when`.
  // Loops already stopping (stopAt set) are never resurrected.
  retempo(when: number): void {
    const fadeSec = STOP_FADE_BEATS * (60 / this.targetBpm);
    const continuing = [...this.loops.values()].filter((l) => l.state.stopAt === null);
    for (const loop of continuing) {
      for (const node of loop.nodes.values()) fadeNode(node.gain, when, fadeSec, REGION_GAIN);
    }
    this.loops.clear();
    for (const loop of continuing) this.startLoop(loop.region, when);
    debugLog('retempo', 'when', when.toFixed(3), 'regions', continuing.length);
  }

  // Stop a loop immediately (cut, no tail) — for edit-mode solo.
  stopLoopImmediate(regionId: string): void {
    const loop = this.loops.get(regionId);
    if (!loop) return;
    loop.cut(this.now());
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

  // Clear the loaded audio: stop everything, drop the buffer and peaks. Used
  // for a full deck reset when a different song is loaded.
  unload(): void {
    this.stopAll();
    this.buffer = null;
    this.peaks = null;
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
    const playbackRate = this.targetBpm / this.sourceBpm;
    const stopFadeDur = STOP_FADE_BEATS * (60 / this.targetBpm);
    for (const loop of this.loops.values()) {
      loop.scheduleCopies(now, horizon, this.ctx, this.buffer, playbackRate, stopFadeDur);
    }
    for (const [id, loop] of this.loops) {
      if (loop.finished()) this.loops.delete(id);
    }
  }

  // Immediate stop on dispose: cut sources and reap the chains via masterGain.
  dispose(): void {
    const now = this.now();
    for (const loop of this.loops.values()) loop.cut(now);
    this.loops.clear();
    this.masterGain.disconnect();
  }
}
