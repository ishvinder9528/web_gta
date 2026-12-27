interface Playing {
  ends: number;
  onended: (() => void) | null;
}

/** Stands in for the browser's sound card: accepts everything, plays nothing, and keeps count. */
export function fakeSound() {
  let now = 0, made = 0, most = 0;
  const playing: Playing[] = [];
  const param = (): object => {
    const p: Record<string, unknown> = { value: 0 };
    const finite = (...v: number[]): object => {
      if (!v.every(Number.isFinite)) throw new TypeError(`Not a finite number: ${v.join()}`);
      return p;
    };
    p['setValueAtTime'] = finite;
    p['linearRampToValueAtTime'] = finite;
    p['setTargetAtTime'] = finite;
    p['exponentialRampToValueAtTime'] = (v: number, t: number) => {
      // The real one refuses zero.
      if (v === 0) throw new RangeError('Cannot glide to zero');
      return finite(v, t);
    };
    return p;
  };
  const node = (names: string[] = []): Record<string, unknown> => ({ connect: () => undefined, disconnect: () => undefined, ...Object.fromEntries(names.map((n) => [n, param()])) });
  const source = (names: string[]): object => {
    const p: Playing = { ends: Infinity, onended: null };
    return Object.assign(p, node(names), {
      setPeriodicWave: () => undefined,
      start: () => {
        made++;
        playing.push(p);
        most = Math.max(most, playing.length);
      },
      stop: (at = 0) => { p.ends = at; },
    });
  };
  const ctx = {
    get currentTime() { return now; },
    sampleRate: 8000, state: 'running', destination: node(),
    createGain: () => node(['gain']), createBiquadFilter: () => node(['frequency', 'Q', 'gain']), createStereoPanner: () => node(['pan']),
    createDynamicsCompressor: () => node(['threshold', 'knee', 'ratio', 'attack', 'release']),
    createOscillator: () => source(['frequency', 'detune']), createBufferSource: () => source(['playbackRate']),
    createPeriodicWave: () => ({}), createBuffer: (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return {
    ctx: ctx as unknown as BaseAudioContext,
    made: () => made,
    sounding: () => playing.length,
    most: () => most,
    pass(seconds: number): void {
      now += seconds;
      for (let i = playing.length - 1; i >= 0; i--) {
        const p = playing[i] as Playing;
        if (p.ends > now) continue;
        playing.splice(i, 1);
        p.onended?.();
      }
    },
  };
}
