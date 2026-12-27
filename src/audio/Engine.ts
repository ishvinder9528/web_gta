import { approach, clamp, lerp } from '../core/math';
import data from '../data/sounds.json';
import type { ModelId } from '../vehicles/VehicleData';
import type { Mixer } from './Mixer';

export interface EngineSpec {
  /** Firing rate at rest and flat out, in Hz. */
  idle: number;
  top: number;
  wave: OscillatorType;
  /** How bright it is, at rest and flat out. */
  tone: [number, number];
  /** Share of clatter, as from a diesel. */
  rough: number;
  gain: number;
  gears: number;
  /** Pitch of its horn. */
  horn: number;
}
export const ENGINES = data.engines as unknown as Record<ModelId, EngineSpec>;

/** Changes up near the top of a gear, and down well below that, so it never hunts between two. */
const UP = 0.94, DOWN = 0.42;
const SHIFT_SECONDS = 0.16;

/** What the engine would be doing. The physics has no gears; this works them out from the speed. */
export class Revs {
  /** 0 idling to 1 flat out. */
  rpm = 0;
  gear = 0;
  /** 0 to 1, how hard it is pulling. */
  load = 0;
  private shifting = 0;

  constructor(private readonly gears: number) {}

  /** `loose` is true with the driving wheels in the air or spinning, when only the pedal counts. */
  step(speed: number, topSpeed: number, throttle: number, loose: boolean, dt: number): void {
    const share = clamp(Math.abs(speed) / topSpeed, 0, 1.15), top = (gear: number): number => ((gear + 1) / this.gears) ** 0.85;
    this.shifting = Math.max(0, this.shifting - dt);
    if (!loose && this.shifting === 0) {
      const now = share / top(this.gear), change = now > UP && this.gear < this.gears - 1 ? 1 : now < DOWN && this.gear > 0 && share / top(this.gear - 1) < UP - 0.06 ? -1 : 0;
      this.gear += change;
      if (change > 0) this.shifting = SHIFT_SECONDS;
    }
    // The clutch slips when pulling away, so the engine does not start from nothing.
    const wanted = loose ? 0.12 + throttle * 0.88 : Math.max(share / top(this.gear), throttle * 0.3);
    this.rpm = approach(this.rpm, clamp(wanted, 0, 1.05), (wanted > this.rpm ? 3.2 : 2.4) * dt);
    this.load = approach(this.load, this.shifting > 0 ? 0 : throttle, 7 * dt);
  }
}

/** One engine that can be heard. The two tones are an octave apart, as in most simple engines. */
export class EngineVoice {
  private readonly main: OscillatorNode;
  private readonly under: OscillatorNode;
  private readonly tone: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly clatter: GainNode;
  private readonly beat: OscillatorNode;
  private readonly pan: StereoPannerNode;
  private spec: EngineSpec;

  constructor(private readonly mixer: Mixer, spec: EngineSpec) {
    const { ctx } = mixer, noise = mixer.loop('brown'), chop = ctx.createGain(), under = ctx.createGain();
    this.spec = spec;
    this.main = ctx.createOscillator();
    this.under = ctx.createOscillator();
    this.beat = ctx.createOscillator();
    this.tone = ctx.createBiquadFilter();
    this.level = ctx.createGain();
    this.clatter = ctx.createGain();
    this.pan = ctx.createStereoPanner();
    this.under.type = 'square';
    this.beat.type = 'square';
    this.tone.type = 'lowpass';
    this.tone.Q.value = 1.4;
    this.level.gain.value = 0;
    this.clatter.gain.value = 0;
    under.gain.value = 0.45;
    // Noise chopped at the firing rate: the knock of a diesel.
    chop.gain.value = 0.5;
    this.beat.connect(chop.gain);
    noise.connect(chop);
    chop.connect(this.clatter);
    this.clatter.connect(this.tone);
    this.main.connect(this.tone);
    this.under.connect(under);
    under.connect(this.tone);
    this.tone.connect(this.level);
    this.level.connect(this.pan);
    this.pan.connect(mixer.into('vehicles'));
    for (const o of [this.main, this.under, this.beat]) o.start();
  }

  /** `gain` 0 stops it being heard, and costs next to nothing. */
  set(spec: EngineSpec, { rpm, load }: { rpm: number; load: number }, gain: number, pan = 0, sick = 0): void {
    const { currentTime: t } = this.mixer.ctx, hz = lerp(spec.idle, spec.top, rpm) * (1 - sick * 0.18 * (Math.sin(t * 31) > 0.3 ? 1 : 0)), glide = 0.035;
    if (spec !== this.spec || this.main.type !== spec.wave) {
      this.spec = spec;
      this.main.type = spec.wave;
    }
    // Twice the firing rate carries on small speakers, which cannot play the rate itself.
    this.main.frequency.setTargetAtTime(hz * 2, t, glide);
    this.under.frequency.setTargetAtTime(hz, t, glide);
    this.beat.frequency.setTargetAtTime(hz / 2, t, glide);
    this.tone.frequency.setTargetAtTime(lerp(spec.tone[0], spec.tone[1], rpm * 0.6 + load * 0.4), t, glide);
    this.clatter.gain.setTargetAtTime(spec.rough * 3, t, glide);
    this.level.gain.setTargetAtTime(spec.gain * (0.45 + rpm * 0.25 + load * 0.3) * gain, t, 0.05);
    this.pan.pan.setTargetAtTime(pan, t, 0.05);
  }

  silence(): void {
    this.level.gain.setTargetAtTime(0, this.mixer.ctx.currentTime, 0.06);
  }
}
