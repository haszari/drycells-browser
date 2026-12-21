import fs from 'node:fs';
import path from 'node:path';
import { parseSidecar, stringifySidecar } from './yamlSidecar';

export const CONFIG_FILENAME = 'drycells.config.yml';

export interface Phrase {
  min: number;
  max: number;
}

export interface CategoryConfig {
  colours: Record<string, string>;
  categories: { name: string; colour: string; color: string }[];
  tags: string[];
  phrase: Phrase;
}

// UI fallback for unknown categories; not a config/theme entry.
const FALLBACK_COLOR = '#d6268f';

// Source-of-truth defaults shipped with the app.
const DEFAULTS_FILE = path.join(__dirname, '..', 'config', CONFIG_FILENAME);

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

const DEFAULT_PHRASE: Phrase = { min: 4, max: 32 };

function parsePhrase(raw: unknown): Phrase {
  const rec = asRecord(raw);
  const min = rec && typeof rec.min === 'number' ? rec.min : DEFAULT_PHRASE.min;
  const max = rec && typeof rec.max === 'number' ? rec.max : DEFAULT_PHRASE.max;
  return { min, max };
}

function readConfigFile(file: string): Record<string, unknown> | null {
  try {
    return asRecord(parseSidecar(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

function userFile(dir: string): string {
  return path.join(dir, CONFIG_FILENAME);
}

interface RawConfig {
  colours: Record<string, string>;
  categories: { name: string; colour: string }[];
  tags: string[];
  phrase: Phrase;
}

function parseRaw(raw: Record<string, unknown>): RawConfig {
  const colours: Record<string, string> = {};
  const rawColours = asRecord(raw.colours);
  if (rawColours) {
    for (const [name, value] of Object.entries(rawColours)) {
      if (name && typeof value === 'string' && value.trim()) colours[name] = value.trim();
    }
  }
  const categories: { name: string; colour: string }[] = [];
  const rawCategories = asRecord(raw.categories);
  if (rawCategories) {
    for (const [name, colour] of Object.entries(rawCategories)) {
      if (name && typeof colour === 'string') categories.push({ name, colour: colour.trim() });
    }
  }
  const tags: string[] = [];
  const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
  for (const t of rawTags) {
    if (typeof t !== 'string') continue;
    const tag = t.trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return { colours, categories, tags, phrase: parsePhrase(raw.phrase) };
}

function readRaw(dir: string): RawConfig {
  const file = userFile(dir);
  const raw = (fs.existsSync(file) ? readConfigFile(file) : null) ?? readConfigFile(DEFAULTS_FILE) ?? {};
  return parseRaw(raw);
}

function resolve(raw: RawConfig): CategoryConfig {
  return {
    colours: raw.colours,
    categories: raw.categories.map((c) => ({
      name: c.name,
      colour: c.colour,
      color: raw.colours[c.colour] ?? FALLBACK_COLOR,
    })),
    tags: raw.tags,
    phrase: raw.phrase,
  };
}

// Folder-level config, read fresh on each request so a browser reload picks up edits.
// A drycells.config.yml in the drycells folder replaces the built-in defaults entirely.
export function loadCategoryConfig(dir: string): CategoryConfig {
  return resolve(readRaw(dir));
}

// Persist the user config: colours table + ordered category → colour-name map.
export function saveCategoryConfig(dir: string, input: unknown): CategoryConfig {
  const body = asRecord(input) ?? {};
  const current = readRaw(dir);

  const colours: Record<string, string> = {};
  const rawColours = asRecord(body.colours);
  if (rawColours) {
    for (const [name, value] of Object.entries(rawColours)) {
      if (name && typeof value === 'string' && value.trim()) colours[name] = value.trim();
    }
  } else {
    Object.assign(colours, current.colours);
  }

  let inputCats: { name: string; colour: string }[] = [];
  if (Array.isArray(body.categories)) {
    for (const item of body.categories) {
      const rec = asRecord(item);
      if (!rec) continue;
      const name = typeof rec.name === 'string' ? rec.name.trim() : '';
      const colour = typeof rec.colour === 'string' ? rec.colour.trim() : '';
      if (name) inputCats.push({ name, colour });
    }
  } else {
    const map = asRecord(body.categories);
    if (map) {
      for (const [name, colour] of Object.entries(map)) {
        if (name && typeof colour === 'string' && colour.trim()) inputCats.push({ name, colour: colour.trim() });
      }
    }
  }
  if (!Array.isArray(body.categories) && !asRecord(body.categories)) inputCats = current.categories;

  const seen = new Set<string>();
  const categories: Record<string, string> = {};
  for (const c of inputCats) {
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    categories[c.name] = c.colour;
  }

  const tags: string[] = [];
  if (Array.isArray(body.tags)) {
    for (const t of body.tags) {
      if (typeof t !== 'string') continue;
      const tag = t.trim();
      if (tag && !tags.includes(tag)) tags.push(tag);
    }
  } else {
    tags.push(...current.tags);
  }

  const phrase = parsePhrase(asRecord(body.phrase) ?? current.phrase);

  const out = { colours, categories, tags, phrase };
  fs.writeFileSync(userFile(dir), stringifySidecar(out) + '\n', 'utf8');
  return loadCategoryConfig(dir);
}
