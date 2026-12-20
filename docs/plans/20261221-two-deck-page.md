# Plan: two-deck page

## Goal

A two-deck performance page: two deck widgets, each with a drycell picker, Play, a tempo control and a level fader. Both decks play synced to one shared transport clock, with a global tempo control (50–200 bpm). This exercises the multi-deck paths a single deck cannot reach (resume quantize, stop-when-last) and is the test surface for the shared clock.

## Tempo model

This is the key decision — the current engine has one tempo and no time-stretch.

- Global tempo is the transport clock tempo (50–200 bpm). The beat grid, phrase boundaries and all trigger quantization derive from it.
- Each deck has a source tempo: the bpm its audio was recorded at, defaulting to the sidecar `bpm`, editable (50–200). It is the deck's own tempo control.
- A deck's audio is time-stretched to the global tempo: each copy's `playbackRate = global / source`. Buffer offsets and the stretch ratio use the source tempo; wall-time durations (loop body, tail, copy scheduling) use the global tempo.
- Changing the global tempo mid-play re-anchors the clock so the current beat is preserved (the grid scales; audio continues in phase). Changing a deck's source tempo re-stretches its playing copies.

Assumed: decks are always synced to the global tempo (that is the point of the page). If instead a deck should play at its own speed until "synced", that is a different model — flag it during review if wanted.

## Playback model

- Transport runs while at least one deck is playing; stops when the last deck stops (already implemented).
- Phrase = the longest loop across active decks (already: `globalPhrase`), so both decks' triggers land on one grid.
- Cold start anchors beat 0; a deck joining a running clock quantizes to the next phrase boundary (already implemented).
- Level: per-deck master gain (`DeckAudio.setLevel`, already exists).

## Engine changes

- Transport tempo becomes settable: `setTransportTempo(bpm)` (50–200). If the transport is running, re-anchor: `clock = { tempo: new, anchorTime: now, beat0: currentBeat }`.
- `DeckAudio` tracks two tempos: `sourceBpm` (existing `setTiming`) and `targetBpm` (new `setTargetTempo`, called from the controller on transport tempo changes and at cold start).
  - `scheduleCopySource` sets `src.playbackRate = targetBpm / sourceBpm`.
  - `startSec` (buffer offset) uses `sourceBpm`; `bodySec`/`tailSec` (wall durations) use `targetBpm`. The pure `loopScheduler` keeps taking these as plain numbers, so its tests stay headless.
- Per-deck source tempo: a deck-level override of the sidecar bpm, applied through the same stretch math.

## State and commands

New actions (extending the `DeckAction` union, all verb-first):

```
{ type: 'setTransportTempo'; bpm: number }
{ type: 'setDeckSourceTempo'; deckId: string; bpm: number }
{ type: 'setDeckLevel'; deckId: string; level: number }
```

The snapshot gains the observables the page renders: transport `tempo`; per deck `sourceTempo` and `level`. Derived `visual` stays the single source for button states.

## UI

- New route `/decks` → `TwoDeckPage`.
- Global tempo control (50–200 bpm) at the top.
- Two `DeckSlot` components, each: a drycell picker (select from the `GET /api/drycells` index), the existing `Deck` component (waveform, Play, scene pills, perform knobs), a source-tempo control, a level fader.
- Each slot owns a `DeckController` (`createDeckController({ deckId })`); picking a drycell dispatches `loadDeckDrycell`. Unmounting disposes.
- Playback, trigger and pulse behaviour is whatever `Deck` already renders — no new state logic in the UI.

## Implementation

One commit each.

1. `setTransportTempo` + re-anchor; headless test for the re-anchor math (beat preserved across a tempo change).
2. `DeckAudio` two-tempo stretch (`playbackRate`, target/source durations); extend `test/deckAudio.test.ts` with a stretch case.
3. Actions + snapshot fields (`transport.tempo`, `deck.sourceTempo`, `deck.level`).
4. `/decks` route + `TwoDeckPage` + `DeckSlot` (picker, tempo, level); reuse `Deck`.
5. Verify: `npm test`, `npx tsc --noEmit` in both, `npm run build`; manual browser validation (sync, tempo change mid-play, two decks at different source bpm staying in phase, level isolation).

## Deferred

Tempo ramp/nudge, a "match to global" button, beat-grid/playhead display, cross-fade between decks, per-deck fx isolation tuning, hardware/MIDI mapping of tempo and faders.
