// Pure loop-copy scheduling — no Web Audio, no clock reads, deterministic.
// The loop never schedules a copy it would have to cancel: a stop marks a
// `stopAt` boundary, and advanceCopies() refuses to schedule at/after it.

export interface LoopCopy {
  start: number; // AudioContext sec this copy starts
  end: number; // AudioContext sec this copy stops
  stopFadeAt: number | null; // stop boundary inside this copy's body — fade there
}

export interface LoopState {
  nextCopyTime: number; // sec of the next copy start
  bodySec: number;
  tailSec: number;
  tailFadeSec: number;
  stopAt: number | null; // boundary at which the loop stops (null = keep looping)
  copies: LoopCopy[];
}

// Prune finished copies and schedule new ones up to the horizon — but never at
// or after `stopAt`. A copy whose body spans the stop boundary carries its own
// fade decision from scheduling time, so nothing is ever coordinated later.
export function advanceCopies(
  state: LoopState,
  now: number,
  horizon: number,
  stopFadeSec: number
): LoopCopy[] {
  state.copies = state.copies.filter((c) => c.end > now);
  const scheduled: LoopCopy[] = [];
  while (
    state.nextCopyTime < now + horizon &&
    (state.stopAt === null || state.nextCopyTime < state.stopAt)
  ) {
    const end =
      state.nextCopyTime + state.bodySec + state.tailSec + (state.tailFadeSec > 0 ? stopFadeSec : 0);
    const stopFadeAt =
      state.stopAt !== null && state.stopAt < state.nextCopyTime + state.bodySec
        ? state.stopAt
        : null;
    const copy = { start: state.nextCopyTime, end, stopFadeAt };
    state.copies.push(copy);
    scheduled.push(copy);
    state.nextCopyTime += state.bodySec;
  }
  return scheduled;
}

// Mark a stop at `when` (earliest stop wins). Returns the copies that must not
// play on: mid-body copies fade from the region level at the boundary
// (`mute: false`), copies already scheduled to start at/after it are muted
// outright (`mute: true` — a source starting past the boundary must never be
// heard). Copies in their tail at the boundary ring out — deliberate lenient
// stop, no fade. Nothing is "cancelled".
export function stopLoop(state: LoopState, when: number, now: number, fadeSec: number): { copy: LoopCopy; from: number; mute: boolean }[] {
  if (state.stopAt === null || when < state.stopAt) state.stopAt = when;
  const fades: { copy: LoopCopy; from: number; mute: boolean }[] = [];
  for (const c of state.copies) {
    if (c.start < when && when < c.start + state.bodySec) {
      fades.push({ copy: c, from: Math.max(when, now), mute: false });
    } else if (c.start >= when) {
      fades.push({ copy: c, from: Math.max(when, now), mute: true });
    }
  }
  return fades;
}

// The loop has passed its stop boundary and every copy has ended.
export function isFinished(state: LoopState): boolean {
  return state.stopAt !== null && state.nextCopyTime >= state.stopAt && state.copies.length === 0;
}
