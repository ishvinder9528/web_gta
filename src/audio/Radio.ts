import { Rng } from '../core/Rng';
import data from '../data/radio.json';
import type { Mixer } from './Mixer';

export interface Voice {
  /** `pulse12` and `pulse25` are the thin square waves of old sound chips. */
  wave: OscillatorType | 'pulse12' | 'pulse25';
  gain: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  /** Depth in cents. */
  vibrato?: number;
}
interface Part {
  bars: number;
  /** One line per voice, bar by bar. Fewer bars than the part has are repeated. */
  [line: string]: number | string[];
}
export interface Station {
  id: string;
  name: string;
  motto: string;
  bpm: number;
  /** Brings the stations to the same loudness. */
  gain: number;
  voices: Record<string, Voice>;
  parts: Record<string, Part>;
  order: string[];
}
export const STATIONS = data.stations as unknown as Station[];

export interface Note {
  /** Seconds from the start of the song, and how long it sounds. */
  at: number;
  length: number;
  /** A voice of the station, or `drums`. */
  voice: string;
  /** Several pitches are played one after another, very fast, as chips did for chords. */
  hz: number[];
  drum: 'k' | 's' | 'h' | null;
}
export interface Song {
  notes: Note[];
  seconds: number;
}

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;

/** "F#4" to Hz. */
export function pitch(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`Not a note: "${name}"`);
  const semitone = STEPS[m[1] as keyof typeof STEPS] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((semitone - 69) / 12);
}

/** Turns the written patterns into notes in order of time. "-" holds the note before it and "." is a rest. */
export function arrange(station: Station): Song {
  const bar = (60 / station.bpm) * 4, notes: Note[] = [];
  let start = 0;
  for (const name of station.order) {
    const part = station.parts[name];
    if (!part) throw new Error(`${station.id} has no part "${name}"`);
    for (const [voice, line] of Object.entries(part)) {
      if (!Array.isArray(line)) continue;
      if (voice !== 'drums' && !station.voices[voice]) throw new Error(`${station.id} has no voice "${voice}"`);
      let held: Note | null = null;
      for (let b = 0; b < part.bars; b++) {
        const steps = (line[b % line.length] as string).split(' '), step = bar / steps.length;
        steps.forEach((s, i) => {
          if (s === '-') {
            if (held) held.length += step;
            return;
          }
          held = null;
          if (s === '.') return;
          const drum = voice === 'drums' ? (s as Note['drum']) : null;
          if (drum && !'ksh'.includes(drum)) throw new Error(`Not a drum: "${s}"`);
          held = { at: start + b * bar + i * step, length: step, voice, hz: drum ? [] : s.split('+').map(pitch), drum };
          notes.push(held);
        });
      }
    }
    start += part.bars * bar;
  }
  return { notes: notes.sort((a, b) => a.at - b.at), seconds: start };
}

/** How far ahead notes are handed to the sound card. Longer than any hitch in the drawing. */
const AHEAD = 0.35;
/** Seconds each pitch of a chord sounds before the next. */
const FLICKER = 0.028;

/** The car radio. Stations go on broadcasting while nobody listens, so coming back finds them further along. */
export class Radio {
  private readonly songs = STATIONS.map(arrange);
  private readonly out: GainNode;
  private readonly waves: Record<string, PeriodicWave>;
  private readonly noise: AudioBuffer;
  /** 0 is off. */
  private tuned = 0;
  private until = 0;
  private batch: GainNode | null = null;

  constructor(private readonly ctx: BaseAudioContext, into: AudioNode) {
    // A dashboard speaker: no deep bass, and not much sparkle.
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 110;
    high.type = 'lowpass';
    high.frequency.value = 5200;
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(low);
    low.connect(high);
    high.connect(into);
    this.waves = { pulse12: pulse(ctx, 0.125), pulse25: pulse(ctx, 0.25) };
    this.noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.4), ctx.sampleRate);
    const rng = new Rng(88), samples = this.noise.getChannelData(0);
    // Held for a few samples at a time, as the noise of a chip was.
    for (let i = 0, v = 0; i < samples.length; i++) {
      if (i % 3 === 0) v = rng.next() < 0.5 ? -1 : 1;
      samples[i] = v;
    }
  }

  static on(mixer: Mixer): Radio {
    return new Radio(mixer.ctx, mixer.into('radio'));
  }

  /** Changes station. Whatever was about to sound on the old one is cut off. */
  tune(station: number): void {
    if (station === this.tuned) return;
    this.tuned = station;
    const { currentTime } = this.ctx, old = this.batch;
    if (old) {
      old.gain.setTargetAtTime(0, currentTime, 0.02);
      setTimeout(() => old.disconnect(), 600);
    }
    this.batch = null;
    this.until = currentTime + 0.12;
  }

  /** Call every frame. Keeps a little music in hand. */
  update(): void {
    const { currentTime } = this.ctx;
    if (this.tuned === 0) return;
    this.until = Math.max(this.until, currentTime);
    if (currentTime + AHEAD > this.until) {
      this.schedule(this.tuned, this.until, currentTime + AHEAD);
      this.until = currentTime + AHEAD;
    }
  }

  /** Lays down everything a station plays between two moments. */
  schedule(station: number, from: number, to: number): void {
    const song = this.songs[station - 1], spec = STATIONS[station - 1];
    if (!song || !spec) return;
    if (!this.batch) {
      this.batch = this.ctx.createGain();
      this.batch.gain.value = spec.gain;
      this.batch.connect(this.out);
    }
    for (let round = Math.floor(from / song.seconds); round * song.seconds < to; round++) for (const n of song.notes) {
      const at = round * song.seconds + n.at;
      if (at < from || at >= to) continue;
      if (n.drum) this.drum(n.drum, at, this.batch);
      else this.note(n, spec.voices[n.voice] as Voice, at, this.batch);
    }
  }

  private note({ hz, length }: Note, v: Voice, at: number, into: AudioNode): void {
    const { ctx } = this, o = ctx.createOscillator(), g = ctx.createGain(), ends = at + Math.max(length * 0.94, v.attack + 0.02), wave = this.waves[v.wave];
    if (wave) o.setPeriodicWave(wave);
    else o.type = v.wave as OscillatorType;
    if (hz.length > 1) for (let t = at, i = 0; t < ends; t += FLICKER, i++) o.frequency.setValueAtTime(hz[i % hz.length] as number, t);
    else o.frequency.setValueAtTime(hz[0] as number, at);
    if (v.vibrato && length > 0.3) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 5.6;
      depth.gain.setValueAtTime(0, at + 0.18);
      depth.gain.linearRampToValueAtTime(v.vibrato, at + 0.45);
      lfo.connect(depth);
      depth.connect(o.detune);
      lfo.start(at);
      lfo.stop(ends + v.release);
    }
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v.gain, at + v.attack);
    g.gain.setTargetAtTime(v.gain * v.sustain, at + v.attack, v.decay / 3);
    g.gain.setTargetAtTime(0, ends, v.release / 3);
    o.connect(g);
    g.connect(into);
    o.start(at);
    o.stop(ends + v.release * 2);
    o.onended = () => g.disconnect();
  }

  private drum(kind: 'k' | 's' | 'h', at: number, into: AudioNode): void {
    const { ctx } = this, g = ctx.createGain(), long = { k: 0.16, s: 0.14, h: 0.035 }[kind];
    g.gain.setValueAtTime({ k: 0.55, s: 0.2, h: 0.07 }[kind], at);
    g.gain.exponentialRampToValueAtTime(0.001, at + long);
    g.connect(into);
    let source: OscillatorNode | AudioBufferSourceNode;
    if (kind === 'k') {
      source = ctx.createOscillator();
      source.type = 'triangle';
      source.frequency.setValueAtTime(190, at);
      source.frequency.exponentialRampToValueAtTime(48, at + 0.09);
      source.connect(g);
    } else {
      const f = ctx.createBiquadFilter();
      source = ctx.createBufferSource();
      source.buffer = this.noise;
      f.type = 'highpass';
      f.frequency.value = kind === 'h' ? 6500 : 1400;
      source.connect(f);
      f.connect(g);
    }
    source.start(at);
    source.stop(at + long);
    source.onended = () => g.disconnect();
  }
}

/** A square wave that is up for only part of the time. */
function pulse(ctx: BaseAudioContext, duty: number): PeriodicWave {
  const parts = 24, real = new Float32Array(parts), imag = new Float32Array(parts);
  for (let n = 1; n < parts; n++) real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  return ctx.createPeriodicWave(real, imag);
}
