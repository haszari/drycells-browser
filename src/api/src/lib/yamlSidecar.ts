import { parseDocument, stringify } from 'yaml';

// Lenient import: take what is given, best-effort to JS.
export function parseSidecar(text: string): unknown {
  const doc = parseDocument(text);
  return doc.toJS();
}

// Canonical export: safest form (quoted strings, no line folding).
export function stringifySidecar(value: unknown): string {
  return stringify(value, {
    indent: 2,
    lineWidth: 0,
    defaultStringType: 'QUOTE_DOUBLE',
    defaultKeyType: 'PLAIN',
  });
}
