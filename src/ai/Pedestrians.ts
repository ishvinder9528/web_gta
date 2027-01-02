import type { CrimeKind, EventBus } from '../core/EventBus';
import { approach, clamp, wrapAngle, type Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import cfg from '../data/people.json';
import weapons from '../data/weapons.json';
import type { Outfit } from '../characters/PeopleArt';
import type { Vehicle } from '../vehicles/Vehicle';
import { addPerson, type Disc } from './Obstacles';
import type { Link, PavementGraph, Shelter, Stop } from './PavementGraph';
import type { Signals } from './Signals';

/** `duty` is an officer at work, who is told what to do by the police. */
export type Mood = 'duty' | 'walk' | 'wait' | 'idle' | 'chat' | 'shelter' | 'dodge' | 'flee' | 'report' | 'fight' | 'reel' | 'tumble' | 'down';

export interface Person {
  readonly id: number;
  /** Police. They have places of their own in the list, after everyone else. */
  readonly officer: boolean;
  active: boolean;
  outfit: number;
  mood: Mood;
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  /** Distance walked, which drives the walking frames. */
  stride: number;
  /** Seconds in this mood, and how long it should last. */
  time: number;
  lasts: number;
  pace: number;
  /** 0 to 1 each: how ready to hit back, and to call the police. */
  bold: number;
  civic: number;
  /** Metres to the side of the usual line, so people do not walk in single file. */
  aside: number;
  path: { stop: Stop; link: Link | null }[];
  deck: number;
  partner: Person | null;
  shelter: Shelter | null;
  /** Where the trouble is, while fleeing or reporting. */
  threat: { x: number; z: number } | null;
  crime: { kind: CrimeKind; x: number; z: number } | null;
  calling: boolean;
  blows: number;
  cooldown: number;
  /** The player hurt them, so they may take it up with Zoya. */
  wronged: boolean;
  /** Officers only: whether they carry a pistol, and whether it is raised or their hands are on someone. */
  armed: boolean;
  arms: 'down' | 'aim' | 'grab' | 'crouch';
  /** How much more they can take. */
  health: number;
  /** Knocked out: down for a good while, and in no mood to go on. */
  out: boolean;
  /** Seconds since Zoya last hurt them, so one beating counts as one crime. */
  sore: number;
}

/** What people can tell about Zoya. */
export interface PlayerSight {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  onFoot: boolean;
  /** The vehicle she drives. */
  vehicle: Vehicle | null;
}

const POP = cfg.population, W = weapons.people;
const BODY = 0.3;

/** Everyone on foot: where they walk, whom they meet, and what they do when things go wrong. */
export class Pedestrians {
  readonly people: Person[];
  /** 0 dry to 1 pouring. */
  rain = 0;
  /** Share of the usual crowd that is out. */
  share = 1;
  /** Share of those who go out at this hour and in this weather. */
  crowd = 1;
  /** Share of the usual distance at which they notice things. */
  sight = 1;
  /** Whether a spot is holy ground, where nobody keeps up a quarrel and no officer goes. */
  haven: (x: number, z: number) => boolean = () => false;
  /** What an officer on duty wants to do: the velocity to move at. Null while there is nothing to respond to. */
  duty: ((p: Person, player: PlayerSight, dt: number) => [number, number]) | null = null;
  private spawnIn = 0;
  private vehicles: readonly Vehicle[] = [];
  private readonly taken = new Map<Shelter, Person>();

  constructor(
    private readonly graph: PavementGraph, private readonly signals: Signals, private readonly outfits: readonly Outfit[], private readonly civilians: number,
    private readonly events: EventBus, private readonly rng: Rng,
    /** Whether one place can be seen from another. */
    private readonly sees: (from: Vec3, to: Vec3) => boolean,
    private readonly shovePlayer: (push: Vec3) => void,
    /** The most people out at once. */
    public most = POP.active,
    /** Places kept for officers. */
    officers = 0,
  ) {
    const places = Math.ceil(most * 1.15);
    this.people = Array.from({ length: places + officers }, (_, id) => ({
      id, officer: id >= places, active: false, outfit: 0, mood: 'walk', x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, heading: 0, stride: 0, time: 0, lasts: 0,
      pace: 1.3, bold: 0, civic: 0, aside: 0, path: [], deck: 0, partner: null, shelter: null, threat: null, crime: null, calling: false, blows: 0, cooldown: 0, wronged: false, armed: false, arms: 'down', health: 1, out: false, sore: Infinity,
    }));
    events.on('vehicle:exploded', ({ x, z }) => this.scare(x, z, cfg.panicRange));
    events.on('driver:out', (e) => this.driverOut(e));
    events.on('vehicle:horn', ({ x, z }) => {
      for (const p of this.people) if (p.active && ['idle', 'chat'].includes(p.mood) && Math.hypot(p.x - x, p.z - z) < 6) this.setOut(p);
    });
    events.on('crime:committed', (c) => this.witness(c));
  }

  get active(): number {
    return this.people.reduce((n, p) => n + (p.active && !p.officer ? 1 : 0), 0);
  }

  get officers(): Person[] {
    return this.people.filter((p) => p.officer && p.active);
  }

  /** Puts an officer on the street. Null when all of them are out already. */
  addOfficer(x: number, y: number, z: number, outfit: number, armed: boolean, onDuty: boolean): Person | null {
    const p = this.people.find((q) => q.officer && !q.active);
    if (!p) return null;
    this.enter(p, x, y, z, outfit);
    p.armed = armed;
    p.health = armed ? W.armed : W.constable;
    p.deck = Math.max(0, y - 0.16);
    if (onDuty) this.change(p, 'duty');
    else this.setOut(p);
    return p;
  }

  removeOfficer(p: Person): void {
    this.remove(p);
  }

  /** Somebody from elsewhere becomes one of the people on the street, and wants to get away from `threat`. False when there is no room. */
  join({ x, y, z, heading, outfit }: { x: number; y: number; z: number; heading: number; outfit: number }, threat: { x: number; z: number }): boolean {
    const p = this.people.find((q) => !q.active && !q.officer);
    if (!p) return false;
    this.enter(p, x, y, z, outfit);
    p.heading = heading;
    this.flee(p, threat);
    return true;
  }

  /** Calls officers on the beat to work, or sends those at work back to it. */
  callOut(on: boolean): void {
    for (const p of this.people) {
      if (!p.active || !p.officer || ['tumble', 'down', 'dodge', 'reel'].includes(p.mood) || (p.mood === 'duty') === on) continue;
      if (on) this.change(p, 'duty');
      else this.setOut(p);
    }
  }

  addTo(discs: Disc[]): void {
    for (const p of this.people) if (p.active) addPerson(discs, p, p, p.vx, p.vz, p.mood === 'down' ? 0.5 : BODY);
  }

  /** Fills the pavements around a place at once, in plain sight. For the start of a game. */
  populate(here: Vec3, vehicles: readonly Vehicle[]): void {
    this.vehicles = vehicles;
    for (let i = 0; i < 300 && this.active < this.wanted(here); i++) this.spawn(here, here, 4);
  }

  clear(): void {
    for (const p of this.people) if (p.active) this.remove(p);
  }

  /** Sends everyone near a place running. */
  scare(x: number, z: number, range: number): void {
    for (const p of this.people) if (p.active && Math.hypot(p.x - x, p.z - z) < range && !p.officer && !['tumble', 'down', 'report', 'reel'].includes(p.mood)) this.flee(p, { x, z });
  }

  step(dt: number, here: Vec3, eye: Vec3, player: PlayerSight, vehicles: readonly Vehicle[]): void {
    this.vehicles = vehicles;
    this.population(dt, here, eye);
    const moving = vehicles.filter((v) => v.speed > 2.5), near = vehicles.filter((v) => v.current.position.y < 6 && v.speed <= 6);
    for (const p of this.people) {
      if (!p.active) continue;
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.time += dt;
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.sore += dt;
      if (p.mood === 'tumble' || p.mood === 'down' || p.mood === 'reel') {
        this.fall(p, dt, player);
        continue;
      }
      this.watchTraffic(p, moving, player);
      this.watchPlayer(p, player);
      if ((p.mood as Mood) === 'tumble') continue;
      const [wx, wz] = this.decide(p, player, moving, dt);
      this.move(p, wx, wz, dt, near, player);
    }
  }

  // Coming and going

  private wanted(here: Vec3): number {
    return Math.min(this.most * this.share * this.crowd, Math.floor(this.graph.near(here.x, here.z, POP.spawnTo).length / POP.stopsEach));
  }

  private population(dt: number, here: Vec3, eye: Vec3): void {
    for (const p of this.people) {
      if (p.active && !p.officer && Math.hypot(p.x - here.x, p.z - here.z) > POP.despawnBeyond && Math.hypot(p.x - eye.x, p.z - eye.z) > POP.spawnFrom) this.remove(p);
    }
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return;
    this.spawnIn = 0.15;
    if (this.active < this.wanted(here)) this.spawn(here, eye, POP.spawnFrom);
  }

  /** Appears out of sight, or steps out of a door anywhere. */
  private spawn(here: Vec3, eye: Vec3, clear: number): void {
    const places = this.graph.near(here.x, here.z, POP.spawnTo).filter((s) => s.door || Math.hypot(s.x - eye.x, s.z - eye.z) > clear);
    const p = this.people.find((q) => !q.active && !q.officer);
    if (places.length === 0 || !p) return;
    const stop = this.rng.pick(places);
    if (this.people.some((q) => q.active && Math.hypot(q.x - stop.x, q.z - stop.z) < 1.6)) return;
    if (this.vehicles.some((v) => Math.hypot(v.current.position.x - stop.x, v.current.position.z - stop.z) < 7)) return;
    this.enter(p, stop.x, stop.y, stop.z, this.rng.int(0, this.civilians - 1));
    this.setOut(p, stop);
  }

  private enter(p: Person, x: number, y: number, z: number, outfit: number): void {
    const { rng } = this;
    Object.assign(p, {
      active: true, outfit, mood: 'walk', x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, heading: rng.range(-3, 3), stride: rng.range(0, 2), time: 0, lasts: 0,
      pace: rng.range(cfg.walk[0] as number, cfg.walk[1] as number), bold: rng.next(), civic: rng.next(), aside: rng.range(-0.4, 0.4),
      path: [], deck: 0, partner: null, shelter: null, threat: null, crime: null, calling: false, blows: 0, cooldown: 0, wronged: false, armed: false, arms: 'down', health: W.civilian, out: false, sore: Infinity,
    } satisfies Partial<Person>);
  }

  private remove(p: Person): void {
    this.change(p, 'walk');
    p.active = false;
    p.arms = 'down';
  }

  private driverOut({ x, y, z, heading, outfit, why }: { x: number; y: number; z: number; heading: number; outfit: number; why: 'robbed' | 'fire' }): void {
    const p = this.people.find((q) => !q.active && !q.officer) ?? this.people.filter((q) => !q.officer).reduce((a, b) => (Math.hypot(a.x - x, a.z - z) > Math.hypot(b.x - x, b.z - z) ? a : b));
    this.enter(p, x, y, z, outfit);
    p.heading = heading;
    if (why === 'fire') {
      this.flee(p, { x, z });
      return;
    }
    p.wronged = true;
    p.crime = { kind: 'carTheft', x, z };
    p.vx = Math.cos(heading) * 2.5;
    p.vz = -Math.sin(heading) * 2.5;
    p.vy = 1.6;
    this.change(p, 'tumble');
  }

  // Moods

  private change(p: Person, mood: Mood, lasts = 0): void {
    if (p.partner && mood !== 'chat') {
      const other = p.partner;
      p.partner = other.partner = null;
      if (other.mood === 'chat') this.change(other, 'walk');
    }
    if (p.shelter && mood !== 'shelter') {
      this.taken.delete(p.shelter);
      p.shelter = null;
    }
    p.mood = mood;
    p.time = 0;
    p.lasts = lasts;
    p.calling = false;
    p.arms = 'down';
  }

  /** Picks somewhere to go and the way there. Officers who are needed go back to work instead. */
  private setOut(p: Person, from = this.graph.nearest(p.x, p.z)): void {
    if (p.officer && this.duty) {
      this.change(p, 'duty');
      return;
    }
    this.change(p, 'walk');
    p.path = [];
    if (!from) return;
    for (let i = 0; i < 4 && p.path.length === 0; i++) {
      const reach = this.rng.range(cfg.trip[0] as number, cfg.trip[1] as number), a = this.rng.range(0, Math.PI * 2);
      const around = this.graph.near(from.x + Math.cos(a) * reach, from.z + Math.sin(a) * reach, 14);
      const doors = around.filter((s) => s.door), list = doors.length > 0 && !p.officer && this.rng.next() < cfg.doorShare ? doors : around.filter((s) => !s.door);
      if (list.length > 0) p.path = this.graph.route(from, this.rng.pick(list)) ?? [];
    }
    if (p.path.length === 0) p.path = [{ stop: from, link: null }];
    // No need to go back to the first stop when already past it.
    const [first, second] = p.path;
    if (first && second && Math.hypot(second.stop.x - p.x, second.stop.z - p.z) < Math.hypot(second.stop.x - first.stop.x, second.stop.z - first.stop.z) && second.link?.kind === 'walk') p.path.shift();
  }

  private flee(p: Person, threat: { x: number; z: number }): void {
    this.change(p, 'flee', this.rng.range(cfg.flee[0] as number, cfg.flee[1] as number));
    p.threat = { ...threat };
    p.path = [];
  }

  /** Those who saw it decide whether to call it in. It takes them a few seconds. */
  private witness({ kind, x, z }: { kind: CrimeKind; x: number; z: number }): void {
    for (const p of this.people) {
      if (!p.active || p.officer || ['tumble', 'down', 'fight', 'report', 'reel'].includes(p.mood) || Math.hypot(p.x - x, p.z - z) > cfg.witness.range * this.sight) continue;
      if (!this.sees({ x: p.x, y: p.y + 1.5, z: p.z }, { x, y: p.y + 1.2, z })) continue;
      if (p.civic > cfg.witness.civic) this.report(p, { kind, x, z });
      else if (kind !== 'carTheft') this.flee(p, { x, z });
    }
  }

  private report(p: Person, crime: { kind: CrimeKind; x: number; z: number }): void {
    this.change(p, 'report', 14);
    p.crime = { ...crime };
    p.threat = { x: crime.x, z: crime.z };
    p.path = [];
  }

  private knock(p: Person, vx: number, vz: number, up: number, by: number | null, players: boolean): void {
    this.change(p, 'tumble');
    p.vx = vx;
    p.vz = vz;
    p.vy = up;
    p.heading = Math.atan2(-vx, -vz);
    p.wronged ||= players;
    this.events.emit('person:hit', { id: p.id, x: p.x, y: p.y, z: p.z, speed: Math.hypot(vx, vz), by });
    if (!players) return;
    const kind = p.officer ? 'officerHurt' : by === null ? 'assault' : 'hitAndRun';
    p.crime = { kind, x: p.x, z: p.z };
    this.events.emit('crime:committed', p.crime);
  }

  /** Zoya hits them with something. `floor` knocks them down whatever they have left. */
  strike(p: Person, push: { x: number; z: number }, damage: number, floor = false): void {
    if (!p.active || p.mood === 'tumble' || p.mood === 'down') return;
    p.health -= damage;
    p.out = p.health <= 0;
    p.wronged = true;
    p.arms = 'down';
    const first = p.sore > 10, over = p.out || floor, { x, y, z } = p;
    p.sore = 0;
    this.change(p, over ? 'tumble' : 'reel', W.reel);
    p.vx = push.x;
    p.vz = push.z;
    if (over) p.vy = 2.6;
    if (push.x !== 0 || push.z !== 0) p.heading = Math.atan2(-push.x, -push.z);
    this.events.emit('person:struck', { id: p.id, x, y, z, out: p.out, officer: p.officer });
    if (p.out && p.armed) this.events.emit('officer:dropped', { x: x + push.x * 0.15, y, z: z + push.z * 0.15 });
    if (!first) return;
    p.crime = { kind: p.officer ? 'officerHurt' : 'assault', x, z };
    this.events.emit('crime:committed', p.crime);
  }

  /** Officers do not cross onto holy ground, whatever pushes them. */
  private bars(p: Person, x: number, z: number): boolean {
    return p.officer && this.haven(x, z) && !this.haven(p.x, p.z);
  }

  /** In the air, then flat out for a moment, then up again. Nobody is badly hurt. */
  private fall(p: Person, dt: number, player: PlayerSight): void {
    const floor = this.graph.heightAt(p.x, p.z, p.deck);
    if (p.mood === 'tumble') {
      p.vy -= 15 * dt;
      const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
      if (this.graph.open(nx, nz) && !this.bars(p, nx, nz)) {
        p.x = nx;
        p.z = nz;
      } else p.vx = p.vz = 0;
      p.y = Math.max(floor, p.y + p.vy * dt);
      if (p.y > floor || p.vy > 0) return;
      const [least, most] = (p.out ? W.out : cfg.knock.down) as [number, number];
      this.change(p, 'down', p.out && p.officer ? W.officerOut : this.rng.range(least, most));
      return;
    }
    const slide = Math.exp(-7 * dt);
    p.vx *= slide;
    p.vz *= slide;
    const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
    if (this.graph.open(nx, nz) && !this.bars(p, nx, nz)) {
      p.x = nx;
      p.z = nz;
    }
    p.y = floor;
    if (p.time < p.lasts) return;
    p.vx = p.vz = 0;
    if (p.out) {
      // Up again, sore and with somewhere else to be.
      p.out = false;
      p.health = W.civilian * 0.6;
      if (p.officer) this.setOut(p);
      else this.flee(p, player);
    } else if (p.officer && this.duty) this.change(p, 'duty');
    else if (!p.wronged || p.officer) this.setOut(p);
    else if (p.bold > 1 - cfg.fight.bold && Math.hypot(player.x - p.x, player.z - p.z) < 14) {
      this.change(p, 'fight', cfg.fight.seconds);
      p.blows = 0;
    } else if (p.civic > cfg.witness.civic) this.report(p, p.crime ?? { kind: 'carTheft', x: p.x, z: p.z });
    else this.flee(p, player);
    p.wronged = false;
  }

  /** Jumps clear of anything about to hit them, and is knocked over by whatever does. */
  private watchTraffic(p: Person, moving: readonly Vehicle[], player: PlayerSight): void {
    for (const v of moving) {
      const c = v.current.position, dx = p.x - c.x, dz = p.z - c.z;
      if (Math.abs(dx) > 34 || Math.abs(dz) > 34 || Math.abs(p.y - c.y) > 1.6) continue;
      const { length, width } = v.spec.size, h = v.heading, fx = Math.sin(h), fz = Math.cos(h);
      const ahead = dx * fx + dz * fz, left = dx * fz - dz * fx, speed = v.speed;
      if (Math.abs(ahead) < length / 2 + 0.2 && Math.abs(left) < width / 2 + 0.2) {
        const hers = v === player.vehicle;
        if (speed >= cfg.knock.vehicleSpeed) {
          const aside = Math.sign(left || 1) * 1.6;
          this.knock(p, v.velocity.x * 0.7 + fz * aside, v.velocity.z * 0.7 - fx * aside, Math.min(6, 1.8 + speed * 0.16), v.id, hers);
          return;
        }
      }
      if (p.mood === 'dodge') continue;
      const way = Math.sign(v.forwardSpeed) || 1, vx = v.velocity.x / speed, vz = v.velocity.z / speed;
      const toFront = (dx * vx + dz * vz) - (length / 2) * Math.abs(way), off = dx * vz - dz * vx;
      // Everyday drivers brake for people, so only one who can no longer stop is worth a leap.
      const reach = v === player.vehicle ? speed * cfg.dodge.ahead + 1 : (speed * speed) / 15 + 0.6;
      if (toFront < -length || toFront > reach || Math.abs(off) > width / 2 + (v === player.vehicle ? cfg.dodge.room : 0.3)) continue;
      for (const side of [Math.sign(off || p.aside || 1), -Math.sign(off || p.aside || 1)]) {
        const jx = vz * side, jz = -vx * side;
        if (!this.graph.open(p.x + jx * 1.6, p.z + jz * 1.6)) continue;
        this.change(p, 'dodge', cfg.dodge.seconds);
        p.vx = jx * cfg.dodge.speed;
        p.vz = jz * cfg.dodge.speed;
        p.threat = { x: c.x, z: c.z };
        break;
      }
    }
  }

  /** Zoya at a sprint bowls people over. */
  private watchPlayer(p: Person, player: PlayerSight): void {
    if (!player.onFoot || Math.abs(player.y - p.y) > 1.2) return;
    const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz), speed = Math.hypot(player.vx, player.vz);
    if (d > 0.62 || speed < cfg.knock.playerSpeed || dx * player.vx + dz * player.vz < 0) return;
    this.knock(p, player.vx * 0.75, player.vz * 0.75, 2.2, null, true);
  }

  // What to do next. Each returns the velocity they want.

  private decide(p: Person, player: PlayerSight, moving: readonly Vehicle[], dt: number): [number, number] {
    const over = p.time >= p.lasts;
    switch (p.mood) {
      case 'dodge':
        if (over) this.setOut(p);
        return [p.vx, p.vz];
      case 'idle':
        if (over) this.setOut(p);
        return STILL;
      case 'chat': {
        const other = p.partner;
        if (over || !other) {
          this.setOut(p);
          return STILL;
        }
        const dx = other.x - p.x, dz = other.z - p.z, d = Math.hypot(dx, dz) || 1;
        this.turn(p, Math.atan2(dx, dz));
        const k = clamp((d - 0.95) * 1.5, -0.6, 0.6);
        return Math.abs(d - 0.95) < 0.08 ? STILL : [(dx / d) * k, (dz / d) * k];
      }
      case 'shelter': {
        const s = p.shelter;
        if (over || !s) {
          this.setOut(p);
          return STILL;
        }
        const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
        if (d > 0.15) return [(dx / d) * Math.min(1.6, d * 3), (dz / d) * Math.min(1.6, d * 3)];
        this.turn(p, Math.sin(p.id * 7.3) * 0.7);
        return STILL;
      }
      case 'flee':
        if (over) {
          this.setOut(p);
          return STILL;
        }
        return this.runFrom(p);
      case 'report': return this.callIn(p, player);
      case 'fight': return this.takeOn(p, player);
      case 'duty':
        if (this.duty) return this.duty(p, player, dt);
        this.setOut(p);
        return STILL;
      default: return this.walk(p, moving);
    }
  }

  private walk(p: Person, moving: readonly Vehicle[]): [number, number] {
    const next = p.path[0];
    if (!next) {
      if (this.graph.paved(p.x, p.z) && this.rng.next() < 0.5) this.change(p, 'idle', this.rng.range(cfg.idle[0] as number, cfg.idle[1] as number));
      else this.setOut(p);
      return STILL;
    }
    const { stop, link } = next, onRoad = link !== null && (link.kind === 'cross' || link.kind === 'mouth');
    // Look before stepping off the kerb.
    if (p.mood === 'wait' || (onRoad && p.lasts !== stop.id + 1)) {
      if (link && onRoad && !this.safeToCross(p, link, moving)) {
        if (p.mood !== 'wait') this.change(p, 'wait');
        this.turn(p, Math.atan2(stop.x - p.x, stop.z - p.z));
        return STILL;
      }
      this.change(p, 'walk');
      // Remembers that this crossing has been checked.
      p.lasts = stop.id + 1;
    }
    const dx = stop.x - p.x, dz = stop.z - p.z, d = Math.hypot(dx, dz);
    // Everyone keeps a little to their own side of the line, except at doors and kerbs.
    const side = link?.kind === 'walk' && p.path.length > 1 && p.path[1]?.link?.kind === 'walk' && d > 1.2 ? p.aside : 0;
    if (d < 0.55 + Math.abs(p.aside) * 0.5) {
      p.path.shift();
      p.deck = Math.max(0, stop.y - 0.16);
      this.arrive(p, stop);
    }
    const wet = this.rain > cfg.shelterAbove && !this.covered(p), speed = p.pace * (onRoad || wet ? cfg.hurry : 1);
    const k = side / (d || 1), gx = dx + dz * k, gz = dz - dx * k, g = Math.hypot(gx, gz) || 1;
    return [(gx / g) * speed, (gz / g) * speed];
  }

  private covered(p: Person): boolean {
    if (p.officer) return true;
    const o = this.outfits[p.outfit];
    return o !== undefined && (o.umbrella || o.headwear === 'hood' || o.headwear === 'straw');
  }

  private arrive(p: Person, stop: Stop): void {
    const { rng } = this;
    if (stop.door && p.path.length === 0) {
      if (Math.hypot(stop.x - p.x, stop.z - p.z) < 0.9) this.remove(p);
      return;
    }
    if (this.rain > cfg.shelterAbove && !this.covered(p) && !p.shelter && rng.next() < 0.25 && this.seekShelter(p)) return;
    // Nobody stands about in the road.
    if (p.officer || p.path[0]?.link?.kind !== 'walk' || !this.graph.paved(p.x, p.z)) return;
    if (rng.next() < cfg.idleChance) {
      this.change(p, 'idle', rng.range(cfg.idle[0] as number, cfg.idle[1] as number));
      return;
    }
    if (this.rain > cfg.shelterAbove && !this.covered(p)) return;
    const other = this.people.find((q) => q !== p && q.active && !q.officer && (q.mood === 'walk' || q.mood === 'idle') && this.graph.paved(q.x, q.z) && Math.hypot(q.x - p.x, q.z - p.z) < 2.4);
    if (!other || rng.next() > cfg.chatChance) return;
    const lasts = rng.range(cfg.chat[0] as number, cfg.chat[1] as number);
    this.change(p, 'chat', lasts);
    this.change(other, 'chat', lasts);
    p.partner = other;
    other.partner = p;
  }

  private seekShelter(p: Person): boolean {
    const free = this.graph.shelters.filter((s) => !this.taken.has(s) && Math.hypot(s.x - p.x, s.z - p.z) < cfg.shelterReach)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const spot = free[0], from = this.graph.nearest(p.x, p.z);
    if (!spot || !from) return false;
    if (Math.hypot(spot.x - p.x, spot.z - p.z) < 4.5) {
      this.change(p, 'shelter', this.rng.range(cfg.shelter[0] as number, cfg.shelter[1] as number));
      p.shelter = spot;
      this.taken.set(spot, p);
      return true;
    }
    const way = this.graph.route(from, spot.stop, 300);
    // Goes as far as the pavement outside, then looks again from there.
    if (way && way.length > 1) p.path = way.slice(0, -1);
    return false;
  }

  private safeToCross(p: Person, link: Link, moving: readonly Vehicle[]): boolean {
    const { junction, arm } = link, takes = link.length / (p.pace * cfg.hurry) + 0.4;
    if (junction && arm !== undefined && link.kind === 'cross' && this.signals.has(junction)) return this.signals.redLeft(junction, arm) > takes;
    const mx = (p.x + link.to.x) / 2, mz = (p.z + link.to.z) / 2, patient = p.mood !== 'wait' || p.time < cfg.crossingPatience;
    return !moving.some((v) => {
      const c = v.current.position, dx = mx - c.x, dz = mz - c.z, d = Math.hypot(dx, dz);
      if (d > 40) return false;
      const along = (dx * v.velocity.x + dz * v.velocity.z) / v.speed;
      const wide = Math.sqrt(Math.max(0, d * d - along * along));
      return along > -4 && wide < link.length / 2 + 2 && along < (patient ? v.speed * takes : 8 + v.speed * 0.6);
    });
  }

  /** Runs from stop to stop, each further from the trouble than the last. */
  private runFrom(p: Person): [number, number] {
    const threat = p.threat ?? p, speed = this.runSpeed(p);
    const next = p.path[0];
    if (!next || Math.hypot(next.stop.x - p.x, next.stop.z - p.z) < 0.8) {
      const from = next?.stop ?? this.graph.nearest(p.x, p.z);
      if (from) {
        const away = (s: Stop): number => Math.hypot(s.x - threat.x, s.z - threat.z);
        const ways = from.links.filter((l) => !l.to.door), best = ways.length > 0 ? ways.reduce((a, b) => (away(a.to) >= away(b.to) ? a : b)) : null;
        p.path = best && next ? [{ stop: best.to, link: best }] : [{ stop: from, link: null }];
        p.deck = Math.max(0, from.y - 0.16);
      }
    }
    const goal = p.path[0]?.stop;
    let dx = goal ? goal.x - p.x : p.x - threat.x, dz = goal ? goal.z - p.z : p.z - threat.z;
    // Never towards the trouble, whatever the pavement does.
    const tx = p.x - threat.x, tz = p.z - threat.z, near = Math.hypot(tx, tz);
    if (near < 7 && dx * tx + dz * tz < 0) [dx, dz] = [tx, tz];
    const d = Math.hypot(dx, dz) || 1;
    return [(dx / d) * speed, (dz / d) * speed];
  }

  private runSpeed(p: Person): number {
    return (cfg.run[0] as number) + ((cfg.run[1] as number) - (cfg.run[0] as number)) * p.bold;
  }

  private callIn(p: Person, player: PlayerSight): [number, number] {
    const w = cfg.witness, d = Math.hypot(player.x - p.x, player.z - p.z);
    if (d < w.scareRange && p.time > 0.3) {
      // Caught in the act of telling. The report is lost.
      this.flee(p, player);
      return STILL;
    }
    if (!p.calling) {
      const away = p.threat ? Math.hypot(p.x - p.threat.x, p.z - p.threat.z) : 99;
      if (p.time < 3 && away < w.stepBack) return this.runFrom(p);
      p.calling = true;
      p.time = 0;
      p.path = [];
    }
    if (p.threat) this.turn(p, Math.atan2(p.threat.x - p.x, p.threat.z - p.z));
    if (p.time >= w.callSeconds) {
      if (p.crime) this.events.emit('crime:reported', { ...p.crime, by: p.id });
      this.flee(p, p.threat ?? player);
    }
    return STILL;
  }

  private takeOn(p: Person, player: PlayerSight): [number, number] {
    const f = cfg.fight, dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz) || 1;
    if (!player.onFoot && p.time > 1.5) {
      this.report(p, { kind: 'carTheft', x: player.x, z: player.z });
      return STILL;
    }
    if (p.time > p.lasts || p.blows >= f.blows || d > 18 || this.haven(player.x, player.z) || this.haven(p.x, p.z)) {
      this.setOut(p);
      return STILL;
    }
    this.turn(p, Math.atan2(dx, dz));
    if (d < f.reach) {
      if (p.cooldown === 0 && player.onFoot) {
        p.cooldown = f.every;
        p.blows++;
        this.shovePlayer({ x: (dx / d) * f.push, y: 1.6, z: (dz / d) * f.push });
      }
      return STILL;
    }
    // A moment after each shove to get their breath back.
    return p.cooldown > f.every - 0.45 ? STILL : [(dx / d) * 4.6, (dz / d) * 4.6];
  }

  // Moving

  turn(p: Person, heading: number): void {
    p.heading += clamp(wrapAngle(heading - p.heading), -0.18, 0.18);
  }

  private move(p: Person, wx: number, wz: number, dt: number, vehicles: readonly Vehicle[], player: PlayerSight): void {
    const rate = cfg.acceleration * dt;
    if (p.mood !== 'dodge') {
      p.vx = approach(p.vx, wx, rate);
      p.vz = approach(p.vz, wz, rate);
    }
    let sx = 0, sz = 0;
    const from = (x: number, z: number, reach: number, firm: number): void => {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d >= reach) return;
      const k = ((reach - d) * firm) / (d || 1);
      // A little to the left as well, so two people meeting head-on slip past each other.
      sx += dx * k + dz * k * 0.6;
      sz += dz * k - dx * k * 0.6;
    };
    for (const q of this.people) if (q !== p && q.active && q !== p.partner && q.mood !== 'tumble') from(q.x, q.z, p.mood === 'shelter' || q.mood === 'shelter' ? 0.35 : 0.62, 5);
    if (player.onFoot && Math.abs(player.y - p.y) < 1.4) from(player.x, player.z, p.mood === 'fight' || p.mood === 'duty' ? 0.55 : 0.75, 12);
    for (const v of vehicles) {
      const c = v.current.position, dx = p.x - c.x, dz = p.z - c.z;
      if (Math.abs(dx) > 5 || Math.abs(dz) > 5 || Math.abs(p.y - c.y) > 1.6) continue;
      const { length, width } = v.spec.size, h = v.heading, fx = Math.sin(h), fz = Math.cos(h), along = dx * fx + dz * fz, left = dx * fz - dz * fx;
      const outX = Math.abs(left) - width / 2 - BODY, outZ = Math.abs(along) - length / 2 - BODY;
      if (outX >= 0.25 || outZ >= 0.25) continue;
      // Out by the nearest side, and along it towards wherever they are going.
      const bySide = outX > outZ, out = (0.25 - Math.max(outX, outZ)) * 9;
      const [ox, oz] = bySide ? [fz * Math.sign(left), -fx * Math.sign(left)] : [fx * Math.sign(along), fz * Math.sign(along)];
      const slideX = bySide ? fx : fz, slideZ = bySide ? fz : -fx, slide = Math.sign(wx * slideX + wz * slideZ) * Math.min(1.4, Math.hypot(wx, wz));
      sx += ox * out + slideX * slide;
      sz += oz * out + slideZ * slide;
    }
    const push = Math.hypot(sx, sz), most = 3.5, k = push > most ? most / push : 1;
    const x = p.x + (p.vx + sx * k) * dt, z = p.z + (p.vz + sz * k) * dt;
    const free = !['dodge', 'flee', 'fight', 'chat', 'duty'].includes(p.mood) && push < 0.01;
    if (this.bars(p, x, z)) p.vx = p.vz = 0;
    else if (free || this.graph.open(x, z) || !this.graph.open(p.x, p.z)) {
      p.x = x;
      p.z = z;
    } else if (this.graph.open(x, p.z) && !this.bars(p, x, p.z)) p.x = x;
    else if (this.graph.open(p.x, z) && !this.bars(p, p.x, z)) p.z = z;
    p.y = this.graph.heightAt(p.x, p.z, p.deck);
    const speed = Math.hypot(p.vx, p.vz);
    p.stride += speed * dt;
    if (speed > 0.25 && p.mood !== 'chat' && p.mood !== 'fight' && p.arms === 'down') this.turn(p, Math.atan2(p.vx, p.vz));
  }
}

const STILL: [number, number] = [0, 0];
