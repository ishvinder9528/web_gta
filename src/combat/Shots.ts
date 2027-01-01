import type { Pedestrians, Person } from '../ai/Pedestrians';
import type { PlayerController } from '../characters/PlayerController';
import type { Health } from '../characters/Health';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import data from '../data/police.json';
import weapons from '../data/weapons.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Damage } from '../vehicles/Damage';
import type { Vehicle } from '../vehicles/Vehicle';
import { holyAt, type Holy } from '../world/town/Holy';
import type { Gun } from './Arsenal';

const S = data.shot, E = weapons.ember;
/** Half the width of a person, a little generous so that near misses feel fair. */
const BODY = 0.42, TALL = 1.75;

export type Side = 'zoya' | 'police';

export interface Shot {
  p: Vec3;
  v: Vec3;
  /** Metres it can still travel. */
  left: number;
  by: Side;
  kind: Gun['kind'];
  gravity: number;
  damage: number;
  vehicle: number;
  push: number;
}

/** A flare still burning where it fell. */
export interface Ember extends Vec3 {
  left: number;
  biteIn: number;
}

const POLICE: Pick<Shot, 'by' | 'kind' | 'gravity' | 'damage' | 'vehicle' | 'push'> = { by: 'police', kind: 'bullet', gravity: 0, damage: S.player, vehicle: S.vehicle, push: 0 };

/** Bullets and flares that take time to arrive, so they can be seen, outrun and rolled under. */
export class Shots {
  readonly flying: Shot[] = [];
  readonly embers: Ember[] = [];
  /** Who last put a hole in each vehicle, by id. What the police shoot to pieces is not Zoya's doing. */
  readonly holed = new Map<number, Side>();

  constructor(
    private readonly physics: PhysicsWorld, private readonly events: EventBus, private readonly rng: Rng,
    private readonly player: PlayerController, private readonly health: Health, private readonly damage: Damage, private readonly people: Pedestrians, private readonly holy: readonly Holy[] = [],
  ) {
    events.on('vehicle:renewed', ({ id }) => this.holed.delete(id));
  }

  /** From an officer. `ignore` is how far from the muzzle the shooter's own vehicle reaches, `pace` how fast the target moves, which spoils the aim. */
  fire(from: Vec3, at: Vec3, ignore = 0, pace = 0): void {
    const dx = at.x - from.x, dy = at.y - from.y, dz = at.z - from.z;
    this.launch(from, { x: dx, y: dy, z: dz }, S.speed, S.range, S.spread * (1 + pace * S.spreadPerSpeed), POLICE, ignore);
    this.events.emit('shot:fired', { ...from, by: 'police', kind: 'bullet' });
  }

  /** From Zoya: one pull of the trigger, however many pellets that is. */
  shoot(from: Vec3, way: Vec3, gun: Gun): void {
    const { kind, gravity, damage, vehicle, push } = gun;
    for (let i = 0; i < gun.pellets; i++) this.launch(from, way, gun.speed * (gun.pellets > 1 ? this.rng.range(0.88, 1) : 1), gun.range, gun.spread, { by: 'zoya', kind, gravity, damage, vehicle, push });
    this.events.emit('shot:fired', { ...from, by: 'zoya', kind });
  }

  private launch(from: Vec3, way: Vec3, speed: number, range: number, spread: number, what: typeof POLICE, ignore = 0): void {
    const d = Math.hypot(way.x, way.y, way.z) || 1, turn = this.rng.range(-1, 1) * spread, c = Math.cos(turn), s = Math.sin(turn);
    const x = (way.x * c + way.z * s) / d, y = way.y / d, z = (way.z * c - way.x * s) / d;
    this.flying.push({ ...what, p: { x: from.x + x * ignore, y: from.y + y * ignore, z: from.z + z * ignore }, v: { x: x * speed, y: y * speed, z: z * speed }, left: range });
  }

  clear(): void {
    this.flying.length = this.embers.length = 0;
  }

  /** `driven` is the vehicle Zoya is in, `vehicles` everything a bullet could hit. */
  step(dt: number, driven: Vehicle | null, vehicles: readonly Vehicle[]): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const shot = this.flying[i] as Shot;
      if (this.advance(shot, dt, driven, vehicles)) continue;
      // A bullet that knocks her out ends the fight, and takes the rest of them with it.
      if (this.flying.length === 0) return;
      this.flying[i] = this.flying[this.flying.length - 1] as Shot;
      this.flying.pop();
    }
    this.burn(dt);
  }

  private advance(shot: Shot, dt: number, driven: Vehicle | null, vehicles: readonly Vehicle[]): boolean {
    // Nothing that is fired gets into a holy place.
    if (holyAt(this.holy, shot.p.x + shot.v.x * dt, shot.p.z + shot.v.z * dt)) return false;
    const { p, v } = shot, hers = shot.by === 'zoya', { player } = this;
    v.y -= shot.gravity * dt;
    const speed = Math.hypot(v.x, v.y, v.z) || 1, reach = speed * dt, dir = { x: v.x / speed, y: v.y / speed, z: v.z / speed };
    const hit = this.physics.ray(p, dir, reach, hers || player.invulnerable ? player.collider : undefined);
    const body = hers ? this.inTheWay(p, dir, hit?.distance ?? reach) : null;
    if (body) {
      const at = { x: p.x + dir.x * body.d, y: p.y + dir.y * body.d, z: p.z + dir.z * body.d }, flat = Math.hypot(dir.x, dir.z) || 1;
      this.people.strike(body.person, { x: (dir.x / flat) * shot.push, z: (dir.z / flat) * shot.push }, shot.damage);
      this.land(shot, at, 'person');
      return false;
    }
    if (!hit) {
      p.x += v.x * dt;
      p.y += v.y * dt;
      p.z += v.z * dt;
      shot.left -= reach;
      // A flare drops where it runs out. A bullet is simply gone.
      return shot.left > 0 || (shot.kind === 'flare' && p.y > -20);
    }
    let on: 'wall' | 'vehicle' | 'player' = 'wall';
    const other = hit.collider.parent();
    if (hit.collider.handle === player.collider.handle) {
      on = 'player';
      this.health.hurt(shot.damage, player.position);
    } else if (other && !other.isFixed()) {
      const vehicle = vehicles.find((o) => o.body.handle === other.handle);
      if (vehicle) {
        on = 'vehicle';
        this.holed.set(vehicle.id, shot.by);
        this.damage.hurt(vehicle, shot.vehicle);
        if (vehicle === driven) this.health.hurt(shot.damage * S.throughBodywork, vehicle.current.position);
      }
    }
    this.land(shot, hit.point, on);
    return false;
  }

  private land(shot: Shot, at: Vec3, on: 'wall' | 'vehicle' | 'player' | 'person'): void {
    if (shot.kind === 'flare') this.embers.push({ ...at, left: E.seconds, biteIn: 0 });
    this.events.emit('shot:landed', { ...at, on, by: shot.by });
  }

  /** The first person along a stretch of flight. */
  private inTheWay(p: Vec3, dir: Vec3, reach: number): { person: Person; d: number } | null {
    let best: { person: Person; d: number } | null = null;
    const flat = dir.x * dir.x + dir.z * dir.z;
    for (const person of this.people.people) {
      if (!person.active || person.mood === 'tumble' || person.mood === 'down') continue;
      const dx = person.x - p.x, dz = person.z - p.z;
      if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue;
      const d = Math.max(0, Math.min(reach, flat > 0 ? (dx * dir.x + dz * dir.z) / flat : 0)), y = p.y + dir.y * d - person.y;
      if (y < 0 || y > (person.arms === 'crouch' ? 1.05 : TALL) || Math.hypot(dx - dir.x * d, dz - dir.z * d) > BODY) continue;
      if (!best || d < best.d) best = { person, d };
    }
    return best;
  }

  /** Nobody stands on a burning flare for long. */
  private burn(dt: number): void {
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i] as Ember;
      e.left -= dt;
      e.biteIn -= dt;
      if (e.left <= 0) {
        this.embers.splice(i, 1);
        continue;
      }
      if (e.biteIn > 0) continue;
      e.biteIn = E.every;
      for (const q of this.people.people) {
        const dx = q.x - e.x, dz = q.z - e.z, d = Math.hypot(dx, dz);
        if (q.active && d < E.reach && Math.abs(q.y - e.y) < 1.8) this.people.strike(q, { x: (dx / (d || 1)) * 2, z: (dz / (d || 1)) * 2 }, E.damage);
      }
    }
  }
}
