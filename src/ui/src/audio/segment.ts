// Smart add: find the next onset after the last region and bar-snap it.
// Deterministic DSP, no ML. Parts are separated by silence; loops are integer
// bars at a known bpm.

import { decodeBuffer } from './engine';

const FRAME = 1024;
export const BEATS_PER_BAR = 4;

// Snap a beat position to the nearest bar (4/4).
export function snapToBar(beat: number): number {
  return Math.round(beat / BEATS_PER_BAR) * BEATS_PER_BAR;
}

// Next onset after a silence gap: skip any tail (sound before a gap) and the
// gap itself, then return the first onset beat. Null when the remainder is
// silent. Pure — testable without a browser.
export function detectNextOnset(
  data: Float32Array,
  sampleRate: number,
  bpm: number,
  firstBeatSec: number,
  fromSec: number
): number | null {
  const offsetSamples = Math.max(0, Math.floor(fromSec * sampleRate));
  const d = offsetSamples < data.length ? data.subarray(offsetSamples) : data;
  const nFrames = Math.floor(d.length / FRAME);
  if (nFrames < 1) return null;

  const rms = new Float32Array(nFrames);
  let maxRms = 0;
  for (let i = 0; i < nFrames; i++) {
    let s = 0;
    const base = i * FRAME;
    for (let j = 0; j < FRAME; j++) {
      const v = d[base + j];
      s += v * v;
    }
    rms[i] = Math.sqrt(s / FRAME);
    if (rms[i] > maxRms) maxRms = rms[i];
  }

  const threshold = Math.max(maxRms * 0.01, 1e-4);
  const secPerFrame = FRAME / sampleRate;
  const offsetSec = offsetSamples / sampleRate;

  let inGap = false;
  for (let i = 0; i < nFrames; i++) {
    if (rms[i] < threshold) {
      inGap = true;
    } else if (inGap) {
      const beat = (offsetSec + i * secPerFrame - firstBeatSec) / (60 / bpm);
      return Math.round(beat * 100) / 100;
    }
  }
  return null;
}

export async function nextOnsetBeat(
  url: string,
  bpm: number,
  firstBeatSec: number,
  fromSec: number
): Promise<number | null> {
  const buffer = await decodeBuffer(url);
  return detectNextOnset(buffer.getChannelData(0), buffer.sampleRate, bpm, firstBeatSec, fromSec);
}
