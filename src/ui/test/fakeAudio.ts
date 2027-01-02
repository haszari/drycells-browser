// Reusable fakes for deterministic headless tests of the audio engine.
// A FakeAudioContext records source starts/stops, node creation and the
// connect/disconnect graph; a virtual clock only moves when the test moves it.

export class FakeParam {
  value: number;
  events: { method: 'set' | 'ramp'; time: number; value: number }[] = [];
  constructor(initial = 1) {
    this.value = initial;
  }
  setValueAtTime(v: number, t = 0): void {
    this.events.push({ method: 'set', time: t, value: v });
  }
  linearRampToValueAtTime(v: number, t = 0): void {
    this.events.push({ method: 'ramp', time: t, value: v });
  }
  cancelScheduledValues(t = 0): void {
    // real semantics: drop events at/after t, keep earlier ones
    this.events = this.events.filter((e) => e.time < t);
  }
}

export class FakeNode {
  connectedTo: unknown = null;
  outputs: unknown[] = [];
  connect(node: unknown, _outputIndex?: number, _inputIndex?: number): void {
    this.connectedTo = node;
    this.outputs.push(node);
  }
  disconnect(): void {
    this.outputs = [];
    this.connectedTo = null;
  }
}

export class FakeSource extends FakeNode {
  buffer: unknown = null;
  started: { when: number; offset: number } | null = null;
  stopped: number | null = null;
  playbackRate = { value: 1 };
  start(when: number, offset: number): void {
    this.started = { when, offset };
  }
  stop(when: number): void {
    this.stopped = when;
  }
}

export class FakeGain extends FakeNode {
  gain = new FakeParam(1);
  get events() {
    return this.gain.events;
  }
}

export class FakeBiquad extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam(350);
  Q = new FakeParam(1);
}

export class FakeDelay extends FakeNode {
  delayTime = new FakeParam(0);
}

export class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

export class FakeChannelMerger extends FakeNode {
  channels: number;
  constructor(channels: number) {
    super();
    this.channels = channels;
  }
}

export class FakeAudioContext {
  currentTime = 0;
  sampleRate = 44100;
  destination: FakeNode = new FakeNode();
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  biquads: FakeBiquad[] = [];
  delays: FakeDelay[] = [];
  convolvers: FakeConvolver[] = [];
  mergers: FakeChannelMerger[] = [];
  resume(): Promise<void> {
    return Promise.resolve();
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBiquadFilter(): FakeBiquad {
    const b = new FakeBiquad();
    this.biquads.push(b);
    return b;
  }
  createDelay(_max?: number): FakeDelay {
    const d = new FakeDelay();
    this.delays.push(d);
    return d;
  }
  createConvolver(): FakeConvolver {
    const c = new FakeConvolver();
    this.convolvers.push(c);
    return c;
  }
  createChannelMerger(channels = 2): FakeChannelMerger {
    const m = new FakeChannelMerger(channels);
    this.mergers.push(m);
    return m;
  }
  createBuffer(channels: number, length: number, rate: number): unknown {
    return {
      numberOfChannels: channels,
      length,
      sampleRate: rate,
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    };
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
