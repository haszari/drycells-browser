import fs from 'node:fs';
import path from 'node:path';
import { parseSidecar } from './yamlSidecar';

export const CONFIG_FILENAME = 'drycells.config.yml';

export interface CategoryConfig {
  colours: Record<string, string>;
  categories: { name: string; color: string }[];
}

// UI fallback for unknown categories; not a config/theme entry.
const FALLBACK_COLOR = '#d6268f';

// Source-of-truth defaults shipped with the app.
const DEFAULTS_FILE = path.join(__dirname, '..', 'config', CONFIG_FILENAME);

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function readConfigFile(file: string): Record<string, unknown> | null {
  try {
    return asRecord(parseSidecar(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

// Folder-level config, read fresh on each request so a browser reload picks up edits.
// A drycells.config.yml in the drycells folder replaces the built-in defaults entirely.
export function loadCategoryConfig(dir: string): CategoryConfig {
  const userFile = path.join(dir, CONFIG_FILENAME);
  const raw =
    (fs.existsSync(userFile) ? readConfigFile(userFile) : null) ?? readConfigFile(DEFAULTS_FILE) ?? {};

  const colours: Record<string, string> = {};
  const rawColours = asRecord(raw.colours);
  if (rawColours) {
    for (const [name, value] of Object.entries(rawColours)) {
      if (name && typeof value === 'string' && value.trim()) colours[name] = value.trim();
    }
  }

  const categories: CategoryConfig['categories'] = [];
  const rawCategories = asRecord(raw.categories);
  if (rawCategories) {
    for (const [name, colorName] of Object.entries(rawCategories)) {
      if (!name || typeof colorName !== 'string') continue;
      // category picks a name from the colours table; unknown name → UI fallback
      categories.push({ name, color: colours[colorName] ?? FALLBACK_COLOR });
    }
  }

  return { colours, categories };
}
