// Filename → hints (title / bpm / key). The filename is only a hint:
// the sidecar YAML is the single source of truth (D14).

export const AUDIO_EXT = /\.(wav|aif|aiff|mp3)$/i;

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
