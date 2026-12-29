import fs from 'node:fs';
import path from 'node:path';
import { AUDIO_EXT, PLAYABLE_AUDIO_EXT, filenameVariant, parseHints, slugify } from './filename';
import { parseSidecar, stringifySidecar } from './yamlSidecar';
import { EFFECT_ORDER, EFFECT_ROW_KEYS, PREFILTER_PARAM_KEYS, isPrefilterKey } from '../../../shared/effects';
import type { CategoryName, Drycell, DrycellMeta, EffectUnit, Macro, MacroMapping, Region } from '../types';

export const SIDECAR_SUFFIX = '.drycell.yaml';

// ---------- paths ----------

export function audioPathFor(dir: string, audioFile: string): string {
  return path.join(dir, audioFile);
}

export function sidecarPathFor(dir: string, audioFile: string): string {
  return path.join(dir, audioFile + SIDECAR_SUFFIX);
}

// ---------- listing ----------

export function listAudioFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && PLAYABLE_AUDIO_EXT.test(e.name))
    .map((e) => e.name)
    .sort();
}

// ---------- metadata (sidecar = truth, filename = hint) ----------

export function readSidecar(dir: string, audioFile: string): any | null {
  const p = sidecarPathFor(dir, audioFile);
  if (!fs.existsSync(p)) return null;
  try {
    return parseSidecar(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function normaliseRating(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(5, Math.round(v)));
}

export function metaFor(dir: string, audioFile: string): DrycellMeta {
  const hints = parseHints(audioFile);
  const sidecar = readSidecar(dir, audioFile);
  const m: Record<string, any> = (sidecar && sidecar.drycell) || {};
  const title = typeof m.title === 'string' ? m.title : hints.title;
  return {
    slug: typeof m.slug === 'string' ? m.slug : slugify(title),
    title,
    bpm: typeof m.bpm === 'number' ? m.bpm : hints.bpm,
    key: typeof m.key === 'string' ? m.key : hints.key,
    rating: normaliseRating(m.rating),
    tags: Array.isArray(m.tags) ? m.tags.filter((t: unknown) => typeof t === 'string') : [],
    firstBeatSec: typeof m.firstBeatSec === 'number' ? m.firstBeatSec : 0,
  };
}

// ---------- index (slug → file) ----------

export interface IndexItem extends DrycellMeta {
  audioFile: string;
  hasSidecar: boolean;
  yml: boolean;
}

// Claim a unique slug: the plain candidate when free, else candidate + the
// filename's distinguishing bits (drumhits / beat / vocal sample …); numbers
// only as a last resort.
function claimSlug(base: string, audioFile: string, title: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  const variant = slugify(filenameVariant(audioFile, title));
  if (variant) {
    const withVariant = `${base}-${variant}`;
    if (!used.has(withVariant)) {
      used.add(withVariant);
      return withVariant;
    }
  }
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  const slug = `${base}-${n}`;
  used.add(slug);
  return slug;
}

export function buildIndex(dir: string): IndexItem[] {
  const files = listAudioFiles(dir);
  const raw = files.map((audioFile) => ({
    audioFile,
    meta: metaFor(dir, audioFile),
    sidecar: readSidecar(dir, audioFile),
  }));

  // Slug ownership: authored sidecar songs claim their slug first, then
  // sidecar-less files; within those the plain drycell file before its variants
  // (drumhits / beat / vocal sample …), so unusual files get unusual slugs.
  const authored = raw.filter((r) => r.sidecar !== null);
  const derived = raw
    .filter((r) => r.sidecar === null)
    .sort((a, b) => {
      const av = filenameVariant(a.audioFile, a.meta.title) ? 1 : 0;
      const bv = filenameVariant(b.audioFile, b.meta.title) ? 1 : 0;
      return av - bv || a.audioFile.localeCompare(b.audioFile);
    });

  const used = new Set<string>();
  const slugByFile = new Map<string, string>();
  for (const r of [...authored, ...derived]) {
    const base = r.meta.slug || slugify(r.meta.title);
    slugByFile.set(r.audioFile, claimSlug(base, r.audioFile, r.meta.title, used));
  }

  const items: IndexItem[] = raw.map((r) => ({
    ...r.meta,
    slug: slugByFile.get(r.audioFile) as string,
    audioFile: r.audioFile,
    hasSidecar: r.sidecar !== null,
    yml: r.sidecar !== null && Array.isArray(r.sidecar.regions) && r.sidecar.regions.length > 0,
  }));

  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.title, (counts.get(item.title) ?? 0) + 1);
  for (const item of items) {
    if ((counts.get(item.title) ?? 0) < 2) continue;
    const variant = filenameVariant(item.audioFile, item.title);
    if (variant) item.title = `${item.title} ${variant}`;
  }

  return items;
}

export function findBySlug(dir: string, slug: string): IndexItem | undefined {
  return buildIndex(dir).find((i) => i.slug === slug);
}

// ---------- canonical full drycell ----------

const EMPTY: Drycell = {
  version: 3,
  drycell: {
    slug: '',
    title: '',
    bpm: null,
    key: null,
    rating: 0,
    tags: [],
    firstBeatSec: 0,
  },
  effects: [],
  regions: [],
  macros: [],
};

function asRecord(v: unknown): Record<string, any> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {};
}

// Curve is a number -10..+10 (0 linear, negative slow→fast, positive fast→slow).
// Legacy named curves are accepted on import only (lin→0, exp→-3, log→+3);
// export always writes the number.
const CURVE_ALIASES: Record<string, number> = { lin: 0, exp: -3, log: 3 };

function normalizeCurve(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.min(10, Math.max(-10, v));
  if (typeof v === 'string' && v in CURVE_ALIASES) return CURVE_ALIASES[v];
  return 0;
}

function toPair(v: unknown): [number, number] | undefined {
  if (!Array.isArray(v) || v.length < 2) return undefined;
  const a = typeof v[0] === 'number' ? v[0] : NaN;
  const b = typeof v[1] === 'number' ? v[1] : NaN;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return [a, b];
}

function canonicalizeMapping(raw: unknown): MacroMapping | null {
  const rec = asRecord(raw);
  if (typeof rec.target !== 'string' || rec.target.length === 0) return null;
  const range = toPair(rec.range);
  if (!range) return null;
  const mapping: MacroMapping = { target: rec.target } as MacroMapping;
  const segment = toPair(rec.segment);
  if (segment) mapping.segment = segment;
  mapping.range = range;
  mapping.curve = normalizeCurve(rec.curve);
  if (rec.disabled === true) mapping.disabled = true;
  return mapping;
}

// Macros: accept `macros` (canonical) or legacy `perform`; per macro accept
// `slug` else `id` else slugified `name`; `mappings` else `map`. One slug per
// drycell (duplicates dropped, first wins).
function canonicalizeMacros(raw: unknown): Macro[] {
  if (!Array.isArray(raw)) return [];
  const out: Macro[] = [];
  const seen = new Set<string>();
  const seenTargets = new Set<string>();
  for (const p of raw) {
    const rec = asRecord(p);
    let slug =
      typeof rec.slug === 'string' && rec.slug.length > 0
        ? rec.slug
        : typeof rec.id === 'string' && rec.id.length > 0
          ? rec.id
          : typeof rec.name === 'string' && rec.name.length > 0
            ? slugify(rec.name)
            : '';
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const defaultVal = typeof rec.default === 'number' && Number.isFinite(rec.default) ? rec.default : 0.5;
    const rawMappings = Array.isArray(rec.mappings) ? rec.mappings : Array.isArray(rec.map) ? rec.map : [];
    const mappings = rawMappings
      .map(canonicalizeMapping)
      .filter((m): m is MacroMapping => m !== null)
      .filter((m) => {
        if (seenTargets.has(m.target)) return false; // one mapping per target across all macros
        seenTargets.add(m.target);
        return true;
      });
    if (mappings.length === 0) continue; // a macro needs at least one mapping
    out.push({ slug, default: Math.min(1, Math.max(0, defaultVal)), mappings });
  }
  return out;
}

// Rebuild in canonical key order with defaults. Lenient on input.
// Removed/legacy keys (`channel`, `channels`) are ignored on import and dropped on export.
export function canonicalize(raw: unknown, source?: string): Drycell {
  const r = asRecord(raw);
  const meta = asRecord(r.drycell);
  const metaTitle = typeof meta.title === 'string' ? meta.title : '';

  // independent effect units: level/filter/delay/reverb direct keys, target is category
  const effects: EffectUnit[] = [];
  const seenEffectTargets = new Set<string>();
  const rawEffects = Array.isArray(r.effects) ? r.effects : [];

  const normaliseEffectParams = (kind: string, p: Record<string, any>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const key of EFFECT_ROW_KEYS[kind as keyof typeof EFFECT_ROW_KEYS]) {
      if (isPrefilterKey(kind as keyof typeof EFFECT_ROW_KEYS, key)) {
        const rawFilter = p.filter;
        if (rawFilter && typeof rawFilter === 'object' && !Array.isArray(rawFilter)) {
          const pf = asRecord(rawFilter);
          const nested: Record<string, unknown> = {};
          for (const fk of PREFILTER_PARAM_KEYS) if (pf[fk] !== undefined) nested[fk] = pf[fk];
          for (const [fk, fv] of Object.entries(pf)) {
            if (!PREFILTER_PARAM_KEYS.includes(fk as (typeof PREFILTER_PARAM_KEYS)[number])) nested[fk] = fv;
          }
          if (Object.keys(nested).length > 0) out.filter = nested;
        }
      } else if (p[key] !== undefined) {
        out[key] = p[key];
      }
    }
    // unknown/custom keys last
    for (const [k, v] of Object.entries(p)) {
      if (!EFFECT_ROW_KEYS[kind as keyof typeof EFFECT_ROW_KEYS].includes(k)) out[k] = v;
    }
    return out;
  };

  for (const e of rawEffects) {
    const eRec = asRecord(e);
    const unit: EffectUnit = {};
    // target must be a category; accept legacy 'instrument'; channel targets dropped
    const cat = typeof eRec.category === 'string' ? eRec.category : typeof eRec.instrument === 'string' ? eRec.instrument : null;
    if (!cat) continue;
    // one effect unit per target: keep the first, warn on duplicates
    if (seenEffectTargets.has(cat)) {
      console.warn(
        `[drycells] duplicate effect unit for category "${cat}" ignored (one unit per category)${source ? ` in ${source}` : ''}`
      );
      continue;
    }
    seenEffectTargets.add(cat);
    unit.category = cat as CategoryName;
    for (const kind of EFFECT_ORDER) {
      const rawKind = eRec[kind];
      if (!rawKind || typeof rawKind !== 'object' || Array.isArray(rawKind)) continue;
      const out = normaliseEffectParams(kind, asRecord(rawKind));
      (unit as Record<string, unknown>)[kind] = out;
    }
    if (!EFFECT_ORDER.some((k) => (unit as Record<string, unknown>)[k] !== undefined)) continue;
    effects.push(unit);
  }

  // canonical region key order: required/standard first, optional/custom later.
  // Unknown (custom) keys are preserved, after the known ones.
  const REGION_ORDER = ['id', 'type', 'start', 'length', 'tail', 'category', 'scene', 'label', 'disabled'];
  const rawRegions = Array.isArray(r.regions) ? r.regions : [];
  const regions: Region[] = rawRegions.map((rr) => {
    const rec = asRecord(rr);
    // legacy `instrument` → `category`; removed `channel` ignored
    if (rec.category === undefined && typeof rec.instrument === 'string') rec.category = rec.instrument;
    delete rec.instrument;
    delete rec.channel;
    const out: Record<string, unknown> = {};
    for (const k of REGION_ORDER) {
      if (rec[k] !== undefined) out[k] = rec[k];
    }
    for (const [k, v] of Object.entries(rec)) {
      if (!REGION_ORDER.includes(k)) out[k] = v; // custom fields last
    }
    return out as unknown as Region;
  });

  const macros = canonicalizeMacros(Array.isArray(r.macros) ? r.macros : r.perform);

  return {
    version: typeof r.version === 'number' ? r.version : 3,
    drycell: {
      slug: typeof meta.slug === 'string' ? meta.slug : slugify(metaTitle),
      title: metaTitle,
      bpm: typeof meta.bpm === 'number' ? meta.bpm : null,
      key: typeof meta.key === 'string' ? meta.key : null,
      rating: normaliseRating(meta.rating),
      firstBeatSec: typeof meta.firstBeatSec === 'number' ? meta.firstBeatSec : 0,
      tags: Array.isArray(meta.tags) ? meta.tags.filter((t: unknown) => typeof t === 'string') : [],
    },
    effects,
    regions,
    macros,
  };
}

export function loadDrycell(dir: string, audioFile: string): Drycell {
  const meta = metaFor(dir, audioFile);
  const sidecar = readSidecar(dir, audioFile);
  const canonical = canonicalize(sidecar ?? {}, audioFile);
  canonical.drycell = { ...canonical.drycell, ...meta };
  return canonical;
}

export function saveDrycell(dir: string, audioFile: string, drycell: Drycell): Drycell {
  const canonical = canonicalize(drycell, audioFile);
  // keep slug/title consistent with the canonical meta if absent
  if (!canonical.drycell.slug) canonical.drycell.slug = slugify(canonical.drycell.title);
  const out = stringifySidecar(canonical) + '\n';
  fs.writeFileSync(sidecarPathFor(dir, audioFile), out, 'utf8');
  return canonical;
}
