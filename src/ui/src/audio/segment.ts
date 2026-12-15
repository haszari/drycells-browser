// Segmentation: silence/energy-gap detection + bar-grid snap (D9).
// Deterministic DSP, no ML. Parts are separated by silence; loops are
// integer bars at a known bpm. Smart-guesses loop vs oneshot from length.

import { decodeBuffer } from './engine';
import type { RegionType } from '../data/types';

export interface DraftRegion {
  start: number; // beats
  length: number; // beats
  type: RegionType;
}

const FRAME = 1024;
const BEATS_PER_BAR = 4;
// shorter than this (in beats) = a one-shot, not a loop
const ONESHOT_MAX_BEATS = 4;

export interface SegmentOptions {
  minGapBeats?: number; // silence this long = a part boundary (tempo-relative)
  minSegSec?: number; // drop sound segments shorter than this
}

// Pure — testable without a browser.
// fromSec: only segment from this point onward (absolute time) — "guess remaining".
export function detectRegions(
  data: Float32Array,
  sampleRate: number,
  bpm: number,
  firstBeatSec: number,
  opts: SegmentOptions = {},
  fromSec = 0
): DraftRegion[] {
  const minGapBeats = opts.minGapBeats ?? 3.6; // 0.9 bar
  const minSegSec = opts.minSegSec ?? 0.3;
  const minGapSec = minGapBeats * (60 / bpm); // tempo-relative gap

  const offsetSamples = Math.max(0, Math.floor(fromSec * sampleRate));
  const d = offsetSamples > 0 && offsetSamples < data.length ? data.subarray(offsetSamples) : data;

  const nFrames = Math.floor(d.length / FRAME);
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
  const minGapFrames = Math.max(1, Math.floor(minGapSec / secPerFrame));

  // sound segments between silence gaps
  const segments: { startSec: number; endSec: number }[] = [];
  let inSound = false;
  let segStart = 0;
  let silentRun = 0;
  let lastSoundFrame = -1;

  for (let i = 0; i < nFrames; i++) {
    const silent = rms[i] < threshold;
    if (!silent) lastSoundFrame = i;
    silentRun = silent ? silentRun + 1 : 0;

    if (!inSound && !silent) {
      inSound = true;
      segStart = i;
    } else if (inSound && silentRun >= minGapFrames) {
      segments.push({
        startSec: segStart * secPerFrame,
        endSec: (i - silentRun + 1) * secPerFrame,
      });
      inSound = false;
    }
  }
  if (inSound) {
    // trim trailing silence from the final segment
    segments.push({
      startSec: segStart * secPerFrame,
      endSec: (lastSoundFrame + 1) * secPerFrame,
    });
  }

  // classify + snap: one-shots keep raw length; loops snap to the bar grid
  const spb = 60 / bpm;
  const offsetSec = offsetSamples / sampleRate;
  const out: DraftRegion[] = [];
  for (const seg of segments) {
    const durSec = seg.endSec - seg.startSec;
    if (durSec < minSegSec) continue;

    const startSecAbs = offsetSec + seg.startSec;
    const startBeat = (startSecAbs - firstBeatSec) / spb;
    const lenBeat = durSec / spb;

    if (lenBeat < ONESHOT_MAX_BEATS) {
      out.push({
        start: Math.round(startBeat * 100) / 100,
        length: Math.max(0.1, Math.round(lenBeat * 100) / 100),
        type: 'oneshot',
      });
    } else {
      out.push({
        start: Math.round(startBeat / BEATS_PER_BAR) * BEATS_PER_BAR,
        length: Math.max(BEATS_PER_BAR, Math.round(lenBeat / BEATS_PER_BAR) * BEATS_PER_BAR),
        type: 'loop',
      });
    }
  }
  return out;
}

export async function draftRegions(
  url: string,
  bpm: number,
  firstBeatSec: number,
  opts?: SegmentOptions,
  fromSec = 0
): Promise<DraftRegion[]> {
  const buffer = await decodeBuffer(url);
  return detectRegions(buffer.getChannelData(0), buffer.sampleRate, bpm, firstBeatSec, opts, fromSec);
}
