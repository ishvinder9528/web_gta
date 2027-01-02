import RAPIER from '@dimforge/rapier3d-compat';
import type { EventBus } from '../core/EventBus';
import { clamp, wrapAngle, type Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import cfg from '../data/delhi/bustle.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Disc } from './Obstacles';
import type { PavementGraph, Stop } from './PavementGraph';

export type Beast = keyof typeof cfg.animals;
const KINDS = Object.keys(cfg.animals) as Beast[];

export interface Animal {
  kind: Beast;
  coat: number;
  x: number;
  y: number;
  z: number;
  px: number;
  pz: number;
  heading: number;
  stride: number;
  /** Seconds left of lying about, or 0 while on the way to somewhere. */
  rest: number;
  lying: boolean;
  /** Seconds left of getting out of the way. */
  hurry: number;
  to: Stop;
  from: Stop;
  /** A cow stands this far out into the road. Everybody else can wait. */
  out: number;
  /** Seconds somebody on foot has been up against it. */
  leant: number;
  body: RAPIER.RigidBody | null;
}

const COW = { radius: 0.45, half: 0.5 };
/** A horn this close is worth listening to. */
const EARSHOT = 15;
/** A cow lets somebody lean on it this long before it shifts, and two cows never rest closer than this. */
const LEAN = 0.6, ELBOW_ROOM = 6;

/** Cows, dogs and monkeys. They wander along the pavements. Nothing ever hurts them. */
export class Animals {
  readonly all: Animal[] = [];
  private lookIn = 0;

  constructor(private readonly pavements: PavementGraph, private readonly physics: PhysicsWorld, private readonly events: EventBus, private readonly rng: Rng, private readonly styleAt: (x: number, z: number) => string) {
    events.on('vehicle:horn', ({ x, z }) => this.startle(x, z, EARSHOT));
    for (const bad of ['shot:fired', 'vehicle:exploded'] as const) events.on(bad, ({ x, z }) => this.startle(x, z, 40));
    events.on('vehicle:impact', ({ x, z }) => {
      const cow = this.all.find((a) => a.kind === 'cow' && Math.hypot(a.x - x, a.z - z) < 2.4);
      if (!cow) return;
      cow.hurry = 4;
      events.emit('place:noise', { name: 'moo', x: cow.x, z: cow.z });
      if (Math.hypot(this.here.x - x, this.here.z - z) < 4) events.emit('news', { text: 'The cow is fine. The cow is always fine.' });
    });
  }

  private here: Vec3 = { x: 0, y: 0, z: 0 };

  clear(): void {
    for (const a of this.all) this.dismiss(a);
    this.all.length = 0;
  }

  addTo(discs: Disc[]): void {
    for (const a of this.all) {
      const r = cfg.animals[a.kind].size;
      // A cow takes up room like a parked car, so drivers go round it. The rest look after themselves.
      if (a.kind === 'cow') for (const k of [-0.45, 0.45]) discs.push({ x: a.x + Math.sin(a.heading) * k, y: a.y, z: a.z + Math.cos(a.heading) * k, vx: 0, vz: 0, r, owner: a, kind: 'vehicle' });
      else discs.push({ x: a.x, y: a.y, z: a.z, vx: 0, vz: 0, r, owner: a, kind: 'person' });
    }
  }

  step(dt: number, here: Vec3, eye: Vec3, onFoot: boolean, near: readonly Vehicle[]): void {
    this.here = here;
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = 0.6;
      this.populate(here, eye);
    }
    for (const a of this.all) this.live(a, dt, here, onFoot, near);
  }

  private startle(x: number, z: number, reach: number): void {
    for (const a of this.all) if (Math.hypot(a.x - x, a.z - z) < reach) {
      a.hurry = Math.max(a.hurry, 3.5);
      a.rest = 0;
    }
  }

  private populate(here: Vec3, eye: Vec3): void {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const a = this.all[i] as Animal;
      if (Math.hypot(a.x - here.x, a.z - here.z) < cfg.gone) continue;
      this.dismiss(a);
      this.all.splice(i, 1);
    }
    const kind = this.rng.pick(KINDS);
    if (this.all.filter((a) => a.kind === kind).length >= cfg.animals[kind].most) return;
    const places = this.pavements.near(here.x, here.z, cfg.near).filter((s) => !s.door && s.y < 0.3 && Math.hypot(s.x - eye.x, s.z - eye.z) > cfg.unseen
      && (kind !== 'monkey' || cfg.monkeys.includes(this.styleAt(s.x, s.z))));
    if (places.length === 0) return;
    const from = this.rng.pick(places), link = from.links.find((l) => l.kind === 'walk');
    if (!link || this.all.some((a) => Math.hypot(a.x - from.x, a.z - from.z) < 9)) return;
    const a: Animal = { kind, coat: this.rng.int(0, 2), x: from.x, y: from.y, z: from.z, px: from.x, pz: from.z, heading: this.rng.range(-3, 3), stride: 0, rest: this.rng.range(2, 12), lying: false, hurry: 0, from, to: link.to, out: 0, leant: 0, body: null };
    if (kind === 'cow') {
      a.body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(a.x, a.y + COW.radius + 0.3, a.z));
      this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(COW.half, COW.radius).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }), a.body);
    }
    this.all.push(a);
  }

  private dismiss(a: Animal): void {
    if (a.body) this.physics.world.removeRigidBody(a.body);
    a.body = null;
  }

  private live(a: Animal, dt: number, here: Vec3, onFoot: boolean, near: readonly Vehicle[]): void {
    const c = cfg.animals[a.kind];
    a.px = a.x;
    a.pz = a.z;
    a.hurry = Math.max(0, a.hurry - dt);
    const leaning = a.kind === 'cow' && onFoot && Math.hypot(a.x - here.x, a.z - here.z) < 1.6 && Math.abs(a.y - here.y) < 1.5;
    a.leant = leaning ? a.leant + dt : 0;
    const flee = this.danger(a, here, onFoot, near);
    if (flee) {
      // Straight out of the way, unless there is a wall there.
      a.rest = 0;
      a.hurry = Math.max(a.hurry, 0.8);
      const x = a.x + flee.x * c.hurry * 1.6 * dt, z = a.z + flee.z * c.hurry * 1.6 * dt;
      if (this.pavements.open(x + flee.x * 0.7, z + flee.z * 0.7)) this.go(a, x, z, dt);
    } else if (a.rest > 0 && a.hurry === 0) {
      a.rest -= dt;
      if (a.rest <= 0) this.onward(a);
    } else this.walk(a, dt, a.hurry > 0 ? c.hurry : c.walk);
    a.y += clamp(this.pavements.heightAt(a.x, a.z, 0) - a.y, -2 * dt, 2 * dt);
    if (!a.body) return;
    a.body.setNextKinematicTranslation({ x: a.x, y: a.y + COW.radius + 0.3, z: a.z });
    a.body.setNextKinematicRotation({ x: 0, y: Math.sin(a.heading / 2), z: 0, w: Math.cos(a.heading / 2) });
  }

  private walk(a: Animal, dt: number, pace: number): void {
    const goal = this.goal(a), dx = goal.x - a.x, dz = goal.z - a.z, d = Math.hypot(dx, dz);
    if (d > 0.25) {
      const k = Math.min(d, pace * dt) / d;
      this.go(a, a.x + dx * k, a.z + dz * k, dt);
      return;
    }
    const roll = this.rng.next(), crowded = a.kind === 'cow' && this.all.some((b) => b !== a && b.kind === 'cow' && b.rest > 0 && Math.hypot(a.x - b.x, a.z - b.z) < ELBOW_ROOM);
    if (a.hurry === 0 && !crowded && roll < (a.kind === 'cow' ? 0.5 : 0.3)) {
      const [low, high] = cfg.animals[a.kind].rest as [number, number];
      a.rest = this.rng.range(low, high);
      a.lying = a.kind !== 'monkey' && this.rng.next() < 0.4 && a.out === 0;
      // Dogs bark at nothing. It is always the same nothing.
      if (this.rng.next() < 0.3) this.events.emit('place:noise', { name: a.kind === 'cow' ? 'moo' : a.kind === 'dog' ? 'bark' : 'chatter', x: a.x, z: a.z });
    } else this.onward(a);
  }

  /** The next stretch of pavement, never straight back unless it is a dead end. */
  private onward(a: Animal): void {
    const ways = a.to.links.filter((l) => l.kind === 'walk' && l.to !== a.from && l.to.y < 0.3), link = ways.length > 0 ? this.rng.pick(ways) : a.to.links.find((l) => l.kind === 'walk');
    a.lying = false;
    if (!link) return;
    a.from = a.to;
    a.to = link.to;
    a.out = a.kind === 'cow' && a.hurry === 0 && this.rng.next() < 0.35 ? this.rng.range(1, 2) : 0;
  }

  /** The stop it is walking to, and for a bold cow, a little way out into the road from it. */
  private goal(a: Animal): { x: number; z: number } {
    const { from, to, out } = a;
    if (out === 0 || a.hurry > 0) return to;
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1, side = this.pavements.paved(to.x - (dz / d) * 3, to.z + (dx / d) * 3) || !this.pavements.open(to.x - (dz / d) * 2.2, to.z + (dx / d) * 2.2) ? 1 : -1;
    return { x: to.x + (dz / d) * out * side, z: to.z - (dx / d) * out * side };
  }

  private go(a: Animal, x: number, z: number, dt: number): void {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    a.x = x;
    a.z = z;
    a.stride += d;
    a.heading += clamp(wrapAngle(Math.atan2(dx, dz) - a.heading), -5 * dt, 5 * dt);
  }

  /** Which way to go to get clear of something coming, or null. */
  private danger(a: Animal, here: Vec3, onFoot: boolean, near: readonly Vehicle[]): { x: number; z: number } | null {
    for (const v of near) {
      if (v.speed < 1.5) continue;
      const p = v.current.position, dx = a.x - p.x, dz = a.z - p.z, ux = v.velocity.x / v.speed, uz = v.velocity.z / v.speed;
      const ahead = dx * ux + dz * uz, side = dx * uz - dz * ux, room = v.spec.size.width / 2 + cfg.animals[a.kind].size + 0.5;
      if (ahead < -1 || ahead > 3 + v.speed * 1.1 || Math.abs(side) > room) continue;
      const s = side >= 0 ? 1 : -1;
      return { x: uz * s, z: -ux * s };
    }
    const dx = a.x - here.x, dz = a.z - here.z, d = Math.hypot(dx, dz);
    if (onFoot && a.kind === 'monkey' && d < 3.2 && d > 0.01) return { x: dx / d, z: dz / d };
    if (a.leant > LEAN && d > 0.01) {
      // Mostly sideways, to whichever side has room, so as not to be walked along in front.
      for (const s of [1, -1]) {
        const x = (dx * 0.4 - dz * s) / d, z = (dz * 0.4 + dx * s) / d;
        if (this.pavements.open(a.x + x * 1.6, a.z + z * 1.6)) return { x, z };
      }
      return { x: dx / d, z: dz / d };
    }
    return null;
  }
}
