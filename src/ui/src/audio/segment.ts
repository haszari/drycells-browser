// Segmentation: silence/energy-gap detection + bar-grid snap (D9).
// Deterministic DSP, no ML. Parts are separated by silence; parts are
// integer bars at a known bpm. Drafts carry start/length only.

import { decodeBuffer } from './engine';

export interface DraftRegion {
  start: number; // beats
  length: number; // beats
}

const FRAME = 1024;
const BEATS_PER_BAR = 4;

export interface SegmentOptions {
  minGapSec?: number; // silence this long = a part boundary
  minSegSec?: number; // drop sound segments shorter than this
}

// Pure — testable without a browser.
export function detectRegions(
  data: Float32Array,
  sampleRate: number,
  bpm: number,
  firstBeatSec: number,
  opts: SegmentOptions = {}
): DraftRegion[] {
  const minGapSec = opts.minGapSec ?? 0.5;
  const minSegSec = opts.minSegSec ?? 0.15;

  const nFrames = Math.floor(data.length / FRAME);
  const rms = new Float32Array(nFrames);
  let maxRms = 0;
  for (let i = 0; i < nFrames; i++) {
    let s = 0;
    const base = i * FRAME;
    for (let j = 0; j < FRAME; j++) {
      const v = data[base + j];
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

  for (let i = 0; i < nFrames; i++) {
    const silent = rms[i] < threshold;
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
    segments.push({ startSec: segStart * secPerFrame, endSec: nFrames * secPerFrame });
  }

  // snap to bar grid
  const spb = 60 / bpm;
  const out: DraftRegion[] = [];
  for (const seg of segments) {
    const durSec = seg.endSec - seg.startSec;
    if (durSec < minSegSec) continue;
    const startBeat = (seg.startSec - firstBeatSec) / spb;
    const lenBeat = durSec / spb;
    const startSnap = Math.round(startBeat / BEATS_PER_BAR) * BEATS_PER_BAR;
    const lenSnap = Math.max(
      BEATS_PER_BAR,
      Math.round(lenBeat / BEATS_PER_BAR) * BEATS_PER_BAR
    );
    out.push({ start: startSnap, length: lenSnap });
  }
  return out;
}

export async function draftRegions(
  url: string,
  bpm: number,
  firstBeatSec: number,
  opts?: SegmentOptions
): Promise<DraftRegion[]> {
  const buffer = await decodeBuffer(url);
  return detectRegions(buffer.getChannelData(0), buffer.sampleRate, bpm, firstBeatSec, opts);
}
