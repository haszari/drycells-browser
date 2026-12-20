// setInterval in a worker keeps ticking when the main thread is busy or the tab
// is backgrounded; the main thread does the actual audio scheduling on tick.

// `self` is DedicatedWorkerGlobalScope at runtime; cast to the shape we use
// (avoids pulling the webworker lib into the DOM-lib project).
const scope = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage: (message: unknown) => void;
  setInterval: (fn: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
};

let intervalId: number | null = null;

scope.onmessage = (e: MessageEvent) => {
  const data = e.data as { type: string; interval?: number };
  if (data.type === 'start') {
    if (intervalId === null) {
      intervalId = scope.setInterval(() => scope.postMessage('tick'), data.interval ?? 200);
    }
  } else if (data.type === 'stop') {
    if (intervalId !== null) {
      scope.clearInterval(intervalId);
      intervalId = null;
    }
  }
};
