# Plan: synced loop triggering & playback

## Goal

Robust, phrase-quantized looping with triggered/playing states, an isolated audio engine, and region tails. Implements the "Synched playback & triggering - within deck" TODO. Decisions recorded in `docs/decisions.md` D29–D31; terms in `DESIGN.md` Vocabulary.

## Playback model

- A loop region's `length` is the loop body; optional `tail` (beats) rings past the loop point (`start + length`). Absent = 0.
- Phrase = trigger grid: longest loop `length` in the drycell, clamped to `phrase.min`/`phrase.max` from `drycells.config.yml` (defaults 4/64). A control boundary only, never used to slice or restart audio.
- Transport = shared beat clock; runs while at least one deck is playing; stops when all stop; beat 0 anchors at cold start.
- Deck = player unit, playing or paused via Play. Play/pause is a deck-level trigger toggle, quantized to the next phrase boundary; cold start (transport stopped) is immediate.
- Every triggerable unit (deck, scene, future part) has two booleans, `triggered` (requested) and `playing` (sounding). At each phrase boundary `playing := triggered`, applied as a diff: start newly-selected regions, stop newly-deselected regions; shared regions keep looping. Four UI states derive from the pair: idle, armed (pulse), playing (lit), stopping (pulse dim).
- Loops are overlapping copies, never `AudioBufferSourceNode.loop`; 5 ms body fade-in, tail-end fade (50 ms / 15% / 1 beat), 15 ms stop fade.

## Architecture

Two layers: the audio engine is dumb, the drycell-aware logic sits above it.

Audio engine (dumb): beats↔seconds, the lookahead scheduler, and per-deck audio (buffer, sources, fx, master gain). Knows nothing about scenes, phrases, triggers or the drycell model. Its inputs are "loop this region from this exact time, with this tail" and "stop this region at this exact time".

Deck controller (smart): owns the drycell, derived scene groups, phrase and the triggered/playing state machine. Turns UI actions into engine calls at phrase boundaries.

```
src/ui/src/audio/
  transport.ts        shared beat clock (dumb)
  scheduler.ts        worker lookahead tick (dumb)
  audioEngine.ts      AudioContext, buffer cache, per-deck DeckAudio, fx chains (dumb)
  loopScheduler.ts    overlapping body+tail copies + fade envelope (dumb)
  deckController.ts   drycell + scene groups + phrase + trigger state (zustand vanilla store)
  deckActions.ts      DeckAction union
  deckState.ts        snapshot types
```

Existing `engine.ts` helpers split: fx chain (`buildUnitChain`, `applyDrycell`, `mapKnob`) into `audioEngine.ts`; scene helpers (`sceneGroups`, `sceneSelection`, `scenesToPlay`) into `deckController.ts`. Module filenames are camelCase, matching the repo (`drycellStore.ts`, `categoryConfig.ts`).

## Commands

Two surfaces, one hierarchy. Actions are verb-first (`loadDeckDrycell`, `triggerDeck`, `moveDeckMacroKnob`), each scoped by `deckId` as its first param.

Deck lifecycle is imperative, not an action: the UI creates a deck controller on mount (`createDeckController({ deckId, engine, phraseConfig })`) and disposes it on unmount (`controller.dispose()`). Only runtime commands are dispatched.

Deck actions (UI → deck controller, drycell-aware, deckId-scoped, dispatched as data):

```typescript
type DeckAction =
  | { type: 'loadDeckDrycell';    deckId: string; d: Drycell }   // loads audio + metadata, recomputes scene groups + phrase
  | { type: 'triggerDeck';        deckId: string }
  | { type: 'untriggerDeck';      deckId: string }
  | { type: 'triggerDeckScene';   deckId: string; sceneGroupId: string; scene: string }
  | { type: 'moveDeckMacroKnob';  deckId: string; knobId: string; value: number }
```

Engine (deck controller → audio engine):

```typescript
interface AudioEngine {
  addDeck(deckId: string): DeckAudio   // create per-deck audio, keyed by deckId
}

interface DeckAudio {
  load(url: string): Promise<void>
  scheduleLoop(region: Region, when: number): void   // overlapping body+tail copies from `when`
  stopLoop(region: Region, when: number): void       // last copy plays its tail, then stops
  applyFx(effects: EffectUnit[]): void
  setMacroParam(target: string, value: number): void
  dispose(): void
}
```

Phrase limits are not an action. They are read once from `/api/config` and passed to the deck controller at init; the controller computes `phrase = clamp(longest loop length, min, max)`.

## State

Snapshot, read via selector subscriptions:

```typescript
{
  transport: {
    beat: number,
    phrase: number,
    running: boolean,
  },
  decks: [
    {
      id: string,
      triggered: boolean,
      playing: boolean,
      sceneGroups: [
        {
          id: string,
          scenes: [
            {
              scene: string,
              triggered: boolean,
              playing: boolean,
            },
          ],
        },
      ],
    },
  ],
}
```

## Two-deck flow

One shared `AudioEngine` (AudioContext + Transport + Scheduler); each deck widget holds its own controller + `DeckAudio`.

1. Mount: deck A mounts → `createDeckController({ deckId: 'song-a', engine, phraseConfig })` → controller A calls `engine.addDeck('song-a')` and registers its slice in the store. Deck B mounts → controller B, `engine.addDeck('song-b')`.
2. Load: UI dispatches `loadDeckDrycell('song-a', a)` → controller A loads audio (`DeckAudio.load`), applies fx/metadata, derives scene groups + phrase + default scene selection. Same for B.
3. Play A (cold start): `triggerDeck('song-a')` → A `triggered`. Transport stopped, so cold start: anchors beat 0 at now(+lookahead), starts; A flips `playing` and schedules its selected regions' loops at beat 0.
4. Play B (resume): `triggerDeck('song-b')` → B `triggered`. Transport already running, so B waits for the next phrase boundary of the shared clock, then flips `playing` and schedules its loops. A and B now play in sync.
5. Scene change A: `triggerDeckScene('song-a', sceneGroupId, scene)` → at the next phrase boundary, diff transition: stop A's old-scene regions (tails ring), start the new scene's regions; un-scened regions keep looping.
6. Stop B: `untriggerDeck('song-b')` → B stops its regions at the next boundary (tails ring), `playing` false; transport keeps running (A still playing).
7. Stop A: `untriggerDeck('song-a')` → A stops at the boundary; no deck playing, Transport stops.
8. Unmount: deck A unmounts → `controllerA.dispose()` → `DeckAudio.dispose()` frees nodes; store drops deck A. Same for B.

Each deck widget reads only its own slice via selectors; transport `beat`/`running` is shared.

## deckId, sceneGroupId, multi-deck

- `deckId` is an opaque string — the drycell slug, supplied by the UI, used only to route deck actions and key the engine's per-deck audio. The engine never reads drycell fields; it treats `deckId` as a map key. The deck controller is the only drycell-aware layer.
- `sceneGroupId` is the derived scene-group identifier `sceneGroups()` already emits (sorted category names joined by `|`, e.g. `bass|chords`). Stable per drycell, never authored; the UI uses it only to say which scene group a scene action targets, never to render.
- Engine PoV (multi-deck): one `AudioContext`, one `Transport`, one `Scheduler`; N `DeckAudio` objects on the shared clock. Transport runs while any deck is sounding. The engine has no notion of a "drycell".
- UI PoV (multi-deck): one deck widget per drycell, each with its own Play + scene pills and its own deck controller. All share tempo and phrase grid; decks play/pause independently. Future: global phrase = max longest-loop across active decks (kytaime `getPhraseLoop`); this iteration is single-deck, phrase from its own drycell.

## Schema / YAML

- Region gains `tail?: number` (beats); canonical order `id, type, start, length, tail, category, scene, label, disabled`; omitted when absent.
- `drycells.config.yml` gains `phrase: { min: 4, max: 64 }`, read via `/api/config`.

## Implementation

One commit each.

1. `tail` in schema: add to `Region` in `src/api/src/types.ts` and `src/ui/src/data/types.ts`; `REGION_ORDER` after `length` in `drycellStore.ts`. Headless `tsx` round-trip check.
2. Phrase config: built-in `drycells.config.yml`, `categoryConfig.ts`, `GET /api/config`, `CategoryConfig` mirror; `phraseBeats(d, limits)` pure helper (headless-tested).
3. `transport.ts`: beat↔seconds and `nextPhraseBoundary()` from `ctx.currentTime`; pure parts headless-tested.
4. `scheduler.ts`: worker `setInterval` 200 ms tick, schedule to `now + 300 ms`; hardcoded + env override.
5. `audioEngine.ts` + `loopScheduler.ts`: overlapping body+tail copies, 5 ms body fade-in, tail-end fade, per-deck `DeckAudio`. Reuse existing fx-chain code.
6. `deckController.ts` + `deckActions.ts` + `deckState.ts`: zustand vanilla store, `triggered`/`playing`, `dispatch`, diff transitions at phrase boundaries.
7. Rewire `Deck.tsx`/`DrycellPage.tsx`: dispatch actions, read via `useStore` selectors, render idle/armed/lit/stopping; knob keeps `moveDeckMacroKnob` with component-local drag value; solo audition via the copy scheduler (immediate, non-quantized).
8. Verify: `npx tsc --noEmit` in `src/api` and `src/ui`; `npm run build` in `src/ui`; headless checks (`canonicalize` tail, `phraseBeats`, transport math); manual browser validation of audio quality, click-free loops/tails, and feel.

## Follow-up: two-deck test screen

Once the single-deck loop/trigger core lands, add a minimal two-deck screen to exercise the shared transport — the paths a single deck cannot reach.

- Two deck widgets side by side; each has a drycell picker (load), Play, and a level fader.
- Level fader: `DeckAudio.setLevel(value)` → per-deck master gain (the engine already has one).
- Validates: resume quantize (deck B joins a running clock), stop-when-last (transport stops only after both decks stop), per-deck independence (fade one, other unaffected).

## Deferred

Instrument/part on-off, pickup notes and custom start/stop beats, stop-pos (cymbal-on-1), one-shot hits, playheads, Ableton Link, full multi-deck perform UI, per-region tail fade envelope, immediate "stop now", and scene-group mute (`untriggerDeckScene` — clearing a scene group's scene, the first step of part/layer triggering).

## Post-implementation notes

The architecture above held up; the scheduling mechanics needed four pivots during implementation. Details and rationale: `docs/decisions.md` D33 and `docs/architecture.md` "Realtime scheduling".

- Loop stops use a `stopAt` boundary — the scheduler never schedules a copy at/after it. The original "schedule ahead, cancel on stop" was fragile (`AudioBufferSourceNode.stop()` semantics, tick-ordering).
- A 200 ms tick overshoots a phrase boundary, so boundaries are captured at request time (`pendingBoundary`) and applied when the beat reaches them — never recomputed per tick.
- Transitions schedule their audio ahead of the boundary (lookahead) and flip observable state after it.
- Deck and scene visual state is derived once in the engine and exposed pre-computed (`visual`); the UI never re-derives from raw flags.
