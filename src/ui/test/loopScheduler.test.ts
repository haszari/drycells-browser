// Headless tests for the pure loop scheduler. Run: npx tsx test/loopScheduler.test.ts
import {
  advanceCopies,
  stopLoop as planStop,
  isFinished,
  type LoopState,
} from '../src/audio/loopScheduler';

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

// A 16-beat loop: bodySec 8s, no tail. Copies at 8s, 16s, 24s, ...
function makeLoop(stopAt: number | null = null): LoopState {
  return { nextCopyTime: 8, bodySec: 8, tailSec: 0, tailFadeSec: 0, stopAt, copies: [] };
}

// 1. schedules the first copy when it falls within the horizon
{
  const s = makeLoop();
  const scheduled = advanceCopies(s, 7.8, 0.3, 0.015);
  assert(scheduled.length === 1 && scheduled[0].start === 8, 'advanceCopies schedules first copy at 8s');
  assert(s.nextCopyTime === 16, 'nextCopyTime advances to 16s');
}

// 2. a stop before the boundary means the copy at the boundary is NEVER scheduled
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8; nextCopyTime 16
  planStop(s, 16, 15.5, 0.125); // stop at 16s, requested at 15.5s
  const scheduled = advanceCopies(s, 15.5, 0.3, 0.015);
  assert(scheduled.length === 0, 'no copy scheduled at/after the stop boundary');
}

// 3. mid-body stop → a single fade at the boundary
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8 (body 8..16)
  const fades = planStop(s, 12, 11.5, 0.125); // stop mid-body at 12s
  assert(fades.length === 1 && fades[0].from === 12, 'mid-body stop fades at the boundary');
}

// 4. late stop (copy already started) → fade from now, not a hard cancel
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8
  advanceCopies(s, 15.8, 0.3, 0.015); // copy at 16
  const fades = planStop(s, 16, 16.1, 0.125); // stop requested late (16.1)
  assert(fades.some((f) => f.copy.start === 16 && f.from === 16.1), 'late-started copy fades from now');
}

// 5. finished once the stop is passed and copies have ended
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8 (body ends 16)
  planStop(s, 16, 15.5, 0.125);
  assert(!isFinished(s), 'not finished while a copy is still sounding');
  advanceCopies(s, 16.1, 0.3, 0.015); // prune the ended copy; nothing new (stop passed)
  assert(isFinished(s), 'finished after stop passed and copies ended');
}

// 6. a tail ring-out at the boundary must NOT fade — lenient stop, tails play
{
  const s = makeLoop();
  s.tailSec = 2;
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8: body 8–16, tail 16–18
  const fades = planStop(s, 16, 15.5, 0.125);
  assert(!fades.some((f) => f.copy.start === 8), 'tail copy rings out — no fade');
}

// 6b. a mid-body copy at the boundary still fades
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8, body 8–16
  const fades = planStop(s, 15, 14.5, 0.125);
  assert(fades.some((f) => f.copy.start === 8 && f.from === 15), 'mid-body copy fades at the boundary');
}

// 7. a copy already scheduled to start at/after the boundary must mute
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8
  advanceCopies(s, 15.9, 0.3, 0.015); // copy at 16, scheduled before the stop is known
  const fades = planStop(s, 16, 15.95, 0.125);
  const f = fades.find((x) => x.copy.start === 16);
  assert(f !== undefined && f.from === 16 && f.mute === true, 'ahead-scheduled copy at the boundary mutes');
  assert(!advanceCopies(s, 16.05, 0.3, 0.015).length, 'nothing scheduled after the stop');
}

// 7b. a mid-body copy fades from the region level, not muted
{
  const s = makeLoop();
  advanceCopies(s, 7.8, 0.3, 0.015); // copy at 8, body 8–16
  const f = planStop(s, 15, 14.5, 0.125).find((x) => x.copy.start === 8);
  assert(f !== undefined && f.mute === false, 'spanning copy fades, not mutes');
}

// 8. a copy whose body spans the stop carries its fade from scheduling time
{
  const s = makeLoop(12); // stop mid-copy of the first body (8–16)
  const scheduled = advanceCopies(s, 7.8, 0.3, 0.015);
  assert(scheduled[0].stopFadeAt === 12, 'spanning copy carries stopFadeAt');
  assert(!advanceCopies(s, 15.8, 0.3, 0.015).length, 'no copy scheduled at/after the stop');
}

if (failures) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log('loopScheduler: all tests passed');
