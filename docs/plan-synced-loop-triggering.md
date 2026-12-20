# Plan: synced loop triggering & playback

Robust, phrase-quantized looping with `triggered`/`playing` states, an isolated audio engine, and `tail` support. Decisions recorded in `docs/decisions.md` D29–D31; domain terms in `DESIGN.md` Vocabulary.

## Locked design (summary)

- **Tail**: region `length` = loop body; optional `tail` (beats) rings past the loop point (`start + length`). Absent = 0.
- **Phrase**: trigger grid = longest loop `length`, clamped to `phrase.min`/`phrase.max` from `drycells.config.yml` (defaults 4/64). A control boundary, not a rendering boundary.
- **Transport**: shared beat clock; runs while ≥1 deck playing; stops when all stop; beat 0 anchors at cold start.
- **Deck**: playing/paused via Play button; a deck-level trigger toggle quantized to phrase (cold start immediate).
- **Trigger model**: units (deck, scene, future part) carry `triggered` + `playing`; `playing := triggered` at each phrase boundary, applied as a diff (no re-attack of shared regions). Four UI states: idle / armed (pulse) / playing (lit) / stopping (pulse dim).
- **Scheduler**: lookahead — worker `setInterval` 200 ms, ~100 ms lookahead; loops are overlapping copies (no `AudioBufferSourceNode.loop`). Envelope: 5 ms body fade-in; tail-end fade (50 ms / 15% / 1 beat); 15 ms stop fade.
- **Engine↔UI**: Zustand vanilla store; commands as typed `EngineAction` via `dispatch`; state via selectors. Knob = live-param fast path (no snapshot round-trip).

## Engine shape

```
engine/
  transport.ts     // beat clock: { tempo, anchorTime, beat0 }, nowBeat(), nextPhraseBoundary()
  scheduler.ts     // worker timer + lookahead tick; schedules copies/transitions
  store.ts         // zustand vanilla: { transport, decks[] }, dispatch(EngineAction)
  loop.ts          // overlapping body+tail copy scheduling + fade envelope
  engine.ts        // DrycellDeck: fx chains, perform, source/chain management (existing, adapted)
  actions.ts       // EngineAction union
  types.ts         // engine state snapshot types
```

`Dispatch` action union (start):

```
type EngineAction =
  | { type: 'load'; deckId; url }
  | { type: 'applyDrycell'; deckId; d }
  | { type: 'triggerDeck' | 'untriggerDeck'; deckId }
  | { type: 'triggerScene' | 'untriggerScene'; deckId; scopeKey; scene? }
  | { type: 'perform'; deckId; knobId; value }
  | { type: 'setPhraseLimits'; min; max }
  | { type: 'dispose'; deckId }
```

Snapshot:

```
{ transport: { beat, phrase, running },
  decks: [{ id, deck: { triggered, playing }, scopes: [{ key, scenes: [{ scene, triggered, playing }] }] }] }
```

## Implementation order (one commit each)

1. **`tail` in schema.** Add `tail?: number` to `Region` in `src/api/src/types.ts` and `src/ui/src/data/types.ts`; add `tail` to `REGION_ORDER` (after `length`) in `drycellStore.ts` canonicalize. Optional — emitted only when present. Headless `tsx` check: `tail` round-trips, key order correct, absent `tail` omitted.
2. **Phrase config.** Add `phrase: { min: 4, max: 64 }` to the built-in `drycells.config.yml`, read it in `categoryConfig.ts`, expose in `GET /api/config` and the `CategoryConfig` mirror. `phraseBeats(d, limits)` helper in the engine (pure, headless-testable).
3. **Transport clock.** `transport.ts`: anchor/beat math from `ctx.currentTime`; `nextPhraseBoundary()`. Pure helpers headless-tested (beat↔time, boundary rounding).
4. **Scheduler heartbeat.** Worker `setInterval` (200 ms) posting a tick; engine schedules to `now + 300 ms`. Tick values hardcoded with env override (`VITE_*`), not yml.
5. **Trigger store.** `store.ts` (zustand vanilla) + `actions.ts`: transport + deck/scene units with `triggered`/`playing`; `dispatch` mutates state; `getState`/`subscribe`. Unit abstraction deck ⊃ scope/scene ⊃ region; deck + scene only.
6. **Loop copy scheduler.** `loop.ts`: per playing region, emit overlapping copies (body + tail) at exact times; 5 ms body fade-in; tail-end fade rule; phase-aligned at the boundary.
7. **Diff transitions.** At each phrase boundary, resolve `playing := triggered` per unit as a diff: start newly-in-scene, stop newly-out-of-scene; shared regions untouched. Reuse `scenesToPlay`/`sceneScopes` to resolve regions.
8. **Rewire Deck engine.** Keep `applyDrycell`/fx-chain/`setPerform` logic; drop `playLoops`/`playRegion`/`stop` in favour of dispatch + scheduler. Solo audition = one region through the copy scheduler, immediate/non-quantized.
9. **UI wiring.** `DrycellPage`/`Deck` dispatch actions instead of calling `deck.playLoops(...)`; read state via `useStore` selectors; render idle/armed/lit/stopping states (armed = pulse on, stopping = pulse dim); scene pills trigger/untrigger; knob keeps fast-path `perform` dispatch with component-local drag value.
10. **Verify.** `npx tsc --noEmit` in `src/api` and `src/ui`; `npm run build` in `src/ui`; headless `tsx` checks for `canonicalize` (tail), `phraseBeats`, transport math. Manual browser validation for audio quality, click-free loops/tails, and feel — state plainly what is not verified.

## Deferred (explicit)

Instrument/part on-off, pickup notes & custom start/stop beats, stop-pos (cymbal-on-1), one-shot hits, playheads, Ableton Link, multi-deck, per-region tail fade envelope, immediate "stop now" control.
