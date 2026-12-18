// Filename → hints (title / bpm / key). The filename is only a hint:
// the sidecar YAML is the single source of truth (D14).

// Recognised audio containers (used for filename hints).
export const AUDIO_EXT = /\.(wav|aif|aiff|mp3)$/i;
// Containers the browser Web Audio decoder handles; AIFF fails in Chromium, so
// those files are hidden from the listing until decoded/transcoded elsewhere.
export const PLAYABLE_AUDIO_EXT = /\.(wav|mp3)$/i;

export interface FilenameHints {
  title: string;
  bpm: number | null;
  key: string | null;
}

// Descriptor tokens stripped from the title. Case-insensitive, whole-word.
const DESCRIPTOR =
  /(?:drycelll?|semi[\s-]?drycelll?|drum\s*hits|drumhits|vocal\s*sample|stem|samples\s*only|beat)/gi;

const KEY_RE = /^[A-G](?:#|b)?(?:maj|m)?$/i;

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-');
}

export function parseHints(filename: string): FilenameHints {
  const base = filename.replace(AUDIO_EXT, '').trim();

  let bpm: number | null = null;
  const bpmMatch = base.match(/(\d+(?:\.\d+)?)\s*bpm/i);
  if (bpmMatch) bpm = parseFloat(bpmMatch[1]);

  // Strip bpm token, then descriptor tokens.
  let title = base
    .replace(/(\d+(?:\.\d+)?)\s*bpm/gi, ' ')
    .replace(DESCRIPTOR, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // A remaining standalone key token is the key.
  let key: string | null = null;
  const tokens = title.split(' ');
  const last = tokens[tokens.length - 1];
  if (last && KEY_RE.test(last)) {
    key = last;
    title = tokens.slice(0, -1).join(' ').trim();
  }

  return { title: title || base, bpm, key };
}


// Distinguishing part of a filename for duplicate titles (e.g. "drumhits", "beat"); plain drycell marker omitted.
export function filenameVariant(filename: string, title: string): string {
  let base = filename.replace(AUDIO_EXT, '').trim();
  base = base.replace(/(\d+(?:\.\d+)?)\s*bpm/gi, ' ');
  const idx = base.toLowerCase().indexOf(title.toLowerCase());
  if (idx >= 0) base = `${base.slice(0, idx)} ${base.slice(idx + title.length)}`;
  return base
    .split(/\s+/)
    .filter((tok) => tok && !KEY_RE.test(tok) && !/^drycelll?$/i.test(tok))
    .join(' ')
    .trim();
}
