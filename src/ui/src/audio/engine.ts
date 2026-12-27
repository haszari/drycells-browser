// Web Audio primitives, fx chains and scene-group helpers.
// The dumb audio engine (audioEngine.ts) and the smart deck controller
// (deckController.ts) build on these. Framework-agnostic.

import type { Drycell, EffectUnit, FxChain, FxEffect, Region } from '../data/types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Map a 0–1 knob value through a segment + range + curve.
// `curve` is continuous -10..+10: 0 linear; negative slow→fast (t^>1);
// positive fast→slow (t^<1). exponent = 10^(-curve/10).
export function mapKnob(
  v: number,
  segment: [number, number] | undefined,
  range: [number, number],
  curve: number
): number {
  const [s0, s1] = segment ?? [0, 1];
  let t = (v - s0) / (s1 - s0);
  t = clamp(t, 0, 1); // off-segment clamps at segment ends
  if (curve !== 0) {
    const exponent = Math.pow(10, -curve / 10);
    t = Math.pow(t, exponent);
  }
  return range[0] + t * (range[1] - range[0]);
}

// Trigger-quantization grid: longest loop body in the drycell, clamped to limits.
// Disabled and one-shot regions are ignored. A control boundary, not a render boundary.
export function phraseBeats(d: Drycell, limits: { min: number; max: number }): number {
  const longest = d.regions.reduce(
    (m, r) => (r.type !== 'oneshot' && !r.disabled ? Math.max(m, r.length) : m),
    0
  );
  return clamp(longest, limits.min, limits.max);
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

// ---- shared AudioContext + decoded-buffer cache ----
let sharedCtx: AudioContext | null = null;
export function getCtx(): AudioContext {
  sharedCtx ??= new AudioContext();
  return sharedCtx;
}

// Test seam: supply a fake AudioContext for headless tests.
export function _setCtxForTesting(ctx: AudioContext): void {
  sharedCtx = ctx;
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

// per-region playback gain: -6 dB so summed loops don't clip
export const REGION_GAIN = Math.pow(10, -6 / 20);
export const FADE_IN_SEC = 0.005; // anti-click at copy start (transient-preserving)
export const STOP_FADE_SEC = 0.015; // immediate stop/dispose ramp
export const STOP_FADE_BEATS = 0.25; // lenient mid-loop stop fade (beats)

export function beatToSec(beats: number, bpm: number, firstBeatSec: number): number {
  return firstBeatSec + beats * (60 / bpm);
}

// Tail-end fade length (de-click the ring-out end). Beats → seconds.
export function tailFadeSec(tailBeats: number, spb: number): number {
  if (tailBeats <= 0) return 0;
  if (tailBeats < 1) return 0.05;
  if (tailBeats <= 4) return tailBeats * spb * 0.15;
  return spb; // one beat
}

// ---- fx ----
export interface FxLive {
  params: Record<string, AudioParam>;
  filterNode?: BiquadFilterNode;
  convolver?: ConvolverNode;
  reverbDecay?: number;
  reverbSize?: number;
}

const FX_KINDS = ['filter', 'delay', 'reverb'] as const;

// Canonical defaults per effect kind — the single source for yml values written
// when enabling a kind in the editor, editor knob fallbacks, and engine node
// construction when a yml param key is missing (partial block).
export const FX_DEFAULTS = {
  filter: { mode: 'lowpass', cutoff: 2000, q: 1 },
  delay: { mix: 0.15, timeBeats: 0.75, feedback: 0.4 },
  reverb: { mix: 0.3, decay: 2.5, size: 0.7 },
} as const;

export type FxKind = (typeof FX_KINDS)[number];

// unit identity = target ("category:<name>")
export function unitTarget(u: EffectUnit): string {
  return `category:${u.category}`;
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

// topology signature of the effect config (rebuild chains only on change)
export function effectsSig(effects: EffectUnit[]): string {
  return effects.map((e) => `${unitTarget(e)}:${Object.keys(unitFx(e)).sort().join(',')}`).join('|');
}

// Build one effect unit's linear chain (filter → delay → reverb), dry/wet per unit.
export function buildUnitChain(
  ctx: AudioContext,
  fx: FxChain,
  bpm: number
): { input: GainNode; output: AudioNode; live: Record<string, FxLive> } {
  const input = ctx.createGain();
  let current: AudioNode = input;
  const live: Record<string, FxLive> = {};

  for (const [kind, p] of Object.entries(fx)) {
    if (kind === 'filter') {
      const d = FX_DEFAULTS.filter;
      const f = ctx.createBiquadFilter();
      f.type = (p.mode as BiquadFilterType) ?? d.mode;
      f.frequency.value = typeof p.cutoff === 'number' ? p.cutoff : d.cutoff;
      f.Q.value = typeof p.q === 'number' ? p.q : d.q;
      current.connect(f);
      current = f;
      live[kind] = { params: { cutoff: f.frequency, q: f.Q }, filterNode: f };
    } else if (kind === 'reverb') {
      const d = FX_DEFAULTS.reverb;
      const wet = ctx.createGain();
      wet.gain.value = typeof p.mix === 'number' ? p.mix : d.mix;
      const convolver = ctx.createConvolver();
      const decay = typeof p.decay === 'number' ? p.decay : d.decay;
      const size = typeof p.size === 'number' ? p.size : d.size;
      convolver.buffer = makeImpulse(ctx, decay, size);
      current.connect(convolver);
      convolver.connect(wet);
      const sum = ctx.createGain();
      current.connect(sum); // dry
      wet.connect(sum); // wet
      current = sum;
      live[kind] = { params: { mix: wet.gain }, convolver, reverbDecay: decay, reverbSize: size };
    } else if (kind === 'delay') {
      const d = FX_DEFAULTS.delay;
      const delay = ctx.createDelay(20); // covers up to 4 bars (16 beats) at slow tempos
      delay.delayTime.value = (typeof p.timeBeats === 'number' ? p.timeBeats : d.timeBeats) * (60 / bpm);
      const fb = ctx.createGain();
      fb.gain.value = typeof p.feedback === 'number' ? p.feedback : d.feedback;
      const wet = ctx.createGain();
      wet.gain.value = typeof p.mix === 'number' ? p.mix : d.mix;
      current.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      const sum = ctx.createGain();
      current.connect(sum); // dry
      wet.connect(sum); // wet
      current = sum;
      live[kind] = { params: { mix: wet.gain, timeBeats: delay.delayTime, feedback: fb.gain } };
    }
    // unknown kinds skipped (lenient)
  }

  return { input, output: current, live };
}

// Write an AudioParam value through automation, never direct `.value =`: once a
// param has automation events, direct writes are ignored (MDN). Cancel events
// at/after `at`, then set the value there. Future tempo-dependent moves add
// ramp variants alongside this single path (e.g. linearRampToValueAtTime).
export function setParamAt(param: AudioParam, value: number, at: number): void {
  try {
    param.cancelScheduledValues(at);
    param.setValueAtTime(value, at);
  } catch {
    param.value = value;
  }
}

// Make-before-break graph swap, retirement half: the replacement branch is
// already built and connected and sources are rewired to it. Ramp the retired
// branch's output gain to silence from `at` over `dur`, then disconnect it
// once the ramp has elapsed (the disconnect is cleanup; the fade is the
// sample-accurate ramp).
export function retireBranch(ctx: AudioContext, out: GainNode, at: number, dur: number): void {
  const g = out.gain;
  g.cancelScheduledValues(at);
  g.setValueAtTime(g.value, at);
  g.linearRampToValueAtTime(0, at + dur);
  const delayMs = (Math.max(0, at - ctx.currentTime) + dur + 0.05) * 1000;
  setTimeout(() => {
    try {
      out.disconnect();
    } catch {
      // already disconnected
    }
  }, delayMs);
}

// Apply one param value to a live chain (regenerate reverb IR only on decay/size change).
export function applyFxParam(
  ctx: AudioContext,
  bpm: number,
  live: FxLive,
  kind: string,
  param: string,
  value: number,
  at: number
): void {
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
      live.convolver.buffer = makeImpulse(ctx, live.reverbDecay ?? 2.5, live.reverbSize ?? 0.7);
    }
    return;
  }
  const ap = live.params[param];
  if (ap) {
    setParamAt(ap, kind === 'delay' && param === 'timeBeats' ? value * (60 / bpm) : value, at);
  }
}

// ---- scene groups ----

// a derived set of categories that share scene values; never authored or serialized.
export interface SceneGroup {
  id: string;
  categories: string[];
  scenes: string[]; // distinct scenes, in file/timeline order
}

export function categoryName(r: Region): string {
  return r.category ?? '~';
}

// Part identity for triggering: regions with the same label are one musical
// part across scenes (one toggle gates all its regions; the scene selection
// picks which region supplies the audio). Unlabeled regions are each a part.
export function partName(r: Region): string {
  return r.label ?? r.id;
}

export function sceneGroups(d: Drycell): SceneGroup[] {  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x);
    if (p === undefined) {
      parent.set(x, x);
      return x;
    }
    if (p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const catsByScene = new Map<string, Set<string>>();
  const scened: Region[] = [];
  for (const r of d.regions) {
    if (!r.scene || r.disabled || r.type === 'oneshot') continue; // ignored regions contribute no scenes
    scened.push(r);
    const cat = categoryName(r);
    find(cat);
    const cats = catsByScene.get(r.scene) ?? new Set<string>();
    cats.add(cat);
    catsByScene.set(r.scene, cats);
  }
  for (const cats of catsByScene.values()) {
    const arr = [...cats];
    for (let i = 1; i < arr.length; i++) union(arr[0], arr[i]);
  }

  const members = new Map<string, Set<string>>();
  for (const cat of parent.keys()) {
    const root = find(cat);
    const set = members.get(root) ?? new Set<string>();
    set.add(cat);
    members.set(root, set);
  }

  const scenesByRoot = new Map<string, string[]>();
  for (const r of scened) {
    const root = find(categoryName(r));
    const scenes = scenesByRoot.get(root) ?? [];
    if (!scenes.includes(r.scene as string)) scenes.push(r.scene as string);
    scenesByRoot.set(root, scenes);
  }

  return [...scenesByRoot.entries()].map(([root, scenes]) => {
    const categories = [...(members.get(root) ?? [])].sort();
    return { id: categories.join('|'), categories, scenes };
  });
}

// group id per category (categories sharing scenes collapse transitively)
export function sceneScopeByCategory(d: Drycell): Map<string, string> {
  const scopeByCat = new Map<string, string>();
  for (const s of sceneGroups(d)) {
    for (const c of s.categories) scopeByCat.set(c, s.id);
  }
  return scopeByCat;
}

// Loops that can sound at all: not one-shots, not disabled.
export function playableLoops(d: Drycell): Region[] {
  return d.regions.filter((r) => r.type !== 'oneshot' && !r.disabled);
}

// Is this region audible under the current scene selection (un-scened = yes)?
export function regionInSelectedScene(
  d: Drycell,
  selectedScenes: Record<string, string>,
  r: Region
): boolean {
  if (!r.scene) return true;
  const key = sceneScopeByCategory(d).get(categoryName(r));
  return key !== undefined && sceneSelection(d, selectedScenes)[key] === r.scene;
}

// selected scene per scene group; falls back to the first scene if unset or stale
export function sceneSelection(d: Drycell, selectedScenes: Record<string, string>): Record<string, string> {
  const sel: Record<string, string> = {};
  for (const s of sceneGroups(d)) {
    const chosen = selectedScenes[s.id];
    sel[s.id] = chosen && s.scenes.includes(chosen) ? chosen : s.scenes[0];
  }
  return sel;
}

// default selection: first scene per scene group (file/timeline order)
export function defaultSelection(d: Drycell): Record<string, string> {
  return sceneSelection(d, {});
}

// Loops to play: un-scened always play; scened regions play when their
// scene group's selected scene matches. Disabled and one-shots are skipped.
export function scenesToPlay(d: Drycell, selectedScenes: Record<string, string>): Region[] {
  const selection = sceneSelection(d, selectedScenes);
  const scopeByCat = sceneScopeByCategory(d);
  const toPlay: Region[] = [];
  for (const r of playableLoops(d)) {
    if (!r.scene) {
      toPlay.push(r);
      continue;
    }
    const groupId = scopeByCat.get(categoryName(r));
    if (groupId !== undefined && selection[groupId] === r.scene) toPlay.push(r);
  }
  return toPlay;
}

// The full trigger filter (deck → category → part, with scene groups in
// between): a region sounds iff it is a playable loop AND its category is
// triggered AND its part is triggered AND (un-scened OR its group's selected
// scene matches). `categories`/`parts` are the triggered (on) sets.
export function regionsToPlay(
  d: Drycell,
  selectedScenes: Record<string, string>,
  categories: Set<string>,
  parts: Set<string>
): Region[] {
  const selection = sceneSelection(d, selectedScenes);
  const scopeByCat = sceneScopeByCategory(d);
  const toPlay: Region[] = [];
  for (const r of playableLoops(d)) {
    const cat = categoryName(r);
    if (!categories.has(cat)) continue;
    if (!parts.has(partName(r))) continue;
    if (!r.scene) {
      toPlay.push(r);
      continue;
    }
    const groupId = scopeByCat.get(cat);
    if (groupId !== undefined && selection[groupId] === r.scene) toPlay.push(r);
  }
  return toPlay;
}
