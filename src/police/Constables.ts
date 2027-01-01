import RAPIER from '@dimforge/rapier3d-compat';
import type { PavementGraph, Stop } from '../ai/PavementGraph';
import type { Pedestrians, Person, PlayerSight } from '../ai/Pedestrians';
import type { Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import data from '../data/police.json';
import { findCover, shielded, type Cover } from './Cover';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

const O = data.officer;
const FIXED = RAPIER.QueryFilterFlags.ONLY_FIXED;
/** Walls and vehicles, but not Zoya. */
const SOLID = RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;
/** Turns to try when something solid is in the way. */
const TURNS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3];
/** Low walls and railings count as solid, so jumping one gains ground. */
const SHIN = 0.45;

/** What the officers are told each step. */
export interface Orders {
  tier: number;
  /** She is in a holy place, where they do not go. */
  haven: boolean;
  /** The police know where she is right now. */
  spotted: boolean;
  /** Last known place, once lost. */
  known: { x: number; z: number } | null;
  /** Seconds since then. Searches spread out with time. */
  since: number;
  /** Middle of her vehicle and half its width, while she is in one. */
  vehicle: { x: number; z: number; half: number; speed: number } | null;
  /** She has a gun out, so armed officers look for something to stand behind. */
  gun: boolean;
}

interface Notes {
  path: Stop[];
  routeIn: number;
  goal: { x: number; z: number } | null;
  goalIn: number;
  running: number;
  resting: number;
  aimed: number;
  shotIn: number;
  bias: number;
  direct: boolean;
  cover: Cover | null;
  /** Seconds until looking for cover again, or checking that this one still works. */
  coverIn: number;
  /** Up and shooting, or down behind it, and for how much longer. */
  up: boolean;
  phaseIn: number;
}

/** Officers on foot: chasing, searching, arresting, and shooting when they are allowed to. */
export class Constables {
  orders: Orders = { tier: 0, haven: false, spotted: false, known: null, since: 0, vehicle: null, gun: false };
  /** Officers with a hand on her at the moment. */
  holding = 0;
  private readonly notes = new Map<Person, Notes>();

  constructor(
    private readonly people: Pedestrians, private readonly graph: PavementGraph, private readonly physics: PhysicsWorld, private readonly rng: Rng,
    private readonly canSee: (p: Person) => boolean, private readonly shoot: (from: Vec3) => void,
    private readonly holy: (x: number, z: number) => boolean = () => false,
  ) {}

  /** On duty only while there is someone to look for. */
  report(on: boolean): void {
    this.people.duty = on ? (p, player, dt) => this.work(p, player, dt) : null;
    this.people.callOut(on);
    if (!on) this.notes.clear();
  }

  private noteOf(p: Person): Notes {
    let n = this.notes.get(p);
    if (!n) this.notes.set(p, (n = { path: [], routeIn: 0, goal: null, goalIn: 0, running: 0, resting: 0, aimed: 0, shotIn: this.rng.range(0.3, 1), bias: 0, direct: false, cover: null, coverIn: 0, up: false, phaseIn: 0 }));
    return n;
  }

  /** Forgets an officer who has gone. */
  forget(p: Person): void {
    this.notes.delete(p);
  }

  private work(p: Person, player: PlayerSight, dt: number): [number, number] {
    const n = this.noteOf(p), { orders } = this;
    p.arms = 'down';
    // One who was knocked in there walks straight out again.
    if (this.holy(p.x, p.z)) return this.leave(p);
    const [x, z] = orders.spotted && !orders.haven ? this.chase(p, n, player, dt) : orders.spotted ? this.wait(p, n, player, dt) : this.search(p, n, dt);
    return this.holy(p.x + x * 0.25, p.z + z * 0.25) ? [0, 0] : [x, z];
  }

  /** Stands on the pavement outside and watches her. */
  private wait(p: Person, n: Notes, player: PlayerSight, dt: number): [number, number] {
    n.aimed = 0;
    n.cover = null;
    if (!n.goal || n.goalIn <= 0) {
      const a = this.rng.range(0, Math.PI * 2), spot = this.graph.nearest(player.x + Math.cos(a) * 24, player.z + Math.sin(a) * 24);
      n.goal = spot ? { x: spot.x, z: spot.z } : { x: p.x, z: p.z };
      n.goalIn = 12;
    }
    n.goalIn -= dt;
    if (Math.hypot(n.goal.x - p.x, n.goal.z - p.z) > 1.5) return this.towards(p, n, n.goal, 2.4, dt);
    this.people.turn(p, Math.atan2(player.x - p.x, player.z - p.z));
    return [0, 0];
  }

  private leave(p: Person): [number, number] {
    const out = this.graph.nearest(p.x, p.z), x = (out?.x ?? p.x) - p.x, z = (out?.z ?? p.z) - p.z, d = Math.hypot(x, z) || 1;
    return [(x / d) * 2.4, (z / d) * 2.4];
  }

  private chase(p: Person, n: Notes, player: PlayerSight, dt: number): [number, number] {
    const { vehicle, tier } = this.orders, dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz) || 1;
    n.goal = null;
    const gap = vehicle ? d - vehicle.half : d, level = Math.abs(player.y - p.y) < 1.3;
    if (gap < O.reach && level && (vehicle ? vehicle.speed < 1.5 : player.onFoot)) {
      p.arms = 'grab';
      this.people.turn(p, Math.atan2(dx, dz));
      this.holding++;
      // Stays at arm's length, so she can still be seen.
      return gap > 1 ? [(dx / d) * 2, (dz / d) * 2] : [0, 0];
    }
    if (p.armed && tier >= O.armedFrom && this.orders.gun && !vehicle) {
      const move = this.fromCover(p, n, player, dx / d, dz / d, dt);
      if (move) return move;
    } else n.cover = null;
    if (p.armed && tier >= O.armedFrom && d < O.shootRange && this.canSee(p)) {
      this.people.turn(p, Math.atan2(dx, dz));
      if (d < O.shootRange - 3 || n.aimed > 0) {
        p.arms = 'aim';
        n.aimed += dt;
        n.shotIn -= dt;
        // The pistol comes up first, which is the moment to roll or get behind something.
        if (n.aimed > O.aimSeconds && n.shotIn <= 0) {
          n.shotIn = this.rng.range(O.shotEvery[0] as number, O.shotEvery[1] as number);
          this.shoot({ x: p.x + (dx / d) * 0.6, y: p.y + 1.2, z: p.z + (dz / d) * 0.6 });
        }
        // Walks in slowly while firing, which ends in an arrest if she stays put. Keeps clear of a moving vehicle.
        return d > O.closeTo || !vehicle || vehicle.speed < 1.5 ? this.towards(p, n, player, 1.3, dt) : [0, 0];
      }
    }
    n.aimed = Math.max(0, n.aimed - dt * 2);
    return this.towards(p, n, player, this.pace(n, dt), dt);
  }

  /** Keeps something solid in between, and leans out to shoot. Null when there is nowhere to do that. */
  private fromCover(p: Person, n: Notes, player: PlayerSight, dx: number, dz: number, dt: number): [number, number] | null {
    n.coverIn -= dt;
    if (n.coverIn <= 0) {
      n.coverIn = 1;
      // She moves about, so what was cover a moment ago may be none now.
      if (n.cover && (Math.hypot(player.x - n.cover.x, player.z - n.cover.z) < 5 || !shielded(this.physics, p.y, n.cover, player))) n.cover = null;
      if (!n.cover) {
        const taken = [...this.notes].flatMap(([q, m]) => (q !== p && m.cover ? [m.cover] : []));
        n.cover = findCover(this.physics, this.graph, p, player, taken);
        n.up = false;
        n.phaseIn = 0.5;
      }
    }
    if (!n.cover) return null;
    const to = n.up ? n.cover.peek : n.cover, ox = to.x - p.x, oz = to.z - p.z, off = Math.hypot(ox, oz);
    if (off > 0.35) {
      n.aimed = 0;
      return off > 3 ? this.towards(p, n, to, O.run, dt) : [(ox / off) * O.toCover, (oz / off) * O.toCover];
    }
    this.people.turn(p, Math.atan2(dx, dz));
    n.phaseIn -= dt;
    if (n.phaseIn <= 0) {
      n.up = !n.up;
      n.phaseIn = this.rng.range(...((n.up ? O.upSeconds : O.downSeconds) as [number, number]));
      n.shotIn = 0;
      return [0, 0];
    }
    p.arms = n.up ? 'aim' : 'crouch';
    if (!n.up) return [0, 0];
    n.aimed += dt;
    n.shotIn -= dt;
    if (n.aimed > O.aimSeconds * 0.7 && n.shotIn <= 0 && this.canSee(p)) {
      n.shotIn = this.rng.range(O.shotEvery[0] as number, O.shotEvery[1] as number) * 0.6;
      this.shoot({ x: p.x + dx * 0.6, y: p.y + 1.2, z: p.z + dz * 0.6 });
    }
    return [0, 0];
  }

  /** Bursts of speed with a breather between them. Zoya is faster, but tires too. */
  private pace(n: Notes, dt: number): number {
    if (n.resting > 0) {
      n.resting -= dt;
      return O.tired;
    }
    n.running += dt;
    if (n.running > O.breath) {
      n.running = 0;
      n.resting = O.rest;
    }
    return O.run;
  }

  /** Goes to where she was last, then looks around further and further out. */
  private search(p: Person, n: Notes, dt: number): [number, number] {
    n.aimed = 0;
    const { known, since } = this.orders;
    if (!known) return [0, 0];
    n.goalIn -= dt;
    if (!n.goal || n.goalIn <= 0 || Math.hypot(n.goal.x - p.x, n.goal.z - p.z) < 1.4) {
      const first = !n.goal, reach = first ? 3 : Math.min(38, 8 + since * 1.4), a = this.rng.range(0, Math.PI * 2);
      const spot = this.graph.nearest(known.x + Math.cos(a) * reach, known.z + Math.sin(a) * reach);
      n.goal = spot ? { x: spot.x, z: spot.z } : { ...known };
      n.goalIn = 9;
      n.routeIn = 0;
    }
    return this.towards(p, n, n.goal, since < 6 ? this.pace(n, dt) : 2.4, dt);
  }

  // Getting there

  private towards(p: Person, n: Notes, goal: { x: number; z: number }, speed: number, dt: number): [number, number] {
    n.routeIn -= dt;
    if (n.routeIn <= 0) {
      n.routeIn = 0.6 + this.rng.next() * 0.3;
      n.direct = this.clear(p, goal);
      n.path = n.direct ? [] : this.wayTo(p, goal);
      const near = this.graph.nearest(p.x, p.z);
      p.deck = near ? Math.max(0, near.y - 0.16) : 0;
    }
    let next = n.path[0];
    if (next && Math.hypot(next.x - p.x, next.z - p.z) < 0.9) {
      n.path.shift();
      p.deck = Math.max(0, next.y - 0.16);
      next = n.path[0];
    }
    const x = (next ?? goal).x - p.x, z = (next ?? goal).z - p.z, d = Math.hypot(x, z);
    if (d < 0.3) return [0, 0];
    return this.round(p, n, x / d, z / d, Math.min(speed, d * 4), dt);
  }

  private wayTo(p: Person, goal: { x: number; z: number }): Stop[] {
    const from = this.graph.nearest(p.x, p.z), to = this.graph.nearest(goal.x, goal.z);
    const way = from && to ? (this.graph.route(from, to, 500) ?? []).map((s) => s.stop) : [];
    // Skips the first stop when it lies behind.
    const [a, b] = way;
    if (a && b && Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(b.x - a.x, b.z - a.z)) way.shift();
    return way;
  }

  private open(x: number, z: number): boolean {
    return this.graph.open(x, z) && !this.holy(x, z);
  }

  private clear(p: Person, goal: { x: number; z: number }): boolean {
    const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz);
    if (d > 40) return false;
    for (let s = 1; s < d; s += 1) if (!this.open(p.x + (dx / d) * s, p.z + (dz / d) * s)) return false;
    return d < 1 || this.physics.ray({ x: p.x, y: p.y + SHIN, z: p.z }, { x: dx / d, y: 0, z: dz / d }, d - 0.4, undefined, FIXED) === null;
  }

  /** Turns aside from anything solid just ahead, and keeps to the same side until past it. */
  private round(p: Person, n: Notes, dx: number, dz: number, speed: number, dt: number): [number, number] {
    n.bias = Math.abs(n.bias) < dt ? 0 : n.bias - Math.sign(n.bias) * dt;
    for (const turn of TURNS) {
      const a = n.bias < 0 ? -turn : turn, c = Math.cos(a), s = Math.sin(a), x = dx * c + dz * s, z = dz * c - dx * s;
      if (!this.open(p.x + x * 0.8, p.z + z * 0.8)) continue;
      if (this.physics.ray({ x: p.x, y: p.y + SHIN, z: p.z }, { x, y: 0, z }, 1.1, undefined, SOLID)) continue;
      if (turn !== 0) n.bias = Math.sign(a) * 0.8;
      return [x * speed, z * speed];
    }
    return [dx * speed * 0.5, dz * speed * 0.5];
  }
}
