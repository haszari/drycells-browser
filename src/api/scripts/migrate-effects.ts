// One-time effects schema migration for existing sidecars in DRYCELLS_DIR.
// New schema only: renames delay.timeBeats → time, reverb.size → character,
// rewrites macro target paths, and canonicalizes/rewrites changed files.
// Run from src/api: npx tsx scripts/migrate-effects.ts [--dry-run]

import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config/env';
import { canonicalize, SIDECAR_SUFFIX } from '../src/lib/drycellStore';
import { parseSidecar, stringifySidecar } from '../src/lib/yamlSidecar';
import { prefilterParamSpec, topLevelParamSpec, type FxKind } from '../../shared/effects';

type Rec = Record<string, any>;

function asRecord(v: unknown): Rec | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : null;
}

function migrateTarget(target: string): string {
  return target
    .replace(/\.delay\.timeBeats$/, '.delay.time')
    .replace(/\.reverb\.size$/, '.reverb.character')
    .replace(/\.delay\.mix$/, '.delay.wet')
    .replace(/\.reverb\.mix$/, '.reverb.wet');
}

function clampMappingRange(target: string, range: unknown): void {
  if (!Array.isArray(range) || range.length < 2) return;
  if (typeof range[0] !== 'number' || typeof range[1] !== 'number') return;
  const parts = target.split('.');
  if (parts.length < 3) return;
  const kind = parts[1] as FxKind;
  const rest = parts.slice(2);
  const spec = rest.length === 2 && rest[0] === 'filter' ? prefilterParamSpec(rest[1]) : topLevelParamSpec(kind, rest.join('.'));
  if (!spec || typeof spec.min !== 'number' || typeof spec.max !== 'number') return;
  range[0] = Math.min(spec.max, Math.max(spec.min, range[0]));
  range[1] = Math.min(spec.max, Math.max(spec.min, range[1]));
}

function migrateRaw(raw: Rec): void {
  if (Array.isArray(raw.effects)) {
    for (const effect of raw.effects) {
      const e = asRecord(effect);
      if (!e) continue;
      const delay = asRecord(e.delay);
      if (delay) {
        if (delay.time === undefined && delay.timeBeats !== undefined) delay.time = delay.timeBeats;
        delete delay.timeBeats;
        if (delay.wet === undefined && delay.mix !== undefined) delay.wet = delay.mix;
        delete delay.mix;
      }
      const reverb = asRecord(e.reverb);
      if (reverb) {
        if (reverb.character === undefined && reverb.size !== undefined) reverb.character = reverb.size;
        delete reverb.size;
        // Legacy decay was seconds (0.1–20); new normalized decay is 0–1 (%).
        if (typeof reverb.decay === 'number' && reverb.decay > 1) {
          reverb.decay = Math.min(1, reverb.decay / 8);
        }
        if (reverb.wet === undefined && reverb.mix !== undefined) reverb.wet = reverb.mix;
        delete reverb.mix;
      }
    }
  }
  const macros = Array.isArray(raw.macros) ? raw.macros : Array.isArray(raw.perform) ? raw.perform : [];
  for (const macro of macros) {
    const m = asRecord(macro);
    if (!m) continue;
    const mappings = Array.isArray(m.mappings) ? m.mappings : Array.isArray(m.map) ? m.map : [];
    for (const mapping of mappings) {
      const mm = asRecord(mapping);
      if (mm && typeof mm.target === 'string') {
        mm.target = migrateTarget(mm.target);
        clampMappingRange(mm.target, mm.range);
      }
    }
  }
}

const dryRun = process.argv.includes('--dry-run');
const dir = config.drycellsDir;
if (!fs.existsSync(dir)) {
  console.error(`drycells dir not found: ${dir}`);
  process.exit(1);
}

let changed = 0;
let scanned = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(SIDECAR_SUFFIX)).sort()) {
  scanned++;
  const full = path.join(dir, file);
  let raw: Rec | null = null;
  try {
    raw = asRecord(parseSidecar(fs.readFileSync(full, 'utf8')));
  } catch (e) {
    console.warn(`skip unreadable ${file}:`, e);
    continue;
  }
  if (!raw) continue;
  migrateRaw(raw);
  const out = stringifySidecar(canonicalize(raw, file)) + '\n';
  const before = fs.readFileSync(full, 'utf8');
  if (out === before) continue;
  changed++;
  console.log(`${dryRun ? 'would update' : 'update'}: ${file}`);
  if (!dryRun) fs.writeFileSync(full, out, 'utf8');
}
console.log(`${dryRun ? 'would change' : 'changed'} ${changed} of ${scanned} sidecars in ${dir}`);
