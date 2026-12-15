import fs from 'node:fs';
import path from 'node:path';
import { AUDIO_EXT, parseHints, slugify } from './filename';
import { parseSidecar, stringifySidecar } from './yamlSidecar';
import type { Drycell, DrycellMeta, Instrument } from '../types';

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
  version: 1,
  drycell: {
    slug: '',
    title: '',
    bpm: null,
    key: null,
    tags: [],
    firstBeatSec: 0,
  },
  instruments: {},
  regions: [],
  perform: [],
};

function asRecord(v: unknown): Record<string, any> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {};
}

// Rebuild in canonical key order with defaults. Lenient on input.
export function canonicalize(raw: unknown): Drycell {
  const r = asRecord(raw);
  const meta = asRecord(r.drycell);
  const metaTitle = typeof meta.title === 'string' ? meta.title : '';

  const instruments: Drycell['instruments'] = {};
  const rawInstruments = asRecord(r.instruments);
  for (const [name, inst] of Object.entries(rawInstruments)) {
    const fx = asRecord(asRecord(inst).fx);
    instruments[name as keyof Drycell['instruments']] = { fx } as Instrument;
  }

  const regions = Array.isArray(r.regions) ? r.regions : [];
  const perform = Array.isArray(r.perform) ? r.perform : [];

  return {
    version: typeof r.version === 'number' ? r.version : 1,
    drycell: {
      slug: typeof meta.slug === 'string' ? meta.slug : slugify(metaTitle),
      title: metaTitle,
      bpm: typeof meta.bpm === 'number' ? meta.bpm : null,
      key: typeof meta.key === 'string' ? meta.key : null,
      tags: Array.isArray(meta.tags) ? meta.tags.filter((t: unknown) => typeof t === 'string') : [],
      firstBeatSec: typeof meta.firstBeatSec === 'number' ? meta.firstBeatSec : 0,
    },
    instruments,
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
