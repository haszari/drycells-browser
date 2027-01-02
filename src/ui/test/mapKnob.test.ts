// Headless checks for the macro curve mapping. Run: npx tsx test/mapKnob.test.ts
import { mapKnob } from '../src/audio/engine';

let failures = 0;
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function close(a: number, b: number, eps = 1e-3): boolean {
  return Math.abs(a - b) < eps;
}

// curve 0 is linear: midpoint maps to midpoint of the range
assert(close(mapKnob(0.5, undefined, [0, 1], 0), 0.5), 'curve 0 is linear');

// curve -10: slow start, fast end — at t=0.5 the value is well below 0.5
assert(close(mapKnob(0.5, undefined, [0, 1], -10), Math.pow(0.5, 10)), 'curve -10 is t^10 (slow start)');

// curve +10: fast start, slow end — at t=0.5 the value is well above 0.5
assert(close(mapKnob(0.5, undefined, [0, 1], 10), Math.pow(0.5, 0.1)), 'curve +10 is t^0.1 (fast start)');

// segment: the active part of the knob is remapped to the full 0..1 range
assert(close(mapKnob(0.25, [0.25, 0.75], [0, 1], 0), 0), 'segment start maps to range min');
assert(close(mapKnob(0.75, [0.25, 0.75], [0, 1], 0), 1), 'segment end maps to range max');
assert(close(mapKnob(0.5, [0.25, 0.75], [0, 1], 0), 0.5), 'segment midpoint maps to range midpoint');

// off-segment clamps at the segment end value
assert(close(mapKnob(0.0, [0.25, 0.75], [0, 1], 0), 0), 'below segment clamps to range min');
assert(close(mapKnob(1.0, [0.25, 0.75], [0, 1], 0), 1), 'above segment clamps to range max');

// range maps onto the target param's value span
assert(close(mapKnob(0.5, undefined, [20, 120], 0), 70), 'range midpoint maps to param midpoint');

if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('mapKnob curve checks passed');
