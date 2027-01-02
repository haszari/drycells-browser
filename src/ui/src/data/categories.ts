import type { CategoryConfig } from './types';

export const FALLBACK_COLOR = '#d6268f';

// Known categories use their configured colour; unknown categories get a UI fallback hint colour.
export function categoryColor(config: CategoryConfig, name?: string): string | undefined {
  if (!name) return undefined;
  const hit = config.categories.find((c) => c.name === name);
  return hit?.color ?? FALLBACK_COLOR;
}

export function isKnownCategory(config: CategoryConfig, name?: string): boolean {
  return !!name && config.categories.some((c) => c.name === name);
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  const toHex = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + m)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function relativeLuminance(hex: string): number | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

// Theme contrast choice for text directly on a colour box: theme light
// (--surface) or dark (--ink), whichever has the higher WCAG contrast ratio.
export function contrastColor(background: string): 'var(--surface)' | 'var(--ink)' {
  const bg = relativeLuminance(background);
  const light = relativeLuminance('#f3edde');
  const dark = relativeLuminance('#3b3628');
  if (bg === null || light === null || dark === null) return 'var(--ink)';
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return ratio(bg, light) >= ratio(bg, dark) ? 'var(--surface)' : 'var(--ink)';
}

// Blend unique categories equally in HSL hue space. One category returns its
// exact configured colour; none returns the neutral surface token.
export function blendCategoryColors(config: CategoryConfig, categories: (string | null | undefined)[]): string {
  const unique = [...new Set(categories.filter((c): c is string => !!c))];
  if (unique.length === 0) return 'var(--surface)';
  if (unique.length === 1) return categoryColor(config, unique[0]) ?? FALLBACK_COLOR;
  const parsed = unique
    .map((name) => parseHex(categoryColor(config, name) ?? FALLBACK_COLOR))
    .filter((rgb): rgb is [number, number, number] => rgb !== null)
    .map(([r, g, b]) => rgbToHsl(r, g, b));
  if (parsed.length === 0) return 'var(--surface)';
  let sx = 0;
  let sy = 0;
  let s = 0;
  let l = 0;
  for (const [h, sat, light] of parsed) {
    const rad = (h * Math.PI) / 180;
    sx += Math.cos(rad);
    sy += Math.sin(rad);
    s += sat;
    l += light;
  }
  const hue = ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360;
  return hslToHex(hue, s / parsed.length, l / parsed.length);
}

// Config categories in order, plus any categories found in the drycell at runtime.
export function categoryOptions(config: CategoryConfig, extras: (string | undefined)[] = []): string[] {
  const names = config.categories.map((c) => c.name);
  for (const e of extras) {
    if (e && !names.includes(e)) names.push(e);
  }
  return names;
}
