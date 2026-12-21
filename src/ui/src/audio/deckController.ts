// Smart deck controller: owns the drycell, scene groups, phrase and the
// triggered/playing state machine. Drives the dumb DeckAudio and publishes the
// observable engine store. Framework-agnostic.

import { createStore } from 'zustand/vanilla';
import { DeckAudio } from './audioEngine';
import { getCtx, phraseBeats, sceneGroups, scenesToPlay, sceneSelection, mapKnob, regionsToPlay, playableLoops, regionInSelectedScene, categoryKey, partKey } from './engine';
import { nowBeat, beatToTime, nextBoundary, type Transport } from './transport';
import { startScheduler, stopScheduler, HORIZON_SEC } from './scheduler';
import { debugLog } from './debug';
import { audioUrl } from '../data/client';
import type { DeckAction } from './deckActions';
import type { DeckState, DeckVisual, EngineState, SceneGroupState, SceneVisual, CategoryState } from './deckState';
import type { Drycell, PerformParam, Region } from '../data/types';

interface DeckRuntime {
  id: string;
  audio: DeckAudio;
  drycell: Drycell | null;
  tempo: number;
  loaded: boolean;
  selectedScenes: Record<string, string>; // requested scene per scene group
  playingScenes: Record<string, string>; // sounding scene per scene group
  triggeredCategories: Set<string>; // requested-on categories (mute map)
  playingCategories: Set<string>; // sounding categories
  triggeredParts: Set<string>; // requested-on parts (region ids)
  playingParts: Set<string>; // sounding parts
  phrase: number;
  perform: PerformParam[];
  knob: Record<string, number>;
  deckTriggered: boolean;
  deckPlaying: boolean;
  pendingBoundary: number | null; // phrase boundary beat for the pending transition
  flipAt: number | null; // boundary beat to flip state at (after audio is scheduled)
  pendingSourceTempo: { bpm: number; boundary: number } | null; // deck source-tempo change pending
  level: number; // per-deck master gain (0–1)
  dirtyState: boolean; // snapshot inputs changed — recompute lazily
  cachedState: DeckState | null;
}

// Engine singleton state — one transport, one store, per app; decks come and go.
const decks = new Map<string, DeckRuntime>(); // active decks, keyed by deckId

let clock: Transport = { tempo: 120, anchorTime: 0, beat0: 0 }; // transport clock; re-anchored on cold start
let transportRunning = false; // true while the transport is ticking (≥1 deck playing)
let phraseLimits: { min: number; max: number } = { min: 4, max: 32 }; // app config, set once via configureEngine
let nowFn: () => number = () => getCtx().currentTime; // injectable clock for deterministic tests

export function _setNowForTesting(fn: () => number): void {
  nowFn = fn;
}

let pendingTempo: { bpm: number; boundary: number } | null = null; // transport tempo change pending
let deckAudioFactory: () => DeckAudio = () => new DeckAudio(); // test seam

export const engineStore = createStore<EngineState>()(() => ({
  transport: { beat: 0, phrase: phraseLimits.min, tempo: 120, pendingTempo: null, running: false },
  decks: {},
}));

function globalPhrase(): number {
  const active = [...decks.values()].filter((d) => d.deckTriggered || d.deckPlaying);
  if (active.length === 0) return phraseLimits.min;
  return Math.max(...active.map((d) => d.phrase));
}

// The deck's own visual state — the same four states as a scene unit.
function deckVisual(deck: DeckRuntime): DeckVisual {
  if (deck.deckTriggered && deck.deckPlaying) return 'playing';
  if (deck.deckTriggered) return 'willPlay';
  if (deck.deckPlaying) return 'willStop';
  return 'idle';
}

function sceneVisual(deck: DeckRuntime, groupId: string, scene: string): SceneVisual {
  const selected = deck.selectedScenes[groupId] === scene;
  const playing = deck.playingScenes[groupId] === scene;
  if (playing && selected) return 'playing';
  if (playing) return 'willStop'; // deselected but still sounding
  if (selected && deck.deckTriggered) return 'willPlay'; // pending start
  if (selected) return 'selected'; // deck not triggered — dormant choice
  return 'idle';
}

// Toggle-unit visual (category/part): `triggered` plays the role `selected`
// plays for scenes — a checkbox mute-map state instead of a radio choice.
// `willPlay` only when the unit would actually sound at the next boundary.
function categoryVisual(deck: DeckRuntime, cat: string, regions: Region[]): SceneVisual {
  const triggered = deck.triggeredCategories.has(cat);
  const playing = deck.deckPlaying && deck.playingCategories.has(cat);
  if (playing && triggered) return 'playing';
  if (playing) return 'willStop';
  const d = deck.drycell;
  const canSound =
    triggered &&
    !!d &&
    regions.some(
      (r) =>
        deck.triggeredParts.has(partKey(r)) && regionInSelectedScene(d, deck.selectedScenes, r)
    );
  if (triggered && deck.deckTriggered && canSound) return 'willPlay';
  if (triggered) return 'selected';
  return 'idle';
}

function partVisual(deck: DeckRuntime, pkey: string, regions: Region[], catOn: boolean, catPlaying: boolean): SceneVisual {
  const triggered = deck.triggeredParts.has(pkey);
  const playing = catPlaying && deck.playingParts.has(pkey);
  if (playing && triggered) return 'playing';
  if (playing) return 'willStop';
  const d = deck.drycell;
  const canSound =
    catOn && !!d && regions.some((r) => regionInSelectedScene(d, deck.selectedScenes, r));
  if (triggered && deck.deckTriggered && canSound) return 'willPlay';
  if (triggered) return 'selected';
  return 'idle';
}

// Toggling this unit has no audible effect in the current scene selection.
function inert(deck: DeckRuntime, category: string, regions: Region[], kind: 'category' | 'part'): boolean {
  const d = deck.drycell;
  const inScene = !!d && regions.some((r) => regionInSelectedScene(d, deck.selectedScenes, r));
  if (kind === 'category') return !inScene;
  return !deck.triggeredCategories.has(category) || !inScene;
}

function buildDeckState(deck: DeckRuntime): DeckState {
  const groups: SceneGroupState[] = deck.drycell
    ? sceneGroups(deck.drycell).map((g) => ({
        id: g.id,
        categories: g.categories,
        scenes: g.scenes.map((scene) => ({
          scene,
          visual: sceneVisual(deck, g.id, scene),
        })),
      }))
    : [];
  const categories: CategoryState[] = [];
  if (deck.drycell) {
    const byCat = new Map<string, Region[]>();
    for (const r of playableLoops(deck.drycell)) {
      const cat = categoryKey(r);
      const list = byCat.get(cat) ?? [];
      list.push(r);
      byCat.set(cat, list);
    }
    for (const [cat, regions] of byCat) {
      const catPlaying = deck.deckPlaying && deck.playingCategories.has(cat);
      const byPart = new Map<string, Region[]>();
      for (const r of regions) {
        const p = partKey(r);
        const list = byPart.get(p) ?? [];
        list.push(r);
        byPart.set(p, list);
      }
      categories.push({
        key: cat,
        label: cat === '~' ? 'other' : cat,
        visual: categoryVisual(deck, cat, regions),
        inert: inert(deck, cat, regions, 'category'),
        parts: [...byPart.entries()].map(([pkey, rs]) => ({
          key: pkey,
          label: pkey,
          scenes: rs.map((r) => r.scene ?? null),
          triggerable: !(rs.length === 1 && rs[0].scene),
          visual: partVisual(deck, pkey, rs, deck.triggeredCategories.has(cat), catPlaying),
          inert: inert(deck, cat, rs, 'part'),
        })),
      });
    }
  }
  return {
    id: deck.id,
    loaded: deck.loaded,
    visual: deckVisual(deck),
    sourceTempo: deck.tempo,
    level: deck.level,
    sceneGroups: groups,
    categories,
  };
}

function updateStore(): void {
  const beat = transportRunning ? nowBeat(clock, nowFn()) : 0;
  const deckStates: Record<string, DeckState> = {};
  for (const deck of decks.values()) {
    if (deck.dirtyState || !deck.cachedState) {
      deck.cachedState = buildDeckState(deck);
      deck.dirtyState = false;
    }
    deckStates[deck.id] = deck.cachedState;
  }
  engineStore.setState({
    transport: {
      beat,
      phrase: globalPhrase(),
      tempo: clock.tempo,
      pendingTempo: pendingTempo?.bpm ?? null,
      running: transportRunning,
    },
    decks: deckStates,
  });
}

function applyPerform(deck: DeckRuntime): void {
  for (const p of deck.perform) {
    const v = deck.knob[p.id] ?? p.default ?? 0.5;
    for (const m of p.map) {
      const parts = m.target.split('.');
      const target = parts[0];
      const kind = parts[1];
      const param = parts.slice(2).join('.');
      deck.audio.setFxParamByTarget(target, kind, param, mapKnob(v, m.segment, m.range, m.curve));
    }
  }
}

// Schedule the audio for a transition at an exact boundary time (lookahead).
// Reads the requested state (deckTriggered + selectedScenes + category/part
// toggles), not the current.
function scheduleTransition(deck: DeckRuntime, boundaryTime: number): void {
  if (!deck.drycell) return;
  const target = deck.deckTriggered
    ? regionsToPlay(deck.drycell, deck.selectedScenes, deck.triggeredCategories, deck.triggeredParts)
    : [];
  const targetIds = new Set(target.map((r) => r.id));
  const active = new Set(deck.audio.activeRegionIds());
  debugLog('transition', {
    boundary: boundaryTime.toFixed(3),
    trigger: deck.deckTriggered,
    target: target.map((r) => r.id),
    active: [...active],
  });
  for (const r of target) {
    if (!active.has(r.id)) deck.audio.startLoop(r, boundaryTime);
  }
  for (const id of active) {
    if (!targetIds.has(id)) deck.audio.stopLoop(id, boundaryTime);
  }
}

// What is actually scheduled to sound under the current requested state — the
// truthful sounding sets, scene-filtered. These back `playing` in the snapshot.
function soundingSets(deck: DeckRuntime): { cats: Set<string>; parts: Set<string> } {
  if (!deck.drycell) return { cats: new Set(), parts: new Set() };
  const sounding = regionsToPlay(deck.drycell, deck.selectedScenes, deck.triggeredCategories, deck.triggeredParts);
  const cats = new Set<string>();
  const parts = new Set<string>();
  for (const r of sounding) {
    cats.add(categoryKey(r));
    parts.add(partKey(r));
  }
  return { cats, parts };
}

// Flip the observable state at the boundary (the audio was already scheduled ahead).
function flipTransitionState(deck: DeckRuntime): void {
  deck.deckPlaying = deck.deckTriggered;
  deck.playingScenes = deck.deckPlaying ? { ...deck.selectedScenes } : {};
  const sounding = deck.deckPlaying ? soundingSets(deck) : { cats: new Set<string>(), parts: new Set<string>() };
  deck.playingCategories = sounding.cats;
  deck.playingParts = sounding.parts;
  deck.dirtyState = true;
  debugLog('flip', deck.id, 'playing', deck.deckPlaying, 'scenes', deck.playingScenes);
}

// Stop a deck immediately (no quantization) — for edit-mode solo taking over.
// Distinct from untriggerDeck, which stops at the next phrase boundary.
function stopDeckImmediate(deck: DeckRuntime): void {
  deck.audio.stopAll();
  deck.deckTriggered = false;
  deck.deckPlaying = false;
  deck.playingScenes = {};
  deck.playingCategories = new Set();
  deck.playingParts = new Set();
  deck.pendingBoundary = null;
  deck.flipAt = null;
  deck.pendingSourceTempo = null;
  deck.dirtyState = true;
  pendingTempo = null;
  transportRunning = false;
}

// Trigger sets for a drycell: category names (first-region order) and part ids.
// Part trigger sets: keys are part identities (label ?? id), not region ids.
function triggerKeys(d: Drycell): { cats: string[]; parts: string[] } {
  const loops = playableLoops(d);
  const cats: string[] = [];
  const parts: string[] = [];
  for (const r of loops) {
    const c = categoryKey(r);
    if (!cats.includes(c)) cats.push(c);
    const p = partKey(r);
    if (!parts.includes(p)) parts.push(p);
  }
  return { cats, parts: parts };
}

// Keep the performer's toggles for keys that still exist; new keys default on.
function reconcileSet(current: Set<string>, nextKeys: string[], oldKeys: string[]): Set<string> {
  const old = new Set(oldKeys);
  const next = new Set<string>();
  for (const k of nextKeys) {
    if (current.has(k) || !old.has(k)) next.add(k);
  }
  return next;
}

function loadDeck(deck: DeckRuntime, d: Drycell): void {
  const isNew = deck.drycell === null;
  const oldKeys = deck.drycell ? triggerKeys(deck.drycell) : null;
  deck.drycell = d;
  const keys = triggerKeys(d);
  if (isNew || !oldKeys) {
    deck.triggeredCategories = new Set(keys.cats);
    deck.triggeredParts = new Set(keys.parts);
  } else {
    deck.triggeredCategories = reconcileSet(deck.triggeredCategories, keys.cats, oldKeys.cats);
    deck.triggeredParts = reconcileSet(deck.triggeredParts, keys.parts, oldKeys.parts);
  }
  // sounding sets only drop removed keys; new parts join at the next transition
  deck.playingCategories = new Set([...deck.playingCategories].filter((k) => keys.cats.includes(k)));
  deck.playingParts = new Set([...deck.playingParts].filter((k) => keys.parts.includes(k)));
  deck.tempo = d.drycell.bpm ?? 120;
  deck.phrase = phraseBeats(d, phraseLimits);
  deck.perform = d.perform ?? [];
  if (isNew) {
    deck.knob = Object.fromEntries(deck.perform.map((p) => [p.id, p.default ?? 0.5]));
  }
  // preserve the performer's scene picks across metadata re-applies; reconcile
  // any that became stale (removed scene) back to the first scene
  deck.selectedScenes = sceneSelection(d, deck.selectedScenes);
  deck.audio.setTiming(deck.tempo, d.drycell.firstBeatSec ?? 0);
  if (transportRunning) deck.audio.setTargetTempo(clock.tempo);
  deck.audio.applyFx(d.effects ?? []);
  applyPerform(deck);
  if (!deck.loaded) {
    void deck.audio
      .load(audioUrl(d.drycell.slug)) // the drycell slug, not the deck id
      .then(() => {
        deck.loaded = true;
        deck.dirtyState = true;
        updateStore();
      })
      .catch((e) => console.error(e));
  }
  deck.dirtyState = true;
  updateStore();
}

function triggerDeck(deck: DeckRuntime): void {
  deck.deckTriggered = true;
  deck.dirtyState = true;
  if (!transportRunning) {
    // cold start: anchor beat 0 now (small lookahead) and start immediately
    const ctx = getCtx();
    void ctx.resume();
    const when = nowFn() + 0.05;
    clock = { tempo: clock.tempo, anchorTime: when, beat0: 0 };
    transportRunning = true;
    deck.deckPlaying = true;
    deck.playingScenes = { ...deck.selectedScenes };
    const sounding = soundingSets(deck);
    deck.playingCategories = sounding.cats;
    deck.playingParts = sounding.parts;
    deck.pendingBoundary = null;
    deck.flipAt = null;
    deck.audio.setTargetTempo(clock.tempo);
    scheduleTransition(deck, when);
    // schedule the first copies now instead of waiting for the next tick
    for (const d of decks.values()) d.audio.tick(nowFn(), HORIZON_SEC);
    startScheduler(onTick);
  } else {
    markPending(deck);
  }
  updateStore();
}

// Record the next phrase boundary at/after now; the pending transition lands there.
function markPending(deck: DeckRuntime): void {
  if (!transportRunning) return;
  deck.pendingBoundary = nextBoundary(nowBeat(clock, nowFn()), globalPhrase());
}

function untriggerDeck(deck: DeckRuntime): void {
  deck.deckTriggered = false;
  deck.dirtyState = true;
  // Cancel any pending scene trigger — a stop wins over a scene change.
  deck.selectedScenes = { ...deck.playingScenes };
  markPending(deck);
  updateStore();
}

function selectScene(deck: DeckRuntime, sceneGroupId: string, scene: string): void {
  // Scene triggers are subordinate to the deck: ignore them entirely while a
  // stop is pending (deck untriggered but still playing).
  if (!deck.deckTriggered && deck.deckPlaying) return;
  deck.selectedScenes[sceneGroupId] = scene;
  deck.dirtyState = true;
  if (deck.deckTriggered) markPending(deck);
  updateStore();
}

function toggleCategory(deck: DeckRuntime, category: string, on: boolean): void {
  if (on) deck.triggeredCategories.add(category);
  else deck.triggeredCategories.delete(category);
  deck.dirtyState = true;
  markPending(deck);
  updateStore();
}

function togglePart(deck: DeckRuntime, partId: string, on: boolean): void {
  if (on) deck.triggeredParts.add(partId);
  else deck.triggeredParts.delete(partId);
  deck.dirtyState = true;
  markPending(deck);
  updateStore();
}

function moveKnob(deck: DeckRuntime, knobId: string, value: number): void {
  deck.knob[knobId] = value;
  applyPerform(deck);
}

function setDeckSourceTempo(deck: DeckRuntime, bpm: number): void {
  const tempo = Math.min(200, Math.max(50, bpm));
  deck.dirtyState = true;
  if (!deck.deckPlaying) {
    deck.tempo = tempo;
    deck.audio.setSourceTempo(tempo);
    updateStore();
    return;
  }
  deck.pendingSourceTempo = { bpm: tempo, boundary: nextBoundary(nowBeat(clock, nowFn()), globalPhrase()) };
  updateStore();
}

function setDeckLevel(deck: DeckRuntime, level: number): void {
  deck.level = Math.min(1, Math.max(0, level));
  deck.dirtyState = true;
  deck.audio.setLevel(deck.level);
  updateStore();
}

// Apply a pending transport tempo change at its boundary: re-anchor the clock
// (beat preserved) and re-schedule every deck's loops with the new tempo.
function applyTempo(tempo: number, boundaryBeat: number): void {
  const boundaryTime = beatToTime(clock, boundaryBeat);
  clock = { tempo, anchorTime: boundaryTime, beat0: boundaryBeat };
  for (const deck of decks.values()) {
    deck.audio.setTargetTempo(tempo);
    if (deck.deckPlaying) deck.audio.retempo(boundaryTime);
  }
  debugLog('tempo', tempo, 'applied at boundary', boundaryBeat);
}

// Apply a pending deck source-tempo change at its boundary.
function applySourceTempo(deck: DeckRuntime, bpm: number, boundaryBeat: number): void {
  const boundaryTime = beatToTime(clock, boundaryBeat);
  deck.tempo = bpm;
  deck.audio.setSourceTempo(bpm);
  if (deck.deckPlaying) deck.audio.retempo(boundaryTime);
  debugLog('sourceTempo', deck.id, bpm, 'applied at boundary', boundaryBeat);
}

function onTick(): void {
  const now = nowFn();

  if (transportRunning) {
    const beat = nowBeat(clock, now);
    // apply a pending transport tempo change at its boundary
    if (pendingTempo !== null && beat >= pendingTempo.boundary) {
      applyTempo(pendingTempo.bpm, pendingTempo.boundary);
      pendingTempo = null;
    }
    for (const deck of decks.values()) {
      // apply a pending deck source-tempo change at its boundary
      if (deck.pendingSourceTempo !== null && beat >= deck.pendingSourceTempo.boundary) {
        applySourceTempo(deck, deck.pendingSourceTempo.bpm, deck.pendingSourceTempo.boundary);
        deck.pendingSourceTempo = null;
      }
      // schedule the audio transition ahead of the boundary (lookahead)
      if (deck.pendingBoundary !== null) {
        const boundaryTime = beatToTime(clock, deck.pendingBoundary);
        if (boundaryTime <= now + HORIZON_SEC) {
          scheduleTransition(deck, boundaryTime);
          deck.flipAt = deck.pendingBoundary;
          deck.pendingBoundary = null;
        }
      }
      // flip the observable state once the boundary has passed
      if (deck.flipAt !== null && beat >= deck.flipAt) {
        flipTransitionState(deck);
        deck.flipAt = null;
      }
    }
  }

  // schedule loop copies for every deck — including solo loops (no transport)
  for (const deck of decks.values()) deck.audio.tick(now, HORIZON_SEC);

  const anyPlaying = [...decks.values()].some((d) => d.deckPlaying);
  if (!anyPlaying) {
    transportRunning = false;
    const anyLoops = [...decks.values()].some((d) => d.audio.activeRegionIds().length > 0);
    if (!anyLoops) stopScheduler();
  }

  updateStore();
}

function dispatchAction(action: DeckAction): void {
  const deck = decks.get(action.deckId);
  if (!deck) return;
  switch (action.type) {
    case 'loadDeckDrycell':
      loadDeck(deck, action.d);
      break;
    case 'triggerDeck':
      triggerDeck(deck);
      break;
    case 'untriggerDeck':
      untriggerDeck(deck);
      break;
    case 'triggerDeckScene':
      selectScene(deck, action.sceneGroupId, action.scene);
      break;
    case 'toggleDeckCategory':
      toggleCategory(deck, action.category, action.on);
      break;
    case 'toggleDeckPart':
      togglePart(deck, action.partId, action.on);
      break;
    case 'moveDeckMacroKnob':
      moveKnob(deck, action.knobId, action.value);
      break;
    case 'setDeckSourceTempo':
      setDeckSourceTempo(deck, action.bpm);
      break;
    case 'setDeckLevel':
      setDeckLevel(deck, action.level);
      break;
  }
}

// Current transport beat, computed continuously from the clock — the UI uses it
// to drive a tempo-synced pulse.
export function getTransportBeat(): number {
  return transportRunning ? nowBeat(clock, nowFn()) : 0;
}

// Set the transport tempo (50–200 bpm). While stopped it applies immediately;
// while playing it is quantized: the clock re-anchors and decks re-schedule at
// the next phrase boundary.
export function setTransportTempo(bpm: number): void {
  const tempo = Math.min(200, Math.max(50, bpm));
  if (!transportRunning) {
    clock = { ...clock, tempo };
    updateStore();
    return;
  }
  pendingTempo = { bpm: tempo, boundary: nextBoundary(nowBeat(clock, nowFn()), globalPhrase()) };
  updateStore();
}

// Test seams: inject a DeckAudio factory and drive the tick loop by hand.
export function _setDeckAudioFactoryForTesting(fn: () => DeckAudio): void {
  deckAudioFactory = fn;
}

export function _tickForTesting(): void {
  onTick();
}

export interface DeckController {
  dispatch: (action: DeckAction) => void;
  dispose: () => void;
  audio: DeckAudio;
  soloStart: (region: Region) => void;
  soloStop: () => void;
}

// Set the app-wide phrase clamp once (idempotent — same value every call).
export function configureEngine(config: { phrase: { min: number; max: number } }): void {
  phraseLimits = config.phrase;
}

export function createDeckController(config: { deckId: string }): DeckController {
  let deck = decks.get(config.deckId);
  if (!deck) {
    deck = {
      id: config.deckId,
      audio: deckAudioFactory(),
      drycell: null,
      tempo: 120,
      loaded: false,
      selectedScenes: {},
      playingScenes: {},
      triggeredCategories: new Set(),
      playingCategories: new Set(),
      triggeredParts: new Set(),
      playingParts: new Set(),
      phrase: phraseLimits.min,
      perform: [],
      knob: {},
      deckTriggered: false,
      deckPlaying: false,
      pendingBoundary: null,
      flipAt: null,
      pendingSourceTempo: null,
      level: 1,
      dirtyState: true,
      cachedState: null,
    };
    decks.set(config.deckId, deck);
  }
  return {
    dispatch: dispatchAction,
    dispose() {
      deck?.audio.dispose();
      decks.delete(config.deckId);
      const anyPlaying = [...decks.values()].some((d) => d.deckPlaying);
      if (!anyPlaying && transportRunning) {
        transportRunning = false;
        stopScheduler();
      }
      updateStore();
    },
    audio: deck.audio,
    soloStart(region: Region) {
      stopDeckImmediate(deck);
      const when = nowFn() + 0.05;
      if (region.type === 'oneshot') {
        deck.audio.playOnce(region, when);
      } else {
        deck.audio.startLoop(region, when);
        // schedule the first copy now, then keep the tick running for the rest
        deck.audio.tick(getCtx().currentTime, HORIZON_SEC);
        startScheduler(onTick);
      }
      updateStore();
    },
    soloStop() {
      stopDeckImmediate(deck);
      updateStore();
    },
  };
}
