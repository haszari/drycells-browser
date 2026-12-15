import fs from 'node:fs';
import path from 'node:path';
import { AUDIO_EXT, parseHints, slugify } from './filename';
import { parseSidecar, stringifySidecar } from './yamlSidecar';
import type { CategoryName, Channel, Drycell, DrycellMeta, EffectUnit, Region } from '../types';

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
    .filter((e) => e.isFile() && AUDIO_EXT.test(e.name))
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
    tags: Array.isArray(m.tags) ? m.tags.filter((t: unknown) => typeof t === 'string') : [],
    firstBeatSec: typeof m.firstBeatSec === 'number' ? m.firstBeatSec : 0,
  };
}

// ---------- index (slug → file) ----------

export interface IndexItem extends DrycellMeta {
  audioFile: string;
  hasSidecar: boolean;
}

export function buildIndex(dir: string): IndexItem[] {
  const files = listAudioFiles(dir);
  const used = new Map<string, number>();
  const items: IndexItem[] = [];

  for (const audioFile of files) {
    const meta = metaFor(dir, audioFile);

    // dedupe slugs (two files resolving to the same slug)
    let slug = meta.slug || slugify(meta.title);
    const count = used.get(slug) ?? 0;
    used.set(slug, count + 1);
    if (count > 0) slug = `${slug}-${count + 1}`;

    items.push({
      ...meta,
      slug,
      audioFile,
      hasSidecar: readSidecar(dir, audioFile) !== null,
    });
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
    tags: [],
    firstBeatSec: 0,
  },
  channels: {},
  effects: [],
  regions: [],
  perform: [],
};

function asRecord(v: unknown): Record<string, any> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {};
}

// Rebuild in canonical key order with defaults. Lenient on input.
// Export/collapse: omit region.channel iff == id; drop empty channels/units.
export function canonicalize(raw: unknown): Drycell {
  const r = asRecord(raw);
  const meta = asRecord(r.drycell);
  const metaTitle = typeof meta.title === 'string' ? meta.title : '';

  // lane metadata (group only)
  const channels: Drycell['channels'] = {};
  const rawChannels = asRecord(r.channels);
  for (const [name, ch] of Object.entries(rawChannels)) {
    const chRec = asRecord(ch);
    if (typeof chRec.group !== 'string') continue; // drop group-less
    channels[name] = { group: chRec.group };
  }

  // independent effect units (flattened: effect kinds are direct keys)
  const effects: EffectUnit[] = [];
  const rawEffects = Array.isArray(r.effects) ? r.effects : [];
  const KIND_KEYS = ['filter', 'delay', 'reverb'];
  for (const e of rawEffects) {
    const eRec = asRecord(e);
    const unit: EffectUnit = {};
    // exactly one target; category wins if both present (lenient); accept legacy 'instrument'
    const cat = typeof eRec.category === 'string' ? eRec.category : typeof eRec.instrument === 'string' ? eRec.instrument : null;
    if (cat) unit.category = cat as CategoryName;
    else if (typeof eRec.channel === 'string') unit.channel = eRec.channel;
    else continue; // no target — drop
    for (const kind of KIND_KEYS) {
      const p = asRecord(eRec[kind]);
      if (Object.keys(p).length > 0) (unit as Record<string, unknown>)[kind] = p;
    }
    if (!unit.filter && !unit.delay && !unit.reverb) continue; // no effects — drop
    effects.push(unit);
  }

  // canonical region key order: required/standard first, optional/custom later.
  // Unknown (custom) keys are preserved, after the known ones.
  const REGION_ORDER = ['id', 'type', 'start', 'length', 'category', 'channel', 'scene', 'label', 'disabled'];
  const rawRegions = Array.isArray(r.regions) ? r.regions : [];
  const regions: Region[] = rawRegions.map((rr) => {
    const rec = asRecord(rr);
    // legacy `instrument` → `category`
    if (rec.category === undefined && typeof rec.instrument === 'string') rec.category = rec.instrument;
    delete rec.instrument;
    const out: Record<string, unknown> = {};
    for (const k of REGION_ORDER) {
      if (rec[k] !== undefined) out[k] = rec[k];
    }
    for (const [k, v] of Object.entries(rec)) {
      if (!REGION_ORDER.includes(k)) out[k] = v; // custom fields last
    }
    if (typeof out.channel === 'string' && out.channel === out.id) {
      delete out.channel; // collapse: loop is its own channel
    }
    return out as unknown as Region;
  });

  const perform = Array.isArray(r.perform) ? r.perform : [];

  return {
    version: typeof r.version === 'number' ? r.version : 3,
    drycell: {
      slug: typeof meta.slug === 'string' ? meta.slug : slugify(metaTitle),
      title: metaTitle,
      bpm: typeof meta.bpm === 'number' ? meta.bpm : null,
      key: typeof meta.key === 'string' ? meta.key : null,
      firstBeatSec: typeof meta.firstBeatSec === 'number' ? meta.firstBeatSec : 0,
      tags: Array.isArray(meta.tags) ? meta.tags.filter((t: unknown) => typeof t === 'string') : [],
    },
    channels,
    effects,
    regions,
    perform,
  };
}

export function loadDrycell(dir: string, audioFile: string): Drycell {
  const meta = metaFor(dir, audioFile);
  const sidecar = readSidecar(dir, audioFile);
  const canonical = canonicalize(sidecar ?? {});
  canonical.drycell = { ...canonical.drycell, ...meta };
  return canonical;
}

export function saveDrycell(dir: string, audioFile: string, drycell: Drycell): Drycell {
  const canonical = canonicalize(drycell);
  // keep slug/title consistent with the canonical meta if absent
  if (!canonical.drycell.slug) canonical.drycell.slug = slugify(canonical.drycell.title);
  const out = stringifySidecar(canonical) + '\n';
  fs.writeFileSync(sidecarPathFor(dir, audioFile), out, 'utf8');
  return canonical;
}
