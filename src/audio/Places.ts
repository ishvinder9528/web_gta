import { Rng } from '../core/Rng';
import { heard, type Mixer, type Spot } from './Mixer';

/** What kind of place can be heard, besides traffic and weather. */
export type PlaceKind = 'gurdwara' | 'mandir' | 'masjid' | 'church' | 'station' | 'hawker' | 'wedding' | 'parade';
export interface Source extends Spot {
  kind: PlaceKind;
}

/** Hours at which the call to prayer is heard, and for how long after them. */
export const PRAYERS = [5.1, 12.6, 16.4, 18.7, 20.1] as const;
const PRAYER_LASTS = 0.16;
/** Evening worship, when temple bells ring without a pause. */
const AARTI: readonly (readonly [number, number])[] = [[6, 7], [18.4, 19.4]];
/** How far ahead notes are written down, in seconds. */
const AHEAD = 0.35;
/** Places heard at once. The loudest win. */
const MOST = 2;
/** Semitones above the keynote. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12], CALL = [0, 2, 3, 7, 8, 7, 3, 2], PROCESSION = [0, 2, 4, 7, 9, 7, 4, 2];
/** Strokes of the drums, sixteen to a bar: `b` is low, `t` is high. */
const TABLA = 'b.t.bt..b.t.t.bt', DHOL = 'b.ttb.t.b.ttbbt.', SNARE = 't...t...t.t.t.tt';
const TEMPO: Record<PlaceKind, number> = { gurdwara: 0.2, mandir: 0.25, masjid: 0.25, church: 0.25, station: 0.25, hawker: 0.25, wedding: 0.125, parade: 0.14 };

export const praying = (hour: number): boolean => PRAYERS.some((p) => hour >= p && hour < p + PRAYER_LASTS);
const hz = (root: number, semitones: number): number => root * 2 ** (semitones / 12);

interface Voice {
  source: Source;
  level: GainNode;
  pan: StereoPannerNode;
  /** When the next step is due, and how many there have been. */
  next: number;
  beat: number;
  /** Where the tune is on its scale. */
  note: number;
  rng: Rng;
}

/**
 * What places sound like from the street: hymns, temple bells, the call to prayer, hawkers, trains and bands.
 * All of it is played by instruments or by voices without words, because nobody should put words to these.
 */
export class Places {
  private voices: Voice[] = [];

  constructor(private readonly mixer: Mixer) {}

  /** Names of what is playing now. */
  get playing(): PlaceKind[] {
    return this.voices.map((v) => v.source.kind);
  }

  /** Call once a frame. `dulled` is inside a closed car. */
  update(sources: readonly Source[], hour: number, dulled: boolean): void {
    const { mixer } = this, { ctx } = mixer, now = ctx.currentTime;
    const loud = (s: Source): number => heard(s, mixer.ear).gain;
    const near = sources.filter((s) => loud(s) > 0.03 && (s.kind !== 'masjid' || praying(hour))).sort((a, b) => loud(b) - loud(a));
    // One of each kind: two hymns at once are a noise.
    const chosen = near.filter((s, i) => near.findIndex((o) => o.kind === s.kind) === i).slice(0, MOST);
    this.voices = this.voices.filter((v) => {
      if (chosen.some((s) => s.kind === v.source.kind)) return true;
      v.level.gain.setTargetAtTime(0, now, 0.25);
      setTimeout(() => v.pan.disconnect(), 4000);
      return false;
    });
    for (const s of chosen) {
      const v = this.voices.find((o) => o.source.kind === s.kind) ?? this.start(s, now), { gain, pan } = heard(s, mixer.ear);
      v.source = s;
      // Music carries further than footsteps, and never gets much louder than the street.
      v.level.gain.setTargetAtTime(Math.min(1, gain * 1.9) * (dulled ? 0.4 : 1), now, 0.2);
      v.pan.pan.setTargetAtTime(pan, now, 0.2);
      if (v.next < now) v.next = now + 0.05;
      while (v.next < now + AHEAD) {
        this.beat(v, v.next, hour);
        v.next += TEMPO[s.kind];
        v.beat++;
      }
    }
  }

  private start(source: Source, now: number): Voice {
    const { ctx } = this.mixer, level = ctx.createGain(), pan = ctx.createStereoPanner();
    level.gain.value = 0;
    level.connect(pan);
    pan.connect(this.mixer.into('places'));
    const voice: Voice = { source, level, pan, next: now + 0.05, beat: 0, note: 0, rng: new Rng(Math.round(Math.abs(source.x * 31 + source.z)) + 7) };
    this.voices.push(voice);
    return voice;
  }

  private beat(v: Voice, at: number, hour: number): void {
    const { beat, rng, level: out } = v, bar = beat % 16;
    switch (v.source.kind) {
      case 'gurdwara': {
        // A harmonium over its own drone, and a tabla that is in no hurry.
        if (bar === 0) for (const s of [-12, -5, 0]) this.reed(out, at, hz(277, s), TEMPO.gurdwara * 16.5, 0.05);
        if (bar % 4 === 0 && rng.next() < 0.86) {
          v.note = Math.min(7, Math.max(0, v.note + rng.pick([-2, -1, -1, 1, 1, 2])));
          if (beat % 64 === 48) v.note = 0;
          this.reed(out, at, hz(277, MAJOR[v.note] as number), TEMPO.gurdwara * rng.pick([3.6, 4, 7]), 0.11);
        }
        this.drum(out, at, TABLA[bar], 92, 330, 0.3);
        break;
      }
      case 'mandir': {
        const busy = AARTI.some(([from, to]) => hour >= from && hour < to);
        if (busy ? beat % 2 === 0 : rng.next() < 0.035) this.bell(out, at, rng.pick([660, 742, 880]), busy ? 0.9 : 2.4, busy ? 0.1 : 0.16);
        if (busy && bar % 8 === 0) this.bell(out, at, 196, 3, 0.16);
        // A tambura: four strings, over and over.
        if (bar % 3 === 0) this.pluck(out, at, [98, 130.8, 130.8, 65.4][(beat / 3) & 3] as number, 0.07);
        break;
      }
      case 'masjid': {
        // One long phrase, then a silence of the same length. A voice without words, as heard over the rooftops.
        const step = beat % 48;
        if (step % 4 === 0 && step < 32) {
          const i = step / 4, from = CALL[Math.max(0, i - 1)] as number, to = CALL[i] as number;
          this.sung(out, at, hz(196, from), hz(196, to), i === 7 ? 1.9 : 1.05, 0.28);
        }
        break;
      }
      case 'church':
        if (beat % 14 === 0 && beat % 140 < 14 * 6) this.bell(out, at, beat % 28 === 0 ? 262 : 220, 4.5, 0.2);
        break;
      case 'station': {
        const step = beat % 110;
        if (step < 9 && step % 3 === 0) this.bell(out, at, [523, 659, 784][step / 3] as number, 1.3, 0.12);
        // Somebody reads out a platform number. Nobody has ever made out which.
        if (step > 12 && step < 46 && step % 9 !== 8) this.spoken(out, at, 205 * rng.range(0.9, 1.16), 0.2, 0.12);
        break;
      }
      case 'hawker': {
        // The same three notes all day long, with the last one drawn out.
        const step = beat % 30;
        if (step < 4) this.spoken(out, at, hz(rng.pick([165, 165, 175]), [0, 0, 3, 5][step] as number), step === 3 ? 0.7 : 0.19, 0.26);
        break;
      }
      case 'wedding':
        this.drum(out, at, DHOL[bar], 78, 260, 0.55);
        if (bar % 2 === 0 && (beat >> 6) % 3 !== 2) this.brass(out, at, hz(311, PROCESSION[((beat >> 1) * 3 + (beat >> 5)) % 8] as number), 0.21, 0.07);
        break;
      case 'parade':
        if (SNARE[bar] === 't') this.hiss(out, at, 2600, 0.07, bar % 4 === 0 ? 0.22 : 0.12);
        if (bar % 8 === 0) this.drum(out, at, 'b', 62, 200, 0.5);
        if (bar % 4 === 0 && (beat >> 5) % 2 === 0) this.brass(out, at, hz(233, [0, 4, 7, 12, 7, 4, 7, 0][(beat >> 2) & 7] as number), 0.42, 0.08);
        break;
    }
  }

  // Instruments

  /** A tone that swells, holds and dies, through a filter. */
  private tone(out: AudioNode, type: OscillatorType, at: number, from: number, to: number, attack: number, seconds: number, gain: number, cut: number): OscillatorNode {
    const { ctx } = this.mixer, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + Math.min(0.24, seconds * 0.5));
    f.type = 'lowpass';
    f.frequency.value = cut;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.setValueAtTime(gain, at + Math.max(attack, seconds * 0.7));
    g.gain.linearRampToValueAtTime(0, at + seconds);
    o.connect(f);
    f.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + seconds + 0.02);
    o.onended = () => g.disconnect();
    return o;
  }

  private reed(out: AudioNode, at: number, f: number, seconds: number, gain: number): void {
    this.tone(out, 'sawtooth', at, f, f, 0.09, seconds, gain, f * 4.5);
    this.tone(out, 'square', at, f * 1.004, f * 1.004, 0.09, seconds, gain * 0.35, f * 3);
  }

  private brass(out: AudioNode, at: number, f: number, seconds: number, gain: number): void {
    for (const off of [0.994, 1.006]) this.tone(out, 'sawtooth', at, f * off * 0.97, f * off, 0.025, seconds, gain, 2400);
  }

  private struck(out: AudioNode, type: OscillatorType, at: number, f: number, to: number, seconds: number, gain: number): void {
    const { ctx } = this.mixer, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    o.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.6);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    o.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + seconds + 0.02);
    o.onended = () => g.disconnect();
  }

  /** The partials of a real bell are not in tune with one another. */
  private bell(out: AudioNode, at: number, f: number, seconds: number, gain: number): void {
    [[1, 1], [2.02, 0.5], [2.74, 0.34], [4.1, 0.18]].forEach(([k, g]) => this.struck(out, 'sine', at, f * (k as number), f * (k as number), seconds / (k as number) ** 0.6, gain * (g as number)));
  }

  private pluck(out: AudioNode, at: number, f: number, gain: number): void {
    [1, 2, 3, 4].forEach((k) => this.struck(out, 'triangle', at, f * k, f * k, 1.7 / k, gain / k ** 0.7));
  }

  private drum(out: AudioNode, at: number, stroke: string | undefined, low: number, high: number, gain: number): void {
    if (stroke === 'b') this.struck(out, 'sine', at, low * 1.7, low, 0.3, gain);
    else if (stroke === 't') {
      this.struck(out, 'triangle', at, high * 1.08, high, 0.11, gain * 0.42);
      this.hiss(out, at, 1800, 0.03, gain * 0.2);
    }
  }

  private hiss(out: AudioNode, at: number, f: number, seconds: number, gain: number): void {
    const { ctx } = this.mixer, s = this.mixer.loop('white'), b = ctx.createBiquadFilter(), g = ctx.createGain();
    b.type = 'bandpass';
    b.frequency.value = f;
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    s.connect(b);
    b.connect(g);
    g.connect(out);
    s.stop(at + seconds + 0.02);
    s.onended = () => g.disconnect();
  }

  /** A held vowel: a buzz through two bands, with a slow tremble. */
  private sung(out: AudioNode, at: number, from: number, to: number, seconds: number, gain: number): void {
    const { ctx } = this.mixer, mouth = ctx.createGain(), shake = ctx.createOscillator(), depth = ctx.createGain();
    for (const [f, q, g] of [[680, 5, 1], [1150, 7, 0.6]] as const) {
      const band = ctx.createBiquadFilter(), part = ctx.createGain();
      band.type = 'bandpass';
      band.frequency.value = f;
      band.Q.value = q;
      part.gain.value = g * 2.2;
      mouth.connect(band);
      band.connect(part);
      part.connect(out);
    }
    const o = this.tone(mouth, 'sawtooth', at, from, to, 0.16, seconds, gain, 3200);
    shake.frequency.value = 5.2;
    depth.gain.value = to * 0.011;
    shake.connect(depth);
    depth.connect(o.frequency);
    shake.start(at);
    shake.stop(at + seconds);
  }

  private spoken(out: AudioNode, at: number, f: number, seconds: number, gain: number): void {
    this.sung(out, at, f * 1.04, f, seconds, gain);
  }
}
