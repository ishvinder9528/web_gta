import type { EventBus } from '../core/EventBus';
import { clamp, type Vec3 } from '../core/math';
import data from '../data/sounds.json';
import type { Channel, SettingsData } from '../save/Settings';
import type { Vehicle } from '../vehicles/Vehicle';
import { ENGINES, EngineVoice, Revs } from './Engine';
import { heard, Mixer, type SoundName, type Spot } from './Mixer';
import { Places, type Source } from './Places';
import { Radio } from './Radio';

/** What there is to hear, told once a frame. */
export interface Scene {
  dt: number;
  here: Vec3;
  /** The vehicle she is driving, and what her feet are doing. */
  driven: Vehicle | null;
  throttle: number;
  handbrake: boolean;
  /** Others with someone at the wheel. */
  others: readonly Vehicle[];
  sirens: readonly Vehicle[];
  rain: number;
  wind: number;
  wet: number;
  /** Which weapon she holds. */
  tool: string | null;
  /** Places nearby that can be heard, and the hour, where a town has any. */
  places?: readonly Source[];
  hour?: number;
  /** Share of the engine lost to damage, 0 to 1. */
  sick: number;
}

/** Other engines that can be heard at once, and sirens. The nearest win. */
const TRAFFIC = 4, SIRENS = 2;
const REACH = 42;
/** A knock at this many m/s is as loud as knocks get. */
const HARDEST = 14;
const MOST_SYLLABLES = 13;

/** A looping sound whose strength follows something in the game. */
interface Hum {
  level: GainNode;
  filter: BiquadFilterNode;
}

/** Turns events and the state of the town into sound. Silent until the player first presses something, as browsers require. */
export class Soundscape {
  /** Null until sound is allowed, and for good where the browser has none. */
  mixer: Mixer | null = null;
  private radio: Radio | null = null;
  places: Places | null = null;
  private engine: EngineVoice | null = null;
  private traffic: { voice: EngineVoice; revs: Revs; id: number }[] = [];
  private sirens: { level: GainNode; pan: StereoPannerNode; tone: OscillatorNode; id: number }[] = [];
  private hums: Record<'rain' | 'drum' | 'wind' | 'skid' | 'squeal' | 'spray', Hum> | null = null;
  private revs = new Revs(4);
  private drivenId = -1;
  private readonly later: { left: number; run(): void }[] = [];
  private settings: SettingsData | null = null;
  private scene: Scene | null = null;
  private hushed = false;
  private hidden = false;
  private clock = 0;

  constructor(events: EventBus, private readonly make: () => BaseAudioContext | null) {
    this.connect(events);
  }

  /** Call when the player touches a key or a button. Does nothing after the first time. */
  wake(): void {
    if (this.mixer) {
      const { ctx } = this.mixer;
      if (!this.hidden && ctx.state === 'suspended' && 'resume' in ctx) void (ctx as AudioContext).resume();
      return;
    }
    const ctx = this.make();
    if (!ctx) return;
    const mixer = this.mixer = new Mixer(ctx);
    this.radio = Radio.on(mixer);
    this.places = new Places(mixer);
    this.engine = new EngineVoice(mixer, ENGINES.saloon);
    this.traffic = Array.from({ length: TRAFFIC }, () => ({ voice: new EngineVoice(mixer, ENGINES.saloon), revs: new Revs(4), id: -1 }));
    this.sirens = Array.from({ length: SIRENS }, () => this.siren(mixer));
    this.hums = {
      rain: this.hum('white', 'weather', 'bandpass', 3200, 0.35), drum: this.hum('brown', 'weather', 'lowpass', 420, 0.5), wind: this.hum('brown', 'weather', 'bandpass', 380, 1.6),
      skid: this.hum('white', 'vehicles', 'bandpass', 1250, 2.2), squeal: this.hum('white', 'vehicles', 'bandpass', 880, 26), spray: this.hum('white', 'vehicles', 'highpass', 2400, 0.5),
    };
    if (this.settings) this.apply(this.settings);
    mixer.hush(this.hushed);
  }

  apply(settings: SettingsData): void {
    this.settings = settings;
    this.mixer?.setVolumes(settings.master, settings.volume);
  }

  /** Quiets the game while a menu or the map is open. */
  hush(quiet: boolean): void {
    if (quiet === this.hushed) return;
    this.hushed = quiet;
    this.mixer?.hush(quiet);
  }

  /** The tab went to the back, or came to the front again. */
  hide(hidden: boolean): void {
    this.hidden = hidden;
    const ctx = this.mixer?.ctx as AudioContext | undefined;
    if (ctx && 'suspend' in ctx) void (hidden ? ctx.suspend() : ctx.resume());
  }

  /** For menus, which are heard while the game is quiet. */
  touch(name: SoundName): void {
    this.mixer?.play(name, null, { direct: true });
  }

  sample(channel: Channel): void {
    this.touch(data.samples[channel] as SoundName);
  }

  /** Call once a frame while the game is running. */
  update(scene: Scene): void {
    this.scene = scene;
    const { mixer } = this, { dt, here } = scene;
    this.clock += dt;
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i] as (typeof this.later)[number];
      if ((l.left -= dt) > 0) continue;
      this.later.splice(i, 1);
      l.run();
    }
    if (!mixer) return;
    mixer.ear.x = here.x;
    mixer.ear.z = here.z;
    this.weather(scene);
    this.drive(scene);
    this.others(scene);
    this.wail(scene);
    this.places?.update(scene.places ?? [], scene.hour ?? 12, scene.driven !== null && !scene.driven.spec.seat);
    this.radio?.tune(scene.driven && !scene.driven.wrecked ? this.settings?.station ?? 0 : 0);
    this.radio?.update();
  }

  private weather({ rain, wind, driven }: Scene): void {
    // Inside a car the rain is duller, and drums on the roof.
    const roof = driven && !driven.spec.seat ? 1 : 0, gust = 0.7 + 0.3 * Math.sin(this.clock * 0.37) * Math.sin(this.clock * 0.83 + 1);
    this.level('rain', rain ** 0.8 * (roof ? 0.1 : 0.17), roof ? 1900 : 3200);
    this.level('drum', rain * (roof ? 0.75 : 0.35), roof ? 640 : 420);
    this.level('wind', clamp((wind - 0.4) / 2.6, 0, 1) * 0.9 * gust, 260 + 260 * gust);
  }

  private drive({ driven, throttle, handbrake, dt, wet, sick }: Scene): void {
    const { engine } = this;
    if (!driven || driven.wrecked || !engine) {
      engine?.silence();
      this.drivenId = -1;
      for (const name of ['skid', 'squeal', 'spray'] as const) this.level(name, 0);
      return;
    }
    const spec = ENGINES[driven.spec.id], { wheels, spec: { wheels: layout } } = driven, speed = Math.abs(driven.forwardSpeed);
    if (driven.id !== this.drivenId) {
      this.drivenId = driven.id;
      this.revs = new Revs(spec.gears);
    }
    const down = wheels.filter((w) => w.grounded).length, pull = driven.reversing ? 0.6 : driven.braking ? 0 : throttle;
    this.revs.step(speed, driven.tuning.topSpeed, pull, layout !== null && (down === 0 || (handbrake && speed < 3)), dt);
    engine.set(spec, this.revs, 1, 0, sick);

    const slide = wheels.reduce((most, w) => (w.grounded ? Math.max(most, w.slide) : most), 0), locked = handbrake && down > 0 ? clamp(speed / 12, 0, 0.8) : 0;
    const skid = Math.max(slide * clamp(driven.speed / 5, 0, 1), locked), slick = clamp(wet, 0, 1);
    // Wet tyres hiss more than they squeal.
    this.level('skid', skid * 0.22, 950 + 500 * skid);
    this.level('squeal', skid * (1 - slick * 0.6) * 1.1, 800 + 260 * skid + Math.sin(this.clock * 23) * 30);
    this.level('spray', layout ? slick * clamp(driven.speed / 22, 0, 1) * (down > 0 ? 0.075 : 0) : clamp(driven.speed / 16, 0, 1) * 0.13, layout ? 2400 : 1100);
  }

  /** Traffic nearby, each heard until something nearer needs its place. */
  private others({ others, here, dt }: Scene): void {
    const near = others.filter((v) => !v.wrecked && gap(v, here) < REACH).sort((a, b) => gap(a, here) - gap(b, here)).slice(0, TRAFFIC);
    for (const slot of this.traffic) if (!near.some((v) => v.id === slot.id)) slot.id = -1;
    for (const v of near) {
      const slot = this.traffic.find((s) => s.id === v.id) ?? this.traffic.find((s) => s.id === -1);
      if (!slot) continue;
      const spec = ENGINES[v.spec.id], speed = Math.abs(v.forwardSpeed), { gain, pan } = heard(v.current.position, here);
      if (slot.id !== v.id) {
        slot.id = v.id;
        slot.revs = new Revs(spec.gears);
      }
      slot.revs.step(speed, v.tuning.topSpeed, speed > 1 ? 0.4 : 0, false, dt);
      slot.voice.set(spec, slot.revs, gain * 0.55, pan);
    }
    for (const slot of this.traffic) if (slot.id === -1) slot.voice.silence();
  }

  private wail({ sirens, here }: Scene): void {
    const { mixer } = this;
    if (!mixer) return;
    const t = mixer.ctx.currentTime, near = [...sirens].sort((a, b) => gap(a, here) - gap(b, here)).slice(0, SIRENS);
    for (const s of this.sirens) if (!near.some((v) => v.id === s.id)) s.id = -1;
    for (const v of near) {
      const s = this.sirens.find((o) => o.id === v.id) ?? this.sirens.find((o) => o.id === -1);
      if (!s) continue;
      s.id = v.id;
      const { gain, pan } = heard(v.current.position, here), swing = (Math.sin(this.clock * (gap(v, here) < 14 ? 9 : 2.4) + v.id) + 1) / 2;
      s.tone.frequency.setTargetAtTime(560 + 520 * swing, t, 0.03);
      // A siren carries further than an engine does.
      s.level.gain.setTargetAtTime(Math.min(1, gain * 2.2) * 0.12, t, 0.08);
      s.pan.pan.setTargetAtTime(pan, t, 0.08);
    }
    for (const s of this.sirens) if (s.id === -1) s.level.gain.setTargetAtTime(0, t, 0.15);
  }

  private siren(mixer: Mixer): (typeof this.sirens)[number] {
    const { ctx } = mixer, tone = ctx.createOscillator(), soft = ctx.createBiquadFilter(), level = ctx.createGain(), pan = ctx.createStereoPanner();
    tone.type = 'square';
    soft.type = 'lowpass';
    soft.frequency.value = 2200;
    level.gain.value = 0;
    tone.connect(soft);
    soft.connect(level);
    level.connect(pan);
    pan.connect(mixer.into('sirens'));
    tone.start();
    return { level, pan, tone, id: -1 };
  }

  private hum(noise: 'white' | 'brown', channel: Channel, type: BiquadFilterType, frequency: number, q: number): Hum {
    const mixer = this.mixer as Mixer, filter = mixer.ctx.createBiquadFilter(), level = mixer.ctx.createGain();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    level.gain.value = 0;
    mixer.loop(noise).connect(filter);
    filter.connect(level);
    level.connect(mixer.into(channel));
    return { level, filter };
  }

  private level(name: keyof NonNullable<typeof this.hums>, gain: number, frequency?: number): void {
    const hum = this.hums?.[name], t = this.mixer?.ctx.currentTime ?? 0;
    hum?.level.gain.setTargetAtTime(gain, t, 0.06);
    if (frequency) hum?.filter.frequency.setTargetAtTime(frequency, t, 0.08);
  }

  private wait(seconds: number, run: () => void): void {
    this.later.push({ left: seconds, run });
  }

  private connect(events: EventBus): void {
    const play = (name: SoundName, at: Spot | null = null, gain = 1, pitch = 1): void => { this.mixer?.play(name, at, { gain, pitch }); };
    const mine = (id: number): boolean => this.scene?.driven?.id === id;
    events.on('player:footstep', ({ speed, wet }) => play(wet >= 0.5 ? 'stepWet' : 'step', null, clamp(speed / 5, 0.45, 1.2)));
    events.on('player:roll', () => play('roll'));
    events.on('player:land', ({ speed }) => play('land', null, clamp(speed / 8, 0.4, 1.3)));
    events.on('player:splash', ({ size }) => play('splash', null, clamp(0.6 + size * 0.5, 0.5, 1.4)));
    events.on('player:exhausted', () => play('breath'));
    events.on('player:hurt', ({ amount }) => play('hurt', null, clamp(amount / 14, 0.5, 1.2)));
    events.on('player:down', () => play('down'));
    events.on('player:arrested', () => play('cuffs'));
    events.on('player:coat', () => play('roll', null, 0.7, 0.8));
    events.on('vehicle:entered', () => play('door'));
    events.on('vehicle:left', () => play('door', null, 0.8, 0.9));
    events.on('driver:out', (at) => play('door', at, 0.8));
    events.on('vehicle:impact', ({ id, force, ...at }) => {
      const hard = clamp(force / HARDEST, 0, 1);
      play(force > 3.4 ? 'crash' : 'bump', mine(id) ? null : at, 0.35 + hard * 0.8, 1.25 - hard * 0.45);
      if (force > 6) play('glass', mine(id) ? null : at, 0.5 + hard * 0.5);
    });
    events.on('vehicle:exploded', (at) => play('blast', at, 1.4));
    events.on('vehicle:horn', ({ id, ...at }) => {
      const other = this.scene?.others.find((v) => v.id === id) ?? this.scene?.driven;
      play('horn', mine(id) ? null : at, 1, other ? ENGINES[other.spec.id].horn : 1);
    });
    events.on('person:hit', (at) => play('fall', at, 1.2));
    events.on('person:struck', ({ out, ...at }) => { if (out) play('fall', at); });
    events.on('weapon:fired', (at) => play(this.scene?.tool === 'shotgun' ? 'shotgun' : this.scene?.tool === 'flare' ? 'flare' : 'shot', at, 1, this.scene?.tool === 'rifle' ? 0.82 : 1));
    events.on('shot:fired', ({ by, ...at }) => { if (by === 'police') play('shot', at, 1, 0.92); });
    events.on('shot:landed', ({ on, ...at }) => play(on === 'vehicle' ? 'clang' : 'thud', at));
    events.on('weapon:swing', () => play('swing'));
    events.on('weapon:reload', () => play('reload'));
    events.on('weapon:empty', () => play('empty'));
    events.on('blow:landed', ({ heavy, ...at }) => play(heavy ? 'punchHard' : 'punch', at));
    events.on('smoke:burst', (at) => play('smoke', at));
    events.on('pickup:taken', () => play('take'));
    events.on('item:taken', () => play('take', null, 1, 1.12));
    events.on('gate:passed', ({ last }) => play('gate', null, 1, last ? 1.33 : 1));
    events.on('race:count', ({ left }) => play(left > 0 ? 'count' : 'go'));
    events.on('cash:earned', () => play('cash'));
    events.on('cash:spent', () => play('pay'));
    events.on('mission:started', () => play('job'));
    events.on('mission:passed', () => play('done'));
    events.on('mission:failed', () => play('lost'));
    events.on('lap:finished', ({ best }) => play('gate', null, 1, best ? 1.33 : 1));
    events.on('heat:tier', ({ tier, was }) => {
      if (tier > was) play('wanted', null, 1, 1 + tier * 0.04);
      else if (tier === 0) play('clear');
    });
    // Sound takes its time to arrive. Close strikes are louder.
    events.on('sky:lightning', ({ delay }) => this.wait(delay, () => play('thunder', null, clamp(1.25 - delay * 0.16, 0.4, 1.2))));
    events.on('photo:taken', () => play('shutter'));
    events.on('place:noise', ({ name, ...at }) => play(name, at));
    events.on('line:spoken', ({ who, text }) => this.speak(who, text));
  }

  /** Nobody has a recorded voice. Each has a pitch and babbles for about as long as the line would take. */
  private speak(who: string, text: string): void {
    const { mixer } = this, how = (data.speech as Record<string, { pitch: number; wave: string; handset?: boolean }>)[who];
    if (!mixer || !how) return;
    const { ctx } = mixer, out = ctx.createGain(), syllables = Math.min(MOST_SYLLABLES, Math.max(3, Math.round(text.length / 5))), start = ctx.currentTime + (how.handset ? 0.12 : 0.02);
    let end: AudioNode = out;
    if (how.handset) {
      // Over the walkie-talkie: thin, with a click at each end.
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1500;
      band.Q.value = 1.1;
      out.connect(band);
      end = band;
      mixer.play('static');
      this.wait(0.2 + syllables * 0.085, () => mixer.play('static', null, { pitch: 0.8 }));
    }
    end.connect(mixer.into('voices'));
    out.gain.value = how.handset ? 0.4 : 0.22;
    for (let i = 0; i < syllables; i++) {
      const letter = text.charCodeAt((i * 7) % text.length), at = start + i * 0.085, o = ctx.createOscillator(), g = ctx.createGain();
      // Rises for a question, falls otherwise, and wavers with the letters.
      const lean = (text.endsWith('?') ? 0.22 : -0.14) * (i / syllables), hz = how.pitch * (1 + ((letter % 9) - 4) * 0.035 + lean);
      o.type = how.wave as OscillatorType;
      o.frequency.setValueAtTime(hz * 1.06, at);
      o.frequency.exponentialRampToValueAtTime(hz * 0.92, at + 0.07);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(letter % 5 === 0 ? 0.25 : 0.8, at + 0.012);
      g.gain.linearRampToValueAtTime(0, at + 0.072);
      o.connect(g);
      g.connect(out);
      o.start(at);
      o.stop(at + 0.08);
      if (i === syllables - 1) o.onended = () => end.disconnect();
    }
  }
}

const gap = (v: Vehicle, from: Spot): number => Math.hypot(v.current.position.x - from.x, v.current.position.z - from.z);
