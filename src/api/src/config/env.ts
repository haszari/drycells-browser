import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Walk up from this file looking for a .env (repo root).
function findEnvFile(startDir: string): string | null {
  let dir = startDir;
  for (;;) {
    const candidate = path.join(dir, '.env');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

const envFile = findEnvFile(__dirname);
if (envFile) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // no .env or unreadable — fall through to defaults
  }
}

const DEFAULT_DRYCELLS_DIR = path.join(
  os.homedir(),
  'Music',
  'Ableton',
  'User Library',
  'Samples',
  'drycells'
);

export const config = {
  drycellsDir: process.env.DRYCELLS_DIR || DEFAULT_DRYCELLS_DIR,
  apiPort: parseInt(process.env.API_PORT || '7615', 10),
  uiPort: parseInt(process.env.UI_PORT || '7614', 10),
};
