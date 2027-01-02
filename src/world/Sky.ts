import type { EventBus } from '../core/EventBus';
import { approach, clamp, hexToRgb, lerp, smoothstep, type Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import data from '../data/sky.json';

export type WeatherId = keyof typeof data.weather;
export const WEATHERS = Object.keys(data.weather) as WeatherId[];
type Rgb = [number, number, number];

/** What the renderer needs to light the town. */
export interface Light {
  toSun: Vec3;
  /** Strength of the light that throws shadows, sun or moon. */
  power: number;
  bands: Rgb[];
  sky: Rgb;
  mist: Rgb;
  /** Haze towards the edges of the view. */
  veil: number;
  wind: number;
  /** 0 to 1: how many street lamps, and how many windows, are lit. */
  lamps: number;
  windows: number;
  /** 0 in full daylight to 1 at night. */
  dark: number;
}

/** What the weather and the hour do to everyone in town. */
export interface Conditions {
  rain: number;
  /** Share of the usual distance at which people and police make things out. */
  sight: number;
  /** Shares of the usual crowd and traffic. */
  crowd: number;
  traffic: number;
}

export const FAIR: Conditions = { rain: 0, sight: 1, crowd: 1, traffic: 1 };

const DAY = data.dayMinutes * 60;
const FIELDS = ['rain', 'cloud', 'mist', 'veil', 'wind', 'sight', 'crowd', 'gloom'] as const;
type Field = (typeof FIELDS)[number];
type Level = keyof typeof data.levels;

/** The clock, the weather and the light they give. Knows nothing about drawing. */
export class Sky {
  hour: number;
  weather: WeatherId;
  /** Whole days gone by since she arrived. */
  day = 0;
  /** Stops both the clock and the weather. */
  held = false;
  /** How wet the ground is. It follows the rain, quickly up and slowly down. */
  wet: number;
  /** 1 as lightning strikes, dying away. */
  flash = 0;
  private readonly now: Record<Field, number>;
  private readonly rng: Rng;
  private changeIn: number;
  private strikeIn: number;

  constructor(seed: number, private readonly events: EventBus, hour = data.startHour, weather = data.startWeather as WeatherId) {
    this.rng = new Rng(seed);
    this.hour = hour;
    this.weather = weather;
    const w = data.weather[weather];
    this.now = { rain: w.rain, cloud: w.cloud, mist: w.mist, veil: w.veil, wind: w.wind, sight: w.sight, crowd: w.crowd, gloom: w.gloom };
    this.wet = w.wet;
    this.changeIn = this.between(w.lasts);
    this.strikeIn = this.between(data.storm.every);
  }

  get rain(): number {
    return this.now.rain;
  }

  get wind(): number {
    return this.now.wind;
  }

  get name(): string {
    return data.weather[this.weather].name;
  }

  /** As on a wall clock, to the nearest ten minutes, so the numbers do not flicker by. */
  get clock(): string {
    const tens = Math.floor(this.hour * 6 + 1e-6);
    return `${String(Math.floor(tens / 6) % 24).padStart(2, '0')}:${tens % 6}0`;
  }

  /** Changes the weather. `now` skips the slow change. */
  turn(weather: WeatherId, now = false): void {
    const was = this.weather, w = data.weather[weather];
    this.weather = weather;
    this.changeIn = this.between(w.lasts);
    if (now) {
      for (const f of FIELDS) this.now[f] = w[f];
      this.wet = w.wet;
    }
    if (was !== weather) this.events.emit('sky:weather', { weather });
  }

  step(dt: number): void {
    const w = data.weather[this.weather];
    // From one kind to any other takes the same time, whatever the size of the step.
    for (const f of FIELDS) this.now[f] = approach(this.now[f], w[f], (dt / data.changeSeconds) * (f === 'wind' ? 2.5 : 1));
    this.wet = approach(this.wet, w.wet, dt / (w.wet > this.wet ? data.wetSeconds : data.drySeconds));
    this.flash = Math.max(0, this.flash - dt / data.storm.flashSeconds);
    if (this.weather === 'storm') this.thunder(dt);
    if (this.held) return;
    this.forward((dt / DAY) * 24);
    this.changeIn -= dt;
    if (this.changeIn <= 0) this.turn(this.pick(w.next));
  }

  /** Lets some hours go by at once, and the weather with them. */
  pass(hours: number): void {
    this.forward(hours);
    this.turn(this.pick(data.weather[this.weather].next), true);
  }

  /** Moves the clock on and leaves the weather alone. */
  forward(hours: number): void {
    this.hour += hours;
    this.day += Math.floor(this.hour / 24);
    this.hour %= 24;
  }

  get conditions(): Conditions {
    return { rain: this.now.rain, sight: this.level('sight') * this.now.sight, crowd: this.level('crowd') * this.now.crowd, traffic: this.level('traffic') };
  }

  /** `flashes` off leaves the lightning out. */
  light(flashes = true): Light {
    const { cloud, gloom, veil, wind } = this.now, { keys } = data, i = Math.max(0, keys.findLastIndex((k) => k.hour <= this.hour));
    const a = keys[i] as (typeof keys)[number], b = keys[i + 1] ?? a, t = b === a ? 0 : (this.hour - a.hour) / (b.hour - a.hour);
    const { toSun, power } = this.beam(), flash = flashes ? this.flash : 0;
    const bands = a.bands.map((from, n) => from.map((v, c) => {
      const plain = lerp(v, b.bands[n]?.[c] ?? v, t) * lerp(1, data.overcast[c] ?? 1, cloud);
      return lerp(plain, (data.lightning[c] ?? 1) * (0.5 + n * 0.17), flash * 0.8);
    }) as Rgb);
    const tint = (from: string, to: string): Rgb => hexToRgb(from).map((v, c) => lerp(v, hexToRgb(to)[c] ?? v, t) * lerp(1, data.overcast[c] ?? 1, cloud)) as Rgb;
    return {
      toSun, power: power * (1 - cloud * 0.62), bands, sky: tint(a.sky, b.sky), mist: tint(a.mist, b.mist), veil, wind,
      // Dark clouds bring some of the lamps on in the middle of the day.
      lamps: Math.max(this.level('lamps'), gloom), windows: Math.max(this.level('windows'), gloom * 0.45),
      // Measured before any lightning, which must not make headlights blink.
      dark: clamp((0.95 - lerp(a.bands[2]?.[1] ?? 1, b.bands[2]?.[1] ?? 1, t) * lerp(1, data.overcast[1] ?? 1, cloud)) / 0.45, 0, 1),
    };
  }

  /** Thickness of the drifting mist. Dawn has the most. */
  get mist(): number {
    const { keys } = data, i = Math.max(0, keys.findLastIndex((k) => k.hour <= this.hour)), a = keys[i], b = keys[i + 1] ?? a;
    if (!a || !b) return 0;
    return lerp(a.haze, b.haze, a === b ? 0 : (this.hour - a.hour) / (b.hour - a.hour)) * this.now.mist;
  }

  /** The sun by day and the moon by night. Each has faded out before the other takes over, or shadows would jump. */
  private beam(): { toSun: Vec3; power: number } {
    const { sun, moon } = data, h = this.hour, day = h > sun.rise && h < sun.set;
    if (!day) {
      const since = h >= sun.set ? h - sun.set : h + 24 - sun.set, left = h < sun.rise ? sun.rise - h : sun.rise + 24 - h;
      return { toSun: pointing(moon.azimuth, moon.elevation), power: moon.power * smoothstep(0, sun.fade, Math.min(since, left)) };
    }
    // Moves in small steps: turning it every frame would make every shadow edge crawl.
    const t = clamp((Math.round(h / sun.stepHours) * sun.stepHours - sun.rise) / (sun.set - sun.rise), 0, 1);
    return {
      toSun: pointing(lerp(sun.from, sun.to, t), lerp(sun.low, sun.high, Math.sin(t * Math.PI))),
      power: smoothstep(0, sun.fade, Math.min(h - sun.rise, sun.set - h)),
    };
  }

  private thunder(dt: number): void {
    this.strikeIn -= dt;
    if (this.strikeIn > 0) return;
    this.strikeIn = this.between(data.storm.every);
    this.flash = 1;
    this.events.emit('sky:lightning', { delay: this.between(data.storm.thunderDelay) });
  }

  private level(name: Level): number {
    const table = data.levels[name] as [number, number][], i = Math.max(0, table.findLastIndex(([h]) => h <= this.hour));
    const [h0, v0] = table[i] as [number, number], [h1, v1] = table[i + 1] ?? [h0, v0];
    return h1 === h0 ? v0 : lerp(v0, v1, (this.hour - h0) / (h1 - h0));
  }

  private between(range: number[]): number {
    return this.rng.range(range[0] as number, range[1] as number);
  }

  private pick(chances: Partial<Record<WeatherId, number>>): WeatherId {
    let left = this.rng.next();
    const all = Object.entries(chances) as [WeatherId, number][];
    for (const [id, chance] of all) if ((left -= chance) <= 0) return id;
    return (all[0] as [WeatherId, number])[0];
  }
}

/** Degrees round from east by way of south, which is towards the viewer, and up from the horizon. */
function pointing(azimuth: number, elevation: number): Vec3 {
  const a = (azimuth * Math.PI) / 180, e = (elevation * Math.PI) / 180;
  return { x: Math.cos(a) * Math.cos(e), y: Math.sin(e), z: Math.sin(a) * Math.cos(e) };
}
