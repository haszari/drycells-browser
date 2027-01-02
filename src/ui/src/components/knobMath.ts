// Shared geometry/math for rotary controls (regular Knob, MappedParamKnob).
export const START_ANGLE = -135;
export const SWEEP = 270;
export const FULL_RANGE_PX = 200;
export const FLASH_MS = 700;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function snap(v: number, step?: number): number {
  if (!step || step <= 0) return Math.round(v * 1000) / 1000;
  return Math.round(v / step) * step;
}

export function toNorm(v: number, min: number, max: number, log: boolean): number {
  if (log && min > 0) {
    return clamp(Math.log(v / min) / Math.log(max / min), 0, 1);
  }
  return clamp((v - min) / (max - min), 0, 1);
}

export function fromNorm(n: number, min: number, max: number, log: boolean): number {
  if (log && min > 0) return min * Math.pow(max / min, n);
  return min + n * (max - min);
}

export function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

export function knobGeometry(size: number) {
  const scale = size / 46;
  const bodyR = size / 2 - 5 * scale;
  const cx = size / 2;
  const cy = size / 2;
  const dotR = 3.4;
  const dotPathR = bodyR - 3 * scale - dotR;
  return { scale, bodyR, cx, cy, dotR, dotPathR };
}
