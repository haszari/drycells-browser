// Lookahead scheduler heartbeat. Worker setInterval posts a tick; the callback
// schedules future audio on the main thread (AudioContext lives on the main thread).

// Robust to headless runs where import.meta.env is undefined.
const env = (import.meta as { env?: Record<string, string | undefined> }).env;
const TICK_MS = Number(env?.VITE_SCHED_TICK_MS ?? 200);
const LOOKAHEAD_MS = Number(env?.VITE_SCHED_LOOKAHEAD_MS ?? 100);

// How far ahead of "now" the engine schedules: the tick interval plus a margin.
export const HORIZON_SEC = (TICK_MS + LOOKAHEAD_MS) / 1000;

let worker: Worker | null = null;
let callback: (() => void) | null = null;

export function startScheduler(cb: () => void): void {
  if (worker) return;
  callback = cb;
  if (typeof Worker === 'undefined') return; // headless tests drive ticks manually
  worker = new Worker(new URL('./scheduler.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent) => {
    if (e.data === 'tick') callback?.();
  };
  worker.postMessage({ type: 'start', interval: TICK_MS });
}

export function stopScheduler(): void {
  if (!worker) return;
  worker.postMessage({ type: 'stop' });
  worker.terminate();
  worker = null;
  callback = null;
}
