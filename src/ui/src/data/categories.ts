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

// Config categories in order, plus any categories found in the drycell at runtime.
export function categoryOptions(config: CategoryConfig, extras: (string | undefined)[] = []): string[] {
  const names = config.categories.map((c) => c.name);
  for (const e of extras) {
    if (e && !names.includes(e)) names.push(e);
  }
  return names;
}
