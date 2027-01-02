import { clamp } from '../core/math';
import { Rng } from '../core/Rng';
import data from '../data/sounds.json';
import { CHANNELS, type Channel } from '../save/Settings';

export type SoundName = keyof typeof data.sounds;
type Noise = 'white' | 'brown';
export interface Layer {
  wave: OscillatorType | Noise;
  /** Pitch at the start and at the end, for a tone. */
  from?: number;
  to?: number;
  /** Kind, frequency at the start and at the end, and sharpness. */
  filter?: [BiquadFilterType, number, number, number];
  at?: number;
  attack?: number;
  hold?: number;
  decay: number;
  gain?: number;
}
export interface Sound {
  channel: Channel;
  gain: number;
  /** Shortest time between two of them. A dozen at once sound like one very loud one. */
  gap: number;
  /** How far the pitch may stray, so that repeats do not sound like a machine. */
  vary?: number;
  layers: Layer[];
}
export const SOUNDS = data.sounds as unknown as Record<SoundName, Sound>;

/** At most this many short sounds at once. */
const MOST = 26;
/** Metres at which a sound has lost half its strength, and beyond which it is not played. */
const HALF = 11;
export const EARSHOT = 75;
/** Metres to the side for a sound to come from one speaker only. */
const SIDE = 26;
const SILENT = 0.0001;

export interface Spot {
  x: number;
  z: number;
}

/** How loud and how far to one side something is. The view looks north-west, so right on the screen is right in the ears. */
export function heard(at: Spot, ear: Spot): { gain: number; pan: number } {
  const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, dz);
  return { gain: d > EARSHOT ? 0 : 1 / (1 + (d / HALF) ** 2), pan: clamp(((dx - dz) * Math.SQRT1_2) / SIDE, -0.85, 0.85) };
}

/**
 * Every sound ends up here. Each channel has two ways in: `scene` for the game itself, which falls
 * silent while a menu is open, and `direct` for the menus.
 */
export class Mixer {
  readonly ear: Spot = { x: 0, z: 0 };
  private readonly master: GainNode;
  private readonly channels: Record<Channel, { direct: GainNode; scene: GainNode }>;
  private readonly noise: Record<Noise, AudioBuffer>;
  private readonly last = new Map<string, number>();
  private readonly rng = new Rng(4242);
  private playing = 0;

  constructor(readonly ctx: BaseAudioContext) {
    this.master = ctx.createGain();
    // Catches the peaks when a blast, a siren and a gun all land together.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -10;
    limit.knee.value = 8;
    limit.ratio.value = 12;
    limit.attack.value = 0.003;
    limit.release.value = 0.16;
    this.master.connect(limit);
    // The first instant of a blast gets past it, so there is room left above.
    const room = ctx.createGain();
    room.gain.value = 0.78;
    limit.connect(room);
    room.connect(ctx.destination);
    this.channels = Object.fromEntries((Object.keys(CHANNELS) as Channel[]).map((c) => {
      const direct = ctx.createGain(), scene = ctx.createGain();
      scene.connect(direct);
      direct.connect(this.master);
      return [c, { direct, scene }];
    })) as typeof this.channels;
    this.noise = { white: this.hiss(false), brown: this.hiss(true) };
  }

  /** Slider positions. Loudness is squared, because ears count in ratios. */
  setVolumes(master: number, volume: Record<Channel, number>): void {
    const { currentTime } = this.ctx;
    this.master.gain.setTargetAtTime(master ** 2, currentTime, 0.02);
    for (const c of Object.keys(volume) as Channel[]) this.channels[c].direct.gain.setTargetAtTime(volume[c] ** 2, currentTime, 0.02);
  }

  /** Silences the game, but not the menus. */
  hush(quiet: boolean): void {
    for (const { scene } of Object.values(this.channels)) scene.gain.setTargetAtTime(quiet ? 0 : 1, this.ctx.currentTime, 0.04);
  }

  /** The way into a channel, for sounds that go on. */
  into(channel: Channel): AudioNode {
    return this.channels[channel].scene;
  }

  /** Noise without an end. */
  loop(kind: Noise): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise[kind];
    source.loop = true;
    source.start(0, this.rng.next());
    return source;
  }

  /** Plays a short sound. Without a place, it comes from the middle. Returns whether anything was heard. */
  play(name: SoundName, at: Spot | null = null, { gain = 1, pitch = 1, direct = false } = {}): boolean {
    const sound = SOUNDS[name], { ctx } = this, now = ctx.currentTime, place = at ? heard(at, this.ear) : { gain: 1, pan: 0 }, loud = sound.gain * gain * place.gain;
    if (loud < 0.004 || this.playing >= MOST || now - (this.last.get(name) ?? -Infinity) < sound.gap) return false;
    this.last.set(name, now);
    const out = ctx.createGain(), { channels } = this;
    out.gain.value = loud;
    let end: AudioNode = out;
    if (place.pan !== 0) {
      const pan = ctx.createStereoPanner();
      pan.pan.value = place.pan;
      out.connect(pan);
      end = pan;
    }
    end.connect(direct ? channels[sound.channel].direct : channels[sound.channel].scene);
    const stray = pitch * (1 + (sound.vary ?? 0) * this.rng.range(-1, 1));
    let left = sound.layers.length;
    this.playing++;
    for (const layer of sound.layers) this.layer(layer, out, now, stray, () => {
      if (--left > 0) return;
      this.playing--;
      end.disconnect();
    });
    return true;
  }

  private layer({ wave, from = 440, to = from, filter, at = 0, attack = 0.002, hold = 0, decay, gain = 1 }: Layer, out: AudioNode, now: number, pitch: number, done: () => void): void {
    const { ctx } = this, start = now + at, fades = start + attack + hold, stop = fades + decay, level = ctx.createGain();
    let source: AudioScheduledSourceNode, tail: AudioNode;
    if (wave === 'white' || wave === 'brown') {
      const s = ctx.createBufferSource();
      s.buffer = this.noise[wave];
      s.loop = true;
      s.start(start, this.rng.next());
      source = tail = s;
    } else {
      const s = ctx.createOscillator();
      s.type = wave as OscillatorType;
      s.frequency.setValueAtTime(from * pitch, start);
      s.frequency.exponentialRampToValueAtTime(to * pitch, stop);
      s.start(start);
      source = tail = s;
    }
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter[0];
      f.frequency.setValueAtTime(filter[1] * pitch, start);
      f.frequency.exponentialRampToValueAtTime(filter[2] * pitch, stop);
      f.Q.value = filter[3];
      tail.connect(f);
      tail = f;
    }
    level.gain.setValueAtTime(SILENT, start);
    level.gain.exponentialRampToValueAtTime(gain, start + attack);
    level.gain.setValueAtTime(gain, fades);
    level.gain.exponentialRampToValueAtTime(SILENT, stop);
    tail.connect(level);
    level.connect(out);
    source.stop(stop + 0.01);
    source.onended = done;
  }

  /** Two seconds of noise. Brown noise is white noise that wanders, which takes the hiss out of it. */
  private hiss(brown: boolean): AudioBuffer {
    const { ctx, rng } = this, buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 2), ctx.sampleRate), samples = buffer.getChannelData(0);
    let v = 0;
    for (let i = 0; i < samples.length; i++) {
      const w = rng.next() * 2 - 1;
      v = (v + 0.02 * w) / 1.02;
      samples[i] = brown ? v * 3.5 : w;
    }
    // Meet in the middle at the seam, or the loop clicks.
    const seam = Math.min(400, samples.length >> 1);
    for (let i = 0; i < seam; i++) {
      const k = i / seam;
      samples[samples.length - seam + i] = (samples[samples.length - seam + i] as number) * (1 - k) + (samples[0] as number) * k;
    }
    return buffer;
  }
}
