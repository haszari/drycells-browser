// Shared beat clock (dumb). Tempo + anchor; beat/time math only.

export interface Transport {
  tempo: number; // bpm
  anchorTime: number; // AudioContext time (sec) of beat0
  beat0: number; // beat at anchorTime (normally 0)
}

export function nowBeat(t: Transport, ctxTime: number): number {
  return t.beat0 + ((ctxTime - t.anchorTime) * t.tempo) / 60;
}

export function beatToTime(t: Transport, beat: number): number {
  return t.anchorTime + ((beat - t.beat0) * 60) / t.tempo;
}

// Next phrase boundary at/after `beat` (beat is a multiple of phrase ⇒ itself).
export function nextBoundary(beat: number, phrase: number): number {
  if (phrase <= 0) return beat;
  return Math.max(0, Math.ceil(beat / phrase - 1e-6) * phrase);
}
