// Dev-only logging: observes engine state while playing; stripped in prod.
// In a headless tsx run `import.meta.env` is undefined, so this is a no-op there.

const isDev =
  typeof import.meta !== 'undefined' && (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

export function debugLog(...args: unknown[]): void {
  if (isDev) console.log('[dc]', ...args);
}
