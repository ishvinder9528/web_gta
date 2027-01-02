import type { Vec3 } from '../core/math';
import { clamp } from '../core/math';
import type { Rng } from '../core/Rng';
import cfg from '../data/visitors.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Rect } from '../world/Kit';
import { USE, type GroundMap } from '../world/town/GroundMap';
import type { Vehicle } from '../vehicles/Vehicle';

/** A place that people come to see or to pray at, and who comes. */
export interface Sight extends Rect {
  name: string;
  /** Where they look when they face it. */
  heart: readonly [number, number];
  people: number;
  /** Outfits, as numbers. */
  wear: readonly number[];
  /** Holy places have people who sit and pray, and nobody is ever hurt there. */
  holy: boolean;
}

export type Doing = 'stand' | 'talk' | 'photo' | 'pray' | 'sit' | 'walk' | 'run';

export interface Visitor {
  outfit: number;
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  heading: number;
  stride: number;
  doing: Doing;
  /** What they will do on arrival. */
  then: Doing;
  /** Seconds left of it. */
  left: number;
  path: number[];
  faces: number | null;
  /** Under a roof, where nobody needs an umbrella. */
  indoors: boolean;
  readonly phase: number;
}

const RADIUS = 0.38, HEIGHT = 1.6, STEP = 0.62;
/** How far from the middle of a cell someone may stand, and still be clear of the walls. */
const OFF = 0.22;
const DOWN: Vec3 = { x: 0, y: -1, z: 0 }, UP: Vec3 = { x: 0, y: 1, z: 0 };
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** A one-metre map of where a person can stand in a place, found by feeling for the floor and the walls. */
export class Footing {
  readonly width: number;
  readonly depth: number;
  /** Height of the floor in each cell. Not a number where nobody can stand. */
  readonly floor: Float32Array;
  readonly roofed: Uint8Array;
  readonly cells: number[] = [];
  private queue: [cell: number, from: number][] = [];

  constructor(private readonly physics: PhysicsWorld, private readonly map: GroundMap, readonly x0: number, readonly z0: number, x1: number, z1: number) {
    this.width = Math.floor(x1 - x0);
    this.depth = Math.floor(z1 - z0);
    this.floor = new Float32Array(this.width * this.depth).fill(NaN);
    this.roofed = new Uint8Array(this.floor.length);
    for (let c = 0; c < this.floor.length; c++) {
      const use = map.useAt(this.x(c), this.z(c));
      if (use === USE.reserved || use === USE.open) this.queue.push([c, 0]);
    }
  }

  x(cell: number): number {
    return this.x0 + 0.5 + (cell % this.width);
  }

  z(cell: number): number {
    return this.z0 + 0.5 + Math.floor(cell / this.width);
  }

  cellAt(x: number, z: number): number | null {
    const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0);
    if (i < 0 || j < 0 || i >= this.width || j >= this.depth) return null;
    const c = j * this.width + i;
    return Number.isNaN(this.floor[c]) ? null : c;
  }

  /** Looks at some more cells. True once the whole place is known. */
  survey(budget: number): boolean {
    for (let n = 0; n < budget; n++) {
      const next = this.queue.pop();
      if (!next) return true;
      const [c, from] = next;
      if (!Number.isNaN(this.floor[c])) continue;
      const x = this.x(c), z = this.z(c), y0 = from + STEP, hit = this.physics.ray({ x, y: y0, z }, DOWN, STEP * 2 + 0.1);
      if (!hit || hit.distance < 0.01 || this.physics.capsuleBlocked({ x, y: hit.point.y + 0.3, z }, RADIUS, HEIGHT - 0.3)) continue;
      const y = hit.point.y;
      this.floor[c] = y;
      this.roofed[c] = this.physics.ray({ x, y: y + 1.5, z }, UP, 9) ? 1 : 0;
      this.cells.push(c);
      // Up the steps from here.
      if (y > 0.1) for (const [dx, dz] of WAYS.slice(0, 4)) {
        const i = (c % this.width) + dx, k = c + dx + dz * this.width;
        if (i >= 0 && i < this.width && k >= 0 && k < this.floor.length && Number.isNaN(this.floor[k])) {
          const use = this.map.useAt(this.x(k), this.z(k));
          if (use === USE.reserved || use === USE.open) this.queue.push([k, y]);
        }
      }
    }
    return this.queue.length === 0;
  }

  private neighbours(c: number, each: (k: number) => void): void {
    const i = c % this.width, ok = (k: number): boolean => Math.abs((this.floor[k] as number) - (this.floor[c] as number)) < STEP;
    for (const [dx, dz] of WAYS) {
      const k = c + dx + dz * this.width;
      if (i + dx < 0 || i + dx >= this.width || k < 0 || k >= this.floor.length || !ok(k)) continue;
      // Never cuts a corner.
      if (dx && dz && !(ok(c + dx) && ok(c + dz * this.width))) continue;
      each(k);
    }
  }

  /** The shortest way between two cells, first step first. Null when there is none. */
  route(from: number, to: number): number[] | null {
    if (from === to) return [];
    const before = new Int32Array(this.floor.length).fill(-1), queue = [to];
    before[to] = to;
    for (let n = 0; n < queue.length; n++) {
      const c = queue[n] as number;
      if (c === from) {
        const path: number[] = [];
        for (let k = c; k !== to;) path.push((k = before[k] as number));
        return path;
      }
      this.neighbours(c, (k) => {
        if (before[k] !== -1) return;
        before[k] = c;
        queue.push(k);
      });
    }
    return null;
  }

  /** Whether the straight line between two cells is clear all the way. */
  straight(a: number, b: number): boolean {
    const ax = this.x(a), az = this.z(a), dx = this.x(b) - ax, dz = this.z(b) - az, n = Math.ceil(Math.hypot(dx, dz) / 0.4);
    let y = this.floor[a] as number;
    for (let i = 1; i <= n; i++) for (const s of [-0.3, 0.3]) {
      const t = i / n, k = this.cellAt(ax + dx * t - (dz / (n * 0.4)) * s, az + dz * t + (dx / (n * 0.4)) * s);
      if (k === null || Math.abs((this.floor[k] as number) - y) > STEP) return false;
      y = this.floor[k] as number;
    }
    return true;
  }
}

interface Place {
  sight: Sight;
  footing: Footing;
  known: boolean;
  people: Visitor[] | null;
}

/** What the crowds can tell about everything else. */
export interface Around {
  here: Vec3;
  onFoot: boolean;
  /** She holds something that hurts. */
  menacing: boolean;
  /** 0 to 1: how many of them come out at this hour and in this weather. */
  crowd: number;
  rain: number;
  vehicles: readonly Vehicle[];
}

/**
 * The crowds at the sights. They stroll, chat, queue, take pictures, sit and pray, and keep to their own place,
 * so they cost little. Where there can be trouble they turn into ordinary passers-by, who know what to do about it.
 */
export class Visitors {
  private readonly places: Place[];

  constructor(
    sights: readonly Sight[], physics: PhysicsWorld, map: GroundMap, private readonly rng: Rng,
    /** Hands someone over to the streets. False when those are full. */
    private readonly join: (v: Visitor) => boolean,
  ) {
    const m = cfg.margin;
    // Big places are looked at in pieces, because only what is near is solid.
    this.places = sights.flatMap((sight) => {
      const [x0, z0, x1, z1] = [sight.min[0] - m, sight.min[1] - m, sight.max[0] + m, sight.max[1] + m], across = Math.ceil((x1 - x0) / cfg.piece), down = Math.ceil((z1 - z0) / cfg.piece), share = across * down;
      return Array.from({ length: share }, (_, n): Place => {
        const i = n % across, j = Math.floor(n / across), w = (x1 - x0) / across, d = (z1 - z0) / down;
        return { sight: { ...sight, people: Math.ceil(sight.people / share) }, footing: new Footing(physics, map, x0 + i * w, z0 + j * d, x0 + (i + 1) * w, z0 + (j + 1) * d), known: false, people: null };
      });
    });
  }

  /** Everyone at the sights near her. */
  *all(): Generator<Visitor> {
    for (const p of this.places) if (p.people) yield* p.people;
  }

  /** The people of one place, for a look at them. */
  at(name: string): Visitor[] {
    return this.places.flatMap((p) => (p.sight.name === name ? p.people ?? [] : []));
  }

  footingsOf(name: string): Footing[] {
    return this.places.filter((p) => p.sight.name === name).map((p) => p.footing);
  }

  clear(): void {
    for (const p of this.places) p.people = null;
  }

  step(dt: number, around: Around): void {
    let budget = cfg.survey;
    for (const place of this.places) {
      const away = this.away(place, around.here);
      if (place.people && away > cfg.leave) place.people = null;
      if (away > cfg.come) continue;
      if (!place.known && budget > 0) {
        place.known = place.footing.survey(budget);
        budget = 0;
      }
      if (!place.known) continue;
      place.people ??= this.gather(place, around);
      for (let i = place.people.length - 1; i >= 0; i--) if (!this.live(place, place.people[i] as Visitor, dt, around)) place.people.splice(i, 1);
    }
  }

  /** A bang, or something ugly. Everyone near it runs, as far as they can get. */
  scare(x: number, z: number): void {
    for (const place of this.places) for (const v of place.people ?? []) {
      if (v.doing === 'run' || Math.hypot(v.x - x, v.z - z) > cfg.scare) continue;
      const { footing } = place;
      let best: number | null = null, far = -Infinity;
      for (let i = 0; i < 12; i++) {
        const c = this.rng.pick(footing.cells), d = Math.hypot(footing.x(c) - x, footing.z(c) - z) - Math.hypot(footing.x(c) - v.x, footing.z(c) - v.z) * 0.4;
        if (d > far) [best, far] = [c, d];
      }
      if (best !== null) this.send(place, v, best, 'stand', true);
    }
  }

  private away({ footing: f }: Place, here: Vec3): number {
    return Math.hypot(Math.max(f.x0 - here.x, 0, here.x - f.x0 - f.width), Math.max(f.z0 - here.z, 0, here.z - f.z0 - f.depth));
  }

  private gather(place: Place, { crowd, rain }: Around): Visitor[] {
    const { footing, sight } = place, { rng } = this, list: Visitor[] = [];
    if (footing.cells.length < 12) return list;
    const most = Math.round(Math.min(sight.people * clamp(crowd, cfg.least, 1), footing.cells.length / 4.5));
    if (sight.holy) this.queue(place, list);
    for (let tries = 0; list.length < most && tries < most * 3; tries++) {
      const roll = rng.next();
      if (roll < 0.3 && most - list.length > 1) this.company(place, list, Math.min(rng.int(2, 4), most - list.length));
      else {
        const doing = this.choose(sight, footing, null), cell = this.pick(place, doing, rain);
        list.push(this.visitor(place, cell, doing));
        if (roll > 0.75) this.stroll(place, list.at(-1) as Visitor, rain);
      }
    }
    return list;
  }

  /** A line of people at the south gate, waiting their turn to go in. */
  private queue(place: Place, list: Visitor[]): void {
    const { footing, sight } = place, z = sight.max[1] + 2.4;
    for (let i = 0; i < cfg.queue; i++) {
      const x = sight.heart[0] + 0.9, vz = z - i * 0.95, cell = footing.cellAt(x, vz);
      if (cell === null || footing.roofed[cell]) continue;
      const v = this.visitor(place, cell, 'stand');
      v.x = v.px = x + this.rng.range(-0.12, 0.12);
      v.z = v.pz = vz;
      v.heading = v.faces = Math.PI;
      v.left = (cfg.queue - i) * -4 + 60;
      list.push(v);
    }
  }

  /** A few people who stand in a ring and talk. */
  private company(place: Place, list: Visitor[], n: number): void {
    const { footing } = place, c = this.pick(place, 'stand', 0), x = footing.x(c), z = footing.z(c), turn = this.rng.range(0, 6);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2, vx = x + Math.sin(a) * 0.62, vz = z + Math.cos(a) * 0.62, cell = footing.cellAt(vx, vz);
      if (cell === null) continue;
      const v = this.visitor(place, cell, 'talk');
      v.x = v.px = clamp(vx, footing.x(cell) - OFF, footing.x(cell) + OFF);
      v.z = v.pz = clamp(vz, footing.z(cell) - OFF, footing.z(cell) + OFF);
      v.heading = a + Math.PI;
      list.push(v);
    }
  }

  private visitor({ footing, sight }: Place, cell: number, doing: Doing): Visitor {
    const { rng } = this, x = footing.x(cell) + rng.range(-OFF, OFF), z = footing.z(cell) + rng.range(-OFF, OFF), y = footing.floor[cell] as number;
    const v: Visitor = { outfit: rng.pick(sight.wear), x, y, z, px: x, py: y, pz: z, heading: 0, stride: rng.range(0, 2), doing, then: doing, left: 0, path: [], faces: null, indoors: footing.roofed[cell] === 1, phase: rng.range(0, 10) };
    this.begin(v, doing, sight);
    // Not everyone moves on at the same moment.
    v.left *= rng.range(0.2, 1);
    v.heading = v.faces ?? rng.range(-Math.PI, Math.PI);
    return v;
  }

  private choose({ holy }: Sight, footing: Footing, cell: number | null): Doing {
    const roll = this.rng.next();
    if (!holy) return roll < 0.4 ? 'photo' : 'stand';
    if (cell !== null && !footing.roofed[cell]) return roll < 0.5 ? 'pray' : 'stand';
    return roll < 0.34 ? 'sit' : roll < 0.62 ? 'pray' : 'stand';
  }

  /** Somewhere to do it: sitting is for under a roof, and most of the rest is for the open. */
  private pick({ footing, sight: { min, max, heart } }: Place, doing: Doing, rain: number): number {
    const { rng } = this, roofed = doing === 'sit' || rng.next() < (rain > 0.5 ? 0.35 : 0.12);
    // Most keep to the court and the ways in, on the sunny side.
    const front = rng.next() < 0.75, fits = (c: number): boolean => {
      const x = footing.x(c), z = footing.z(c);
      return Boolean(footing.roofed[c]) === roofed && (!front || roofed || ((x > heart[0] + 2 || z > heart[1] + 2) && x > min[0] && x < max[0] && z > min[1] && z < max[1]));
    };
    let c = rng.pick(footing.cells);
    for (let i = 0; i < 24 && !fits(c); i++) c = rng.pick(footing.cells);
    return c;
  }

  private begin(v: Visitor, doing: Doing, { heart, holy }: Sight): void {
    const [low, high] = cfg.lasts[doing === 'run' || doing === 'walk' ? 'stand' : doing] as [number, number];
    v.doing = doing;
    v.left = this.rng.range(low, high);
    // The holiest part of most places is at the west end.
    v.faces = doing === 'pray' || doing === 'sit' || doing === 'photo' ? Math.atan2(heart[0] - (holy ? 6 : 0) - v.x, heart[1] - v.z) : null;
  }

  private stroll(place: Place, v: Visitor, rain: number): void {
    const then = this.choose(place.sight, place.footing, null);
    this.send(place, v, this.pick(place, then, rain), then, false);
  }

  private send({ footing, sight }: Place, v: Visitor, to: number, then: Doing, run: boolean): void {
    const from = footing.cellAt(v.x, v.z), path = from === null ? null : footing.route(from, to);
    if (!path || path.length === 0 || from === null) {
      this.begin(v, 'stand', sight);
      return;
    }
    // Keeps only the corners.
    const kept: number[] = [];
    let at = from;
    path.forEach((c, i) => {
      const next = path[i + 1];
      if (next !== undefined && footing.straight(at, next)) return;
      kept.push(c);
      at = c;
    });
    v.path = kept;
    v.then = then === 'sit' && !footing.roofed[to] ? 'stand' : then;
    v.doing = run ? 'run' : 'walk';
    v.faces = null;
  }

  /** One step of somebody's visit. False once they have left it for the street. */
  private live(place: Place, v: Visitor, dt: number, { here, onFoot, menacing, rain, vehicles }: Around): boolean {
    const { footing, sight } = place;
    v.px = v.x;
    v.py = v.y;
    v.pz = v.z;
    const dx = v.x - here.x, dz = v.z - here.z, d = Math.hypot(dx, dz), level = Math.abs(v.y - here.y) < 1.2;
    if (!sight.holy && v.y < 0.1) {
      const danger = (onFoot && menacing && level && d < cfg.wary) || vehicles.some((c) => c.speed > 2 && Math.hypot(c.current.position.x - v.x, c.current.position.z - v.z) < cfg.dodge + c.speed * 0.35);
      if (danger && this.join(v)) return false;
    }
    if (v.doing === 'walk' || v.doing === 'run') {
      const next = v.path[0];
      if (next === undefined) this.begin(v, v.then, sight);
      else {
        const tx = footing.x(next) - v.x, tz = footing.z(next) - v.z, away = Math.hypot(tx, tz), go = Math.min(away, (v.doing === 'run' ? cfg.run : cfg.walk) * dt);
        if (away < 0.15) v.path.shift();
        else {
          v.x += (tx / away) * go;
          v.z += (tz / away) * go;
          v.stride += go;
          this.turn(v, Math.atan2(tx, tz), dt);
        }
      }
    } else {
      if (v.faces !== null) this.turn(v, v.faces, dt);
      if ((v.left -= dt) < 0) this.stroll(place, v, rain);
    }
    // Makes room for her.
    if (onFoot && level && d < cfg.room) {
      if (v.doing === 'sit' || v.doing === 'pray') this.begin(v, 'stand', sight);
      const k = (cfg.room - d) * 4 * dt, x = v.x + ((dx + dz * 0.5) / (d || 1)) * k, z = v.z + ((dz - dx * 0.5) / (d || 1)) * k;
      if (footing.cellAt(x, z) !== null) {
        v.x = x;
        v.z = z;
      }
    }
    const cell = footing.cellAt(v.x, v.z);
    if (cell !== null) {
      v.y += clamp((footing.floor[cell] as number) - v.y, -3 * dt, 3 * dt);
      v.indoors = footing.roofed[cell] === 1;
    }
    return true;
  }

  private turn(v: Visitor, to: number, dt: number): void {
    const off = Math.atan2(Math.sin(to - v.heading), Math.cos(to - v.heading));
    v.heading += clamp(off, -7 * dt, 7 * dt);
  }
}
