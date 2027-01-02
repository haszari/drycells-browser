// Smart deck controller: owns the drycell, scene groups, phrase and the
// triggered/playing state machine. Drives the dumb DeckAudio and publishes the
// observable engine store. Framework-agnostic.

import { createStore } from 'zustand/vanilla';
import { DeckAudio } from './audioEngine';
import { getCtx, phraseBeats, sceneGroups, scenesToPlay, sceneSelection, mapKnob, regionsToPlay, playableLoops, regionInSelectedScene, categoryName, partName } from './engine';
import { nowBeat, beatToTime, nextBoundary, type Transport } from './transport';
import { startScheduler, stopScheduler, HORIZON_SEC } from './scheduler';
import { debugLog } from './debug';
import { audioUrl } from '../data/client';
import type { DeckAction } from './deckActions';
import type { DeckState, DeckVisual, EngineState, SceneGroupState, SceneVisual, CategoryState } from './deckState';
import type { Drycell, Macro, Region } from '../data/types';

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
  macros: Macro[];
  knob: Record<string, number>;
  deckTriggered: boolean;
  deckPlaying: boolean;
  pendingBoundary: number | null; // phrase boundary beat for the pending transition
  applyAt: number | null; // wall-clock time to apply the transition (audio was scheduled ahead)
  pendingSourceTempo: { bpm: number; boundary: number; scheduled: boolean } | null; // deck source-tempo change pending
  level: number; // per-deck master gain (0–1)
  loadSeq: number; // audio-load token: a newer load/reset makes older resolves stale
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

let pendingTempo: { bpm: number; boundary: number; scheduled: boolean } | null = null; // transport tempo change pending
let deckAudioFactory: () => DeckAudio = () => new DeckAudio(); // test seam

export const engineStore = createStore<EngineState>()(() => ({
  transport: { beat: 0, phrase: phraseLimits.min, tempo: 120, pendingTempo: null, running: false },
  decks: {},
  macroKnobs: {},
}));

// Lightweight observable macro positions: published on knob moves without
// rebuilding deck snapshots. Subscribers select one deck's map.
function publishMacroKnobs(deck: DeckRuntime): void {
  const current = engineStore.getState().macroKnobs;
  engineStore.setState({ macroKnobs: { ...current, [deck.id]: { ...deck.knob } } });
}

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
        deck.triggeredParts.has(partName(r)) && regionInSelectedScene(d, deck.selectedScenes, r)
    );
  if (triggered && deck.deckTriggered && canSound) return 'willPlay';
  if (triggered) return 'selected';
  return 'idle';
}

function partVisual(deck: DeckRuntime, pname: string, regions: Region[], catOn: boolean, catPlaying: boolean): SceneVisual {
  const triggered = deck.triggeredParts.has(pname);
  const playing = catPlaying && deck.playingParts.has(pname);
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
    const byCategory = new Map<string, Region[]>();
    for (const r of playableLoops(deck.drycell)) {
      const cat = categoryName(r);
      const list = byCategory.get(cat) ?? [];
      list.push(r);
      byCategory.set(cat, list);
    }
    for (const [cat, regions] of byCategory) {
      const catPlaying = deck.deckPlaying && deck.playingCategories.has(cat);
      const byPart = new Map<string, Region[]>();
      for (const r of regions) {
        const p = partName(r);
        const list = byPart.get(p) ?? [];
        list.push(r);
        byPart.set(p, list);
      }
      categories.push({
        name: cat,
        label: cat === '~' ? 'other' : cat,
        visual: categoryVisual(deck, cat, regions),
        inert: inert(deck, cat, regions, 'category'),
        parts: [...byPart.entries()].map(([pname, rs]) => ({
          name: pname,
          label: pname,
          scenes: rs.map((r) => r.scene ?? null),
          triggerable: !(rs.length === 1 && rs[0].scene),
          visual: partVisual(deck, pname, rs, deck.triggeredCategories.has(cat), catPlaying),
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

function applyMacros(deck: DeckRuntime, at?: number): void {
  for (const p of deck.macros) {
    const v = deck.knob[p.slug] ?? p.default ?? 0.5;
    for (const m of p.mappings) {
      if (m.disabled) continue;
      const parts = m.target.split('.');
      const target = parts[0];
      const kind = parts[1];
      const param = parts.slice(2).join('.');
      deck.audio.setFxParamByTarget(target, kind, param, mapKnob(v, m.segment, m.range, m.curve), at);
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

// Which trigger units are actually scheduled to sound under the current
// requested state — scene-filtered truth that backs `playing` in the snapshot.
function soundingUnits(deck: DeckRuntime): { categories: Set<string>; parts: Set<string> } {
  if (!deck.drycell) return { categories: new Set(), parts: new Set() };
  const sounding = regionsToPlay(deck.drycell, deck.selectedScenes, deck.triggeredCategories, deck.triggeredParts);
  const categories = new Set<string>();
  const parts = new Set<string>();
  for (const r of sounding) {
    categories.add(categoryName(r));
    parts.add(partName(r));
  }
  return { categories, parts };
}

// Apply the transition at the boundary: playing := triggered (the audio
// was already scheduled ahead).
function applyTransition(deck: DeckRuntime): void {
  deck.deckPlaying = deck.deckTriggered;
  deck.playingScenes = deck.deckPlaying ? { ...deck.selectedScenes } : {};
  const sounding = deck.deckPlaying ? soundingUnits(deck) : { categories: new Set<string>(), parts: new Set<string>() };
  deck.playingCategories = sounding.categories;
  deck.playingParts = sounding.parts;
  deck.dirtyState = true;
  debugLog('apply', deck.id, 'playing', deck.deckPlaying, 'scenes', deck.playingScenes);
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
  deck.applyAt = null;
  deck.pendingSourceTempo = null;
  deck.dirtyState = true;
  pendingTempo = null;
  transportRunning = false;
}

// The trigger units of a drycell: category names (first-region order) and
// part names (label ?? id, first-region order).
function drycellTriggers(d: Drycell): { categories: string[]; parts: string[] } {
  const loops = playableLoops(d);
  const categories: string[] = [];
  const parts: string[] = [];
  for (const r of loops) {
    const c = categoryName(r);
    if (!categories.includes(c)) categories.push(c);
    const p = partName(r);
    if (!parts.includes(p)) parts.push(p);
  }
  return { categories, parts };
}

// Keep the performer's toggles for units that still exist; new units default on.
function reconcileToggles(current: Set<string>, next: string[], old: string[]): Set<string> {
  const oldKnown = new Set(old);
  const result = new Set<string>();
  for (const k of next) {
    if (current.has(k) || !oldKnown.has(k)) result.add(k);
  }
  return result;
}

// Complete deck reset when a different song is loaded: stop and drop the
// audio, clear every piece of song state, invalidate in-flight loads. A new
// song starts from a clean deck — no toggle, scene, knob or pending-transition
// state carries over. Deck-level mixer state (level) is kept.
function resetDeck(deck: DeckRuntime): void {
  deck.loadSeq++;
  deck.audio.unload();
  deck.drycell = null;
  deck.loaded = false;
  deck.selectedScenes = {};
  deck.playingScenes = {};
  deck.triggeredCategories = new Set();
  deck.playingCategories = new Set();
  deck.triggeredParts = new Set();
  deck.playingParts = new Set();
  deck.macros = [];
  deck.knob = {};
  deck.deckTriggered = false;
  deck.deckPlaying = false;
  deck.pendingBoundary = null;
  deck.applyAt = null;
  deck.pendingSourceTempo = null;
  deck.cachedState = null;
  deck.dirtyState = true;
  if (![...decks.values()].some((d) => d.deckPlaying)) transportRunning = false;
  publishMacroKnobs(deck);
}

function loadDeck(deck: DeckRuntime, d: Drycell): void {
  // A different song slug is a full reload, not a metadata re-apply.
  const newSong = deck.drycell === null || deck.drycell.drycell.slug !== d.drycell.slug;
  if (newSong) resetDeck(deck);
  const oldTriggers = deck.drycell ? drycellTriggers(deck.drycell) : null;
  deck.drycell = d;
  const triggers = drycellTriggers(d);
  if (newSong || !oldTriggers) {
    deck.triggeredCategories = new Set(triggers.categories);
    deck.triggeredParts = new Set(triggers.parts);
    deck.knob = Object.fromEntries((d.macros ?? []).map((p) => [p.slug, p.default ?? 0.5]));
  } else {
    // metadata re-apply for the same song: keep the performer's toggles
    deck.triggeredCategories = reconcileToggles(deck.triggeredCategories, triggers.categories, oldTriggers.categories);
    deck.triggeredParts = reconcileToggles(deck.triggeredParts, triggers.parts, oldTriggers.parts);
  }
  // sounding units only drop removed ones; new parts join at the next transition
  if (!newSong) {
    deck.playingCategories = new Set([...deck.playingCategories].filter((c) => triggers.categories.includes(c)));
    deck.playingParts = new Set([...deck.playingParts].filter((p) => triggers.parts.includes(p)));
  }
  deck.tempo = d.drycell.bpm ?? 120;
  deck.phrase = phraseBeats(d, phraseLimits);
  deck.macros = d.macros ?? [];
  // preserve the performer's scene picks across metadata re-applies; reconcile
  // any that became stale (removed scene) back to the first scene
  deck.selectedScenes = sceneSelection(d, deck.selectedScenes);
  deck.audio.setTiming(deck.tempo, d.drycell.firstBeatSec ?? 0);
  // a loaded deck is fully live: apply the runtime tempo, then static effect
  // values, then macro knob positions (mapped params are knob-owned)
  deck.audio.setTargetTempo(clock.tempo);
  deck.audio.applyFx(d.effects ?? []);
  applyMacros(deck);
  for (const r of d.regions) deck.audio.updateRegion(r);
  if (newSong) {
    // full audio load; a stale resolve (a newer song picked meanwhile) must not
    // touch the deck
    const seq = ++deck.loadSeq;
    void deck.audio
      .load(audioUrl(d.drycell.slug)) // the drycell slug, not the deck id
      .then(() => {
        if (deck.loadSeq !== seq) return;
        deck.loaded = true;
        deck.dirtyState = true;
        updateStore();
      })
      .catch((e) => console.error(e));
  }
  deck.dirtyState = true;
  publishMacroKnobs(deck);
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
    const sounding = soundingUnits(deck);
    deck.playingCategories = sounding.categories;
    deck.playingParts = sounding.parts;
    deck.pendingBoundary = null;
    deck.applyAt = null;
    deck.audio.setTargetTempo(clock.tempo);
    scheduleTransition(deck, when);
    // schedule the first copies now instead of waiting for the next tick
    for (const d of decks.values()) d.audio.tick(nowFn(), HORIZON_SEC);
    startScheduler(onTick);
  } else {
    // joining the running transport: bring the deck's tempo and params in line
    deck.audio.setTargetTempo(clock.tempo);
    applyMacros(deck);
    markPending(deck);
  }
  updateStore();
}

// Commit the pending transition's STOP side as late as the render deadline
// allows: once the boundary is inside the lookahead horizon, mark the stop
// immediately so a region being stopped can never schedule — or start — a copy
// at/after the boundary before the boundary tick reaches it. Outside the
// horizon the stop stays deferred (reversible, no undo). The boundary tick
// still runs scheduleTransition for the mid-body fades and to start
// newly-triggered regions. Regions early-stopped but now back in the target
// are resumed.
function reconcileEarlyStops(deck: DeckRuntime): void {
  if (!deck.drycell || !transportRunning || deck.pendingBoundary === null) return;
  const boundaryTime = beatToTime(clock, deck.pendingBoundary);
  // Only inside the horizon can a boundary copy already be rendered before the
  // decision commits; a late commit cannot un-sound it. Outside it, defer — the
  // boundary copy is not yet scheduled, and deferring keeps the decision
  // reversible and lets the boundary tick recompute stopAt after any re-anchor.
  if (boundaryTime > nowFn() + HORIZON_SEC) return;
  const target = deck.deckTriggered
    ? regionsToPlay(deck.drycell, deck.selectedScenes, deck.triggeredCategories, deck.triggeredParts)
    : [];
  const targetIds = new Set(target.map((r) => r.id));
  for (const id of deck.audio.activeRegionIds()) {
    if (targetIds.has(id)) deck.audio.resumeLoop(id);
    else deck.audio.markStop(id, boundaryTime);
  }
}

// Record the next phrase boundary at/after now; the pending transition lands there.
function markPending(deck: DeckRuntime): void {
  if (!transportRunning) return;
  deck.pendingBoundary = nextBoundary(nowBeat(clock, nowFn()), globalPhrase());
  reconcileEarlyStops(deck);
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
  if (on && deck.drycell) {
    // turning a category on with every part off would stay silent — enable
    // one part transitively (first that can sound in the current scene, else
    // first overall) so the re-trigger always does something audible
    const parts = playableLoops(deck.drycell).filter((r) => categoryName(r) === category);
    const anyOn = parts.some((r) => deck.triggeredParts.has(partName(r)));
    if (!anyOn && parts.length > 0) {
      const pick =
        parts.find((r) => regionInSelectedScene(deck.drycell as Drycell, deck.selectedScenes, r)) ??
        parts[0];
      deck.triggeredParts.add(partName(pick));
    }
  }
  deck.dirtyState = true;
  markPending(deck);
  updateStore();
}

function togglePart(deck: DeckRuntime, partName: string, on: boolean): void {
  if (on) deck.triggeredParts.add(partName);
  else deck.triggeredParts.delete(partName);
  deck.dirtyState = true;
  markPending(deck);
  updateStore();
}

function moveKnob(deck: DeckRuntime, slug: string, value: number): void {
  deck.knob[slug] = value;
  applyMacros(deck);
  publishMacroKnobs(deck);
}

// Structure of the macro definitions ignoring `default` (a load-time value).
function macrosSig(macros: Macro[]): string {
  return macros
    .map((m) => {
      const mappings = m.mappings
        .map((mm) => `${mm.target}|${mm.segment?.join(',') ?? ''}|${mm.range.join(',')}|${mm.curve}|${mm.disabled ? 1 : 0}`)
        .join(';');
      return `${m.slug}:${mappings}`;
    })
    .join('||');
}

// Targeted macro definition update from the edit draft. Default-only changes
// need no audio work (live positions came through moveDeckMacroKnob). Mapping or
// slug changes re-apply static fx then macros so removed mappings restore
// static values without reloading the drycell.
function setDeckMacros(deck: DeckRuntime, macros: Macro[]): void {
  const prevSig = macrosSig(deck.macros);
  deck.macros = macros;
  const nextKnob: Record<string, number> = {};
  for (const m of macros) {
    nextKnob[m.slug] = deck.knob[m.slug] ?? m.default ?? 0.5;
  }
  deck.knob = nextKnob;
  publishMacroKnobs(deck);
  if (macrosSig(macros) === prevSig) return;
  if (deck.drycell) deck.audio.applyFx(deck.drycell.effects ?? []);
  applyMacros(deck);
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
  deck.pendingSourceTempo = { bpm: tempo, boundary: nextBoundary(nowBeat(clock, nowFn()), globalPhrase()), scheduled: false };
  updateStore();
}

function setDeckLevel(deck: DeckRuntime, level: number): void {
  deck.level = Math.min(1, Math.max(0, level));
  deck.dirtyState = true;
  deck.audio.setLevel(deck.level);
  updateStore();
}

function onTick(): void {
  const now = nowFn();

  if (transportRunning) {
    const beat = nowBeat(clock, now);
    // Pending transport tempo change, in two phases: when the boundary enters
    // the lookahead window the audio is re-tempo'd ahead at the exact boundary
    // time; once the boundary passes, the clock re-anchors (beat preserved).
    if (pendingTempo !== null) {
      const boundaryTime = beatToTime(clock, pendingTempo.boundary);
      if (!pendingTempo.scheduled && boundaryTime <= now + HORIZON_SEC) {
        for (const deck of decks.values()) {
          deck.audio.setTargetTempo(pendingTempo.bpm, boundaryTime);
          if (deck.deckPlaying) deck.audio.retempo(boundaryTime);
          applyMacros(deck, boundaryTime);
        }
        pendingTempo.scheduled = true;
      }
      if (beat >= pendingTempo.boundary) {
        clock = { tempo: pendingTempo.bpm, anchorTime: boundaryTime, beat0: pendingTempo.boundary };
        debugLog('tempo', pendingTempo.bpm, 'applied at boundary', pendingTempo.boundary);
        pendingTempo = null;
      }
    }
    for (const deck of decks.values()) {
      // Pending deck source-tempo change — same two phases, no clock re-anchor.
      if (deck.pendingSourceTempo !== null) {
        const boundaryTime = beatToTime(clock, deck.pendingSourceTempo.boundary);
        if (!deck.pendingSourceTempo.scheduled && boundaryTime <= now + HORIZON_SEC) {
          deck.audio.setSourceTempo(deck.pendingSourceTempo.bpm);
          if (deck.deckPlaying) deck.audio.retempo(boundaryTime);
          deck.pendingSourceTempo.scheduled = true;
        }
        if (beat >= deck.pendingSourceTempo.boundary) {
          deck.tempo = deck.pendingSourceTempo.bpm;
          deck.dirtyState = true;
          debugLog('sourceTempo', deck.id, deck.pendingSourceTempo.bpm, 'applied at boundary', deck.pendingSourceTempo.boundary);
          deck.pendingSourceTempo = null;
        }
      }
      // schedule the audio transition ahead of the boundary (lookahead); the
      // the apply is a wall-clock time so a tempo re-anchor cannot shift it
      if (deck.pendingBoundary !== null) {
        const boundaryTime = beatToTime(clock, deck.pendingBoundary);
        if (boundaryTime <= now + HORIZON_SEC) {
          scheduleTransition(deck, boundaryTime);
          deck.applyAt = boundaryTime;
          deck.pendingBoundary = null;
        }
      }
      // apply the transition once the boundary time has passed
      if (deck.applyAt !== null && now >= deck.applyAt) {
        applyTransition(deck);
        deck.applyAt = null;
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
      togglePart(deck, action.partName, action.on);
      break;
    case 'moveDeckMacroKnob':
      moveKnob(deck, action.slug, action.value);
      break;
    case 'setDeckMacros':
      setDeckMacros(deck, action.macros);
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
    for (const deck of decks.values()) {
      deck.audio.setTargetTempo(tempo);
      applyMacros(deck);
    }
    updateStore();
    return;
  }
  pendingTempo = { bpm: tempo, boundary: nextBoundary(nowBeat(clock, nowFn()), globalPhrase()), scheduled: false };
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
      macros: [],
      knob: {},
      deckTriggered: false,
      deckPlaying: false,
      pendingBoundary: null,
      applyAt: null,
      pendingSourceTempo: null,
      level: 1,
      loadSeq: 0,
      dirtyState: true,
      cachedState: null,
    };
    decks.set(config.deckId, deck);
  }
  return {
    dispatch: dispatchAction,
    dispose() {
      if (deck) deck.loadSeq++; // invalidate any in-flight audio load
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
