// Web Audio primitives, scene-group helpers and shared testing seams.
// The dumb audio engine (audioEngine.ts) and the smart deck controller
// (deckController.ts) build on these. Framework-agnostic.

import type { Drycell, Region } from '../data/types';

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
