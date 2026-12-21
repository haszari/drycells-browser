// Reusable fakes for deterministic headless tests of the audio engine.
// A FakeAudioContext records source starts/stops; a virtual clock only moves
// when the test moves it.

export class FakeSource {
  buffer: unknown = null;
  started: { when: number; offset: number } | null = null;
  stopped: number | null = null;
  connectedTo: unknown = null;
  playbackRate = { value: 1 };
  start(when: number, offset: number): void {
    this.started = { when, offset };
  }
  stop(when: number): void {
    this.stopped = when;
  }
  connect(node: unknown): void {
    this.connectedTo = node;
  }
}

export class FakeGain {
  events: { method: 'set' | 'ramp'; time: number; value: number }[] = [];
  gain = {
    value: 1,
    setValueAtTime: (v: number, t = 0) => {
      this.events.push({ method: 'set', time: t, value: v });
    },
    linearRampToValueAtTime: (v: number, t = 0) => {
      this.events.push({ method: 'ramp', time: t, value: v });
    },
    cancelScheduledValues: (t: number) => {
      // real semantics: drop events at/after t, keep earlier ones
      this.events = this.events.filter((e) => e.time < t);
    },
  };
  connect(): void {}
  disconnect(): void {}
}

export class FakeAudioContext {
  currentTime = 0;
  destination = {};
  sources: FakeSource[] = [];
  resume(): Promise<void> {
    return Promise.resolve();
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createGain(): FakeGain {
    return new FakeGain();
  }
  createBuffer(): unknown {
    return {};
  }
}

// A clock the test advances by hand.
export function makeClock(start = 0): { now: () => number; advance: (sec: number) => number } {
  let t = start;
  return {
    now: () => t,
    advance: (sec: number) => {
      t += sec;
      return t;
    },
  };
}
