import fs from 'node:fs';
import path from 'node:path';
import { parseSidecar } from './yamlSidecar';

export const CONFIG_FILENAME = 'drycells.config.yml';

export interface CategoryConfig {
  colours: Record<string, string>;
  categories: { name: string; color: string }[];
}

// Built-in fallback matches the repo's default tokens.
const DEFAULT_COLORS: Record<string, string> = {
  orange: '#e07820',
  blue: '#3268cc',
  red: '#d43434',
  green: '#3c9e42',
  purple: '#8b3fae',
  cyan: '#2ba0a0',
  yellow: '#c9a72a',
};

// UI fallback for unknown categories; not a config/theme entry.
const FALLBACK_COLOR = '#d6268f';

const DEFAULT_CATEGORIES: Record<string, string> = {
  drums: 'orange',
  bass: 'blue',
  lead: 'red',
  chords: 'green',
  sfx: 'purple',
  hit: 'cyan',
  sample: 'yellow',
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

// Folder-level config, read fresh on each request so a browser reload picks up edits.
export function loadCategoryConfig(dir: string): CategoryConfig {
  let raw: Record<string, unknown> | null = null;
  try {
    const text = fs.readFileSync(path.join(dir, CONFIG_FILENAME), 'utf8');
    raw = asRecord(parseSidecar(text));
  } catch {
    raw = null;
  }

  const colours: Record<string, string> = { ...DEFAULT_COLORS };
  const rawColours = raw ? asRecord(raw.colours) : null;
  if (rawColours) {
    for (const [name, value] of Object.entries(rawColours)) {
      if (name && typeof value === 'string' && value.trim()) colours[name] = value.trim();
    }
  }
  let rawCategories = raw ? asRecord(raw.categories) : null;
  if (!rawCategories || Object.keys(rawCategories).length === 0) rawCategories = DEFAULT_CATEGORIES;

  const categories: CategoryConfig['categories'] = [];
  for (const [name, colorName] of Object.entries(rawCategories)) {
    if (!name || typeof colorName !== 'string') continue;
    // category picks a name from the colours table; unknown name → UI fallback
    categories.push({ name, color: colours[colorName] ?? FALLBACK_COLOR });
  }
  if (categories.length === 0) {
    for (const [name, colorName] of Object.entries(DEFAULT_CATEGORIES)) {
      categories.push({ name, color: colours[colorName] ?? FALLBACK_COLOR });
    }
  }

  return { colours, categories };
}
