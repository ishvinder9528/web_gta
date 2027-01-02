import { clamp, wrapAngle, type Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import type { PeopleClip } from '../characters/PeopleArt';
import cfg from '../data/delhi/bustle.json';
import type { Rect } from '../world/Kit';
import { spot } from './LaneGraph';
import type { Path } from './Path';

/** What the shelves of `BustleArt` hold for people to carry, ride or play with. */
export type Carried = 'dhol' | 'trumpet' | 'lampPole' | 'horse' | 'rifle' | 'flag' | 'bat' | 'float0' | 'float1' | 'float2';

/** Somebody with a part to play. Drawn like anyone else in the street. */
export interface Actor {
  outfit: number;
  clip: PeopleClip;
  /** How far into its clip, in turns. */
  beat: number;
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  heading: number;
  /** Where the hips are, for somebody riding. */
  up: number;
  holds: Carried | null;
  /** Not a person at all, only what is held. */
  hollow: boolean;
}

export const actor = (outfit: number, x: number, z: number, heading = 0, y = 0.03): Actor => ({ outfit, clip: 'idle', beat: 0, x, y, z, px: x, py: y, pz: z, heading, up: 0, holds: null, hollow: false });

/** Remembers where it was, for a smooth picture between steps. */
export function keep(a: Actor): void {
  a.px = a.x;
  a.py = a.y;
  a.pz = a.z;
}

export interface Member {
  actor: Actor;
  /** Metres behind the front, and to the left of the line. */
  back: number;
  left: number;
  does: 'march' | 'dance' | 'walk' | 'ride' | 'roll';
}

/** People who move along a line together: a wedding, or a parade. */
export class Column {
  /** How far along the front is. */
  s: number;
  private time = 0;
  private readonly at = spot();

  constructor(readonly members: readonly Member[], private readonly path: Path, private readonly pace: number, private readonly loops: boolean, private readonly heightAt: (x: number, z: number) => number, start = 0) {
    this.s = start;
    this.step(0);
    for (const m of members) keep(m.actor);
  }

  get length(): number {
    return this.members.reduce((most, m) => Math.max(most, m.back), 0);
  }

  get done(): boolean {
    return !this.loops && this.s > this.path.length;
  }

  step(dt: number): void {
    this.time += dt;
    this.s += this.pace * dt;
    const { length } = this.path;
    for (const { actor: a, back, left, does } of this.members) {
      keep(a);
      const d = this.s - back, s = this.loops ? ((d % length) + length) % length : clamp(d, 0, length), p = this.path.at(s, this.at);
      const sway = does === 'dance' ? Math.sin(this.time * 3.1 + back * 2 + left) * 0.35 : 0;
      a.x = p.x + p.tz * (left + sway);
      a.z = p.z - p.tx * (left + sway);
      a.y = this.heightAt(a.x, a.z);
      a.heading = Math.atan2(p.tx, p.tz) + (does === 'dance' ? Math.sin(this.time * 1.7 + back * 3) * 1.4 : 0);
      a.beat = does === 'dance' ? this.time * 2.1 + back : does === 'march' ? (this.time * this.pace) / 1.45 : (this.time * this.pace) / 1.45 + back;
    }
  }
}

export interface Ground extends Rect {
  at: readonly [number, number];
}

const PITCH = 8.5;
const HOMES = [[-4.2, 2.5], [4.4, 1], [-3.6, -4.5], [4, -5]] as const;

/** Boys, and one aunt who is better than all of them, with a bat and somebody's best tape ball. */
export class Cricket {
  readonly players: Actor[];
  readonly ball: Vec3 = { x: 0, y: 0.1, z: 0 };
  private t = 0;
  private hit = { x: 0, z: 0, far: 4 };
  private struck = false;
  runs = 0;

  constructor(readonly ground: Ground, wear: readonly number[], private readonly rng: Rng, private readonly noise: (name: 'bat' | 'cheer', x: number, z: number) => void) {
    const [x, z] = ground.at, pick = (): number => rng.pick(wear);
    // Batter, keeper, bowler, then whoever has to fetch it.
    this.players = [actor(pick(), x + 0.35, z + PITCH / 2, Math.PI), actor(pick(), x, z + PITCH / 2 + 1.7, Math.PI), actor(pick(), x + 0.5, z - PITCH / 2 - 2.5, 0), ...HOMES.map(([dx, dz]) => actor(pick(), x + dx, z + dz, Math.atan2(-dx, -dz)))];
    (this.players[0] as Actor).holds = 'bat';
    this.t = rng.range(0, 5);
    this.aim();
  }

  private aim(): void {
    const turn = Math.PI + this.rng.range(-1.1, 1.1);
    this.hit = { x: Math.sin(turn), z: Math.cos(turn), far: this.rng.range(3, 7.5) };
    this.struck = this.rng.next() < 0.86;
  }

  step(dt: number): void {
    const [x, z] = this.ground.at, [bat, , bowl] = this.players as [Actor, Actor, Actor], was = this.t, end = z + PITCH / 2, top = z - PITCH / 2;
    for (const p of this.players) keep(p);
    this.t += dt;
    const t = this.t, { ball, hit } = this, landing = { x: x + 0.3 + hit.x * hit.far, z: end + hit.z * hit.far };
    bowl.clip = t < 1.5 ? 'run' : t < 2 ? 'throw' : 'idle';
    bowl.beat = t * 2;
    if (t < 1.5) bowl.z = top - 2.5 + (t / 1.5) * 2.6;
    else if (t > 4) this.go(bowl, x + 0.5, top - 2.5, 1.6, dt, 0);
    bat.clip = t > 2.15 && t < 2.7 ? 'bat' : 'idle';
    if (t < 1.6) Object.assign(ball, { x: bowl.x - 0.2, y: 1.2, z: bowl.z });
    else if (t < 2.3) {
      const k = (t - 1.6) / 0.7;
      Object.assign(ball, { x: x + 0.3, y: 1.7 * (1 - k) + 0.5 * k - Math.sin(k * Math.PI) * 0.6, z: top + 0.3 + (end - top - 0.3) * k });
    } else if (this.struck && t < 3.6) {
      const k = (t - 2.3) / 1.3;
      Object.assign(ball, { x: x + 0.3 + (landing.x - x - 0.3) * k, y: 0.5 * (1 - k) + 0.08 + Math.sin(k * Math.PI) * hit.far * 0.22, z: end + (landing.z - end) * k });
    } else if (!this.struck && t < 3.6) Object.assign(ball, { x, y: 0.6, z: end + 1.5 });
    if (was < 2.3 && t >= 2.3) {
      this.noise('bat', x, end);
      if (this.struck) this.runs += hit.far > 6.2 ? 4 : 1;
      if (this.struck && hit.far > 6.2) this.noise('cheer', x, z);
    }
    const fielders = this.players.slice(3), chaser = this.struck && t > 2.3 ? fielders.reduce((a, b) => (Math.hypot(a.x - landing.x, a.z - landing.z) <= Math.hypot(b.x - landing.x, b.z - landing.z) ? a : b)) : null;
    fielders.forEach((f, i) => {
      const [hx, hz] = HOMES[i] as readonly [number, number];
      if (f === chaser && t < 4.6) this.go(f, landing.x, landing.z, 3.4, dt, null);
      else this.go(f, x + hx, z + hz, 1.5, dt, Math.atan2(-hx, -hz + 2));
    });
    if (chaser && t > 3.9 && t < 4.6) Object.assign(ball, { x: chaser.x, y: 1, z: chaser.z });
    else if (t >= 4.6) {
      const k = clamp((t - 4.6) / 0.8, 0, 1), from = this.struck ? landing : { x, z: end + 1.5 };
      Object.assign(ball, { x: from.x + (bowl.x - from.x) * k, y: 1 + Math.sin(k * Math.PI) * 1.2, z: from.z + (bowl.z - from.z) * k });
    }
    if (t < 6.4) return;
    this.t = 0;
    this.aim();
  }

  private go(a: Actor, x: number, z: number, pace: number, dt: number, faces: number | null): void {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.08) {
      a.clip = 'idle';
      a.beat += dt * 0.5;
      if (faces !== null) a.heading += clamp(wrapAngle(faces - a.heading), -6 * dt, 6 * dt);
      return;
    }
    const k = Math.min(d, pace * dt) / d;
    a.x += dx * k;
    a.z += dz * k;
    a.heading += clamp(wrapAngle(Math.atan2(dx, dz) - a.heading), -9 * dt, 9 * dt);
    a.clip = pace > 2 ? 'run' : 'walk';
    a.beat += (pace * dt) / (pace > 2 ? 2.3 : 1.45);
  }
}

export const WEDDING = cfg.wedding;
