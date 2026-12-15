// Web Audio deck engine — decode a drycell, loop regions through
// per-target effect units, apply song-level perform macros, and gate
// playback by per-group scene selection.
// Framework-agnostic; wrapped by Deck.
//
// Effect units are independent multi-effects boxes targeted at an instrument
// or a channel. Each region builds its chain fresh at play time from the
// units targeting its instrument then its channel. Param edits update the
// playing chains live.

import type { Drycell, EffectUnit, FxChain, FxEffect, PerformParam, Region } from '../data/types';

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
    let last = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, Math.max(decay, 0.3));
      const noise = Math.random() * 2 - 1;
      last = last + 0.25 * (noise - last); // one-pole lowpass → darker, smoother tail
      data[i] = last * env;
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

// Shared AudioContext + decoded-buffer cache.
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

// per-region playback gain: -12 dB so summed loops don't clip
const REGION_GAIN = Math.pow(10, -12 / 20);
const FADE_SEC = 0.015; // click-free start/stop ramp

interface FxLive {
  params: Record<string, AudioParam>;
  filterNode?: BiquadFilterNode;
  convolver?: ConvolverNode;
  reverbDecay?: number;
  reverbSize?: number;
}

interface SourceInfo {
  node: AudioBufferSourceNode;
  gain: GainNode;
  region: Region;
  chainInput: AudioNode | null; // first chain node (null = straight to destination)
  chainOutput: AudioNode | null; // last chain node
  liveByUnitId: Record<string, Record<string, FxLive>>;
}

// group of a region's channel (missing → default group)
export function channelGroup(d: Drycell, channel: string): string {
  return d.channels[channel]?.group ?? 'default';
}

export interface SceneGroup {
  group: string;
  scenes: string[]; // distinct scenes, in file/timeline order
}

// groups + their scenes, derived from regions (D22)
export function sceneGroups(d: Drycell): SceneGroup[] {
  const groups = new Map<string, string[]>();
  for (const r of d.regions) {
    if (!r.scene) continue;
    const group = channelGroup(d, r.channel ?? '');
    const scenes = groups.get(group) ?? [];
    if (!scenes.includes(r.scene)) scenes.push(r.scene);
    groups.set(group, scenes);
  }
  return [...groups.entries()].map(([group, scenes]) => ({ group, scenes }));
}

// default selection: first scene per group (file/timeline order)
export function defaultSelection(d: Drycell): Record<string, string> {
  const sel: Record<string, string> = {};
  for (const g of sceneGroups(d)) sel[g.group] = g.scenes[0];
  return sel;
}

const FX_KINDS = ['filter', 'delay', 'reverb'] as const;

// unit identity = target ("instrument:<name>" | "channel:<name>")
export function unitTarget(u: EffectUnit): string {
  return u.instrument ? `instrument:${u.instrument}` : `channel:${u.channel}`;
}

// the unit's effect kinds as a chain map (direct keys, no fx nesting)
export function unitFx(u: EffectUnit): FxChain {
  const fx: FxChain = {};
  for (const k of FX_KINDS) {
    const v = (u as Record<string, unknown>)[k];
    if (v && typeof v === 'object') fx[k] = v as FxEffect;
  }
  return fx;
}

// topology signature of the effect config
function effectsSig(d: Drycell): string {
  return d.effects
    .map((e) => `${unitTarget(e)}:${Object.keys(unitFx(e)).sort().join(',')}`)
    .join('|');
}

export class DrycellDeck {
  ctx: AudioContext;
  buffer: AudioBuffer | null = null;
  peaks: Float32Array | null = null;
  private sources: SourceInfo[] = [];
  private effects: EffectUnit[] = [];
  private lastEffectsSig: string | null = null;
  private masterGain: GainNode;
  private bpm = 120;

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

  dispose(): void {
    this.stop();
    this.masterGain.disconnect(); // reap all chains at once
  }

  beatToSec(beats: number, bpm: number, firstBeatSec: number): number {
    return firstBeatSec + beats * (60 / bpm);
  }

  // ---- fx ----

  // Update config; rebuild playing chains on topology change (add/remove/target),
  // and apply param values live.
  applyDrycell(d: Drycell): void {
    this.bpm = d.drycell.bpm ?? 120;
    this.effects = d.effects ?? [];
    const sig = effectsSig(d);
    if (sig !== this.lastEffectsSig) {
      this.lastEffectsSig = sig;
      this.rebuildPlayingChains();
    }
    this.applyParams(d);
  }

  // Rebuild the chains of currently-playing sources from the new effect config.
  private rebuildPlayingChains(): void {
    for (const s of this.sources) {
      try {
        s.gain.disconnect();
        s.chainOutput?.disconnect();
        s.chainInput?.disconnect();
      } catch {
        // already disconnected
      }
      const units = this.resolveUnits(s.region);
      const liveByUnitId: Record<string, Record<string, FxLive>> = {};
      let chainInput: AudioNode | null = null;
      let chainOutput: AudioNode | null = null;
      let current: AudioNode = s.gain;
      for (const u of units) {
        const { input, output, live } = this.buildUnitChain(unitFx(u), this.bpm);
        current.connect(input);
        current = output;
        if (!chainInput) chainInput = input;
        chainOutput = output;
        liveByUnitId[unitTarget(u)] = live;
      }
      current.connect(this.masterGain);
      s.chainInput = chainInput;
      s.chainOutput = chainOutput;
      s.liveByUnitId = liveByUnitId;
    }
  }

  private resolveUnits(r: Region): EffectUnit[] {
    const instrumentUnits = this.effects.filter((e) => e.instrument && e.instrument === r.instrument);
    const channelUnits = this.effects.filter((e) => e.channel && e.channel === r.channel);
    return [...instrumentUnits, ...channelUnits]; // instrument first, then channel (list order)
  }

  private buildUnitChain(
    fx: FxChain,
    bpm: number
  ): { input: GainNode; output: AudioNode; live: Record<string, FxLive> } {
    const input = this.ctx.createGain();
    let current: AudioNode = input;
    const live: Record<string, FxLive> = {};

    for (const [kind, p] of Object.entries(fx)) {
      if (kind === 'filter') {
        const f = this.ctx.createBiquadFilter();
        f.type = (p.mode as BiquadFilterType) ?? 'lowpass';
        if (typeof p.cutoff === 'number') f.frequency.value = p.cutoff;
        if (typeof p.q === 'number') f.Q.value = p.q;
        current.connect(f);
        current = f;
        live[kind] = { params: { cutoff: f.frequency, q: f.Q }, filterNode: f };
      } else if (kind === 'reverb') {
        const wet = this.ctx.createGain();
        wet.gain.value = typeof p.mix === 'number' ? p.mix : 0;
        const convolver = this.ctx.createConvolver();
        const decay = typeof p.decay === 'number' ? p.decay : 2.5;
        const size = typeof p.size === 'number' ? p.size : 0.7;
        convolver.buffer = makeImpulse(this.ctx, decay, size);
        current.connect(convolver);
        convolver.connect(wet);
        const sum = this.ctx.createGain();
        current.connect(sum); // dry
        wet.connect(sum); // wet
        current = sum;
        live[kind] = { params: { mix: wet.gain }, convolver, reverbDecay: decay, reverbSize: size };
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
        live[kind] = {
          params: { mix: wet.gain, timeBeats: delay.delayTime, feedback: fb.gain },
        };
      }
      // unknown kinds skipped (lenient)
    }

    return { input, output: current, live };
  }

  private applyFxParam(live: FxLive, kind: string, param: string, value: number): void {
    if (kind === 'filter' && param === 'mode') {
      if (live.filterNode) live.filterNode.type = (value as unknown as BiquadFilterType) ?? 'lowpass';
      return;
    }
    if (kind === 'reverb' && (param === 'decay' || param === 'size')) {
      const prev = param === 'decay' ? live.reverbDecay : live.reverbSize;
      if (prev === value) return; // unchanged — avoid needless IR regen
      if (param === 'decay') live.reverbDecay = value;
      else live.reverbSize = value;
      if (live.convolver) {
        live.convolver.buffer = makeImpulse(this.ctx, live.reverbDecay ?? 2.5, live.reverbSize ?? 0.7);
      }
      return;
    }
    const ap = live.params[param];
    if (ap) {
      ap.value = kind === 'delay' && param === 'timeBeats' ? value * (60 / this.bpm) : value;
    }
  }

  private setFxParamByTarget(target: string, kind: string, param: string, value: number): void {
    for (const s of this.sources) {
      const live = s.liveByUnitId[target]?.[kind];
      if (live) this.applyFxParam(live, kind, param, value);
    }
  }

  private applyParams(d: Drycell): void {
    for (const u of d.effects) {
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

  // Apply perform macro knob values to the mapped fx params.
  // target = <unit-target>.<kind>.<param>, e.g. instrument:drums.reverb.mix
  setPerform(perform: PerformParam[], knob: Record<string, number>): void {
    for (const p of perform) {
      const v = knob[p.id] ?? p.default ?? 0.5;
      for (const m of p.map) {
        const parts = m.target.split('.');
        const target = parts[0];
        const kind = parts[1];
        const param = parts.slice(2).join('.');
        const value = mapKnob(v, m.segment, m.range, m.curve);
        this.setFxParamByTarget(target, kind, param, value);
      }
    }
  }

  // ---- playback ----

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
    const gain = this.ctx.createGain();
    const t0 = when || this.ctx.currentTime;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(REGION_GAIN, t0 + FADE_SEC);

    const units = this.resolveUnits(r);
    const liveByUnitId: Record<string, Record<string, FxLive>> = {};
    let chainInput: AudioNode | null = null;
    let chainOutput: AudioNode | null = null;
    let current: AudioNode = gain;
    for (const u of units) {
      const { input, output, live } = this.buildUnitChain(unitFx(u), bpm);
      current.connect(input);
      current = output;
      if (!chainInput) chainInput = input;
      chainOutput = output;
      liveByUnitId[unitTarget(u)] = live;
    }

    src.connect(gain);
    current.connect(this.masterGain);
    src.start(when, startSec);
    this.sources.push({ node: src, gain, region: r, chainInput, chainOutput, liveByUnitId });
  }

  // Solo one region (loop or one-shot) — for auditioning a single part.
  playRegion(r: Region, bpm: number, firstBeatSec: number): void {
    this.stop();
    this.startRegion(r, bpm, firstBeatSec, 0);
  }

  // Play the loops selected by per-group scenes, looped and in phase.
  playLoops(d: Drycell, selectedScenes: Record<string, string>, bpm: number, firstBeatSec: number): void {
    this.stop();
    const loops = d.regions.filter((r) => r.type !== 'oneshot' && !r.disabled);
    const groupOf = (r: Region): string => channelGroup(d, r.channel ?? '');

    const toPlay: Region[] = [];
    const assigned = new Set<string>();

    for (const r of loops) {
      if (!r.scene) continue;
      const channel = r.channel ?? r.id;
      if (assigned.has(channel)) continue;
      if (selectedScenes[groupOf(r)] === r.scene) {
        toPlay.push(r);
        assigned.add(channel);
      }
    }
    for (const r of loops) {
      if (r.scene) continue;
      const channel = r.channel ?? r.id;
      if (assigned.has(channel)) continue;
      toPlay.push(r);
      assigned.add(channel);
    }

    const when = this.ctx.currentTime + 0.05;
    for (const r of toPlay) this.startRegion(r, bpm, firstBeatSec, when);
  }

  stop(): void {
    const now = this.ctx.currentTime;
    const fading = this.sources;
    this.sources = [];
    for (const s of fading) {
      try {
        s.gain.gain.cancelScheduledValues(now);
        s.gain.gain.setValueAtTime(s.gain.gain.value, now);
        s.gain.gain.linearRampToValueAtTime(0, now + FADE_SEC);
        s.node.stop(now + FADE_SEC + 0.02);
      } catch {
        // already stopped
      }
    }
    // cut the dry input (source + gain) after the fade
    setTimeout(() => {
      for (const s of fading) {
        try {
          s.node.disconnect();
          s.gain.disconnect();
        } catch {
          // already disconnected
        }
      }
    }, (FADE_SEC + 0.05) * 1000);
  }
}
