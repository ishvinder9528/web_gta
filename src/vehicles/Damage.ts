import type { DamageStage, EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import RAPIER from '@dimforge/rapier3d-compat';
import { DAMAGE } from './VehicleData';
import type { Vehicle } from './Vehicle';

export interface Condition {
  /** 100 new, 0 finished. */
  health: number;
  stage: DamageStage;
  /** Seconds until it blows up, once burning. */
  fuse: number;
  /** Seconds since it became a wreck. */
  age: number;
}

/**
 * Turns crashes into damage: dents, then loose parts, smoke and lost power, fire, and an explosion that
 * can set off its neighbours. Knows nothing about drawing; the views listen to the events.
 */
export class Damage {
  /** A vehicle whose driver is ready for the knock, and so gets off lightly. */
  braced: Vehicle | null = null;
  private readonly conditions = new Map<Vehicle, Condition>();

  constructor(private readonly physics: PhysicsWorld, private readonly events: EventBus, private readonly vehicles: readonly Vehicle[]) {
    events.on('vehicle:impact', ({ id, force }) => {
      const vehicle = vehicles.find((v) => v.id === id);
      if (vehicle) this.hurt(vehicle, (Math.max(0, force - DAMAGE.threshold) / vehicle.spec.strength) * 100 * (vehicle === this.braced ? DAMAGE.braced : 1));
    });
  }

  of(vehicle: Vehicle): Condition {
    let c = this.conditions.get(vehicle);
    if (!c) this.conditions.set(vehicle, (c = { health: 100, stage: 'sound', fuse: DAMAGE.fuseSeconds, age: 0 }));
    return c;
  }

  /** Good as new, wherever it is. */
  mend(vehicle: Vehicle): void {
    const c = this.conditions.get(vehicle);
    if (!c || c.health === 100) return;
    this.conditions.delete(vehicle);
    vehicle.setWrecked(false);
    vehicle.power = 1;
    this.events.emit('vehicle:renewed', { id: vehicle.id });
  }

  hurt(vehicle: Vehicle, points: number): void {
    const c = this.of(vehicle);
    if (c.stage === 'wreck' || points <= 0) return;
    c.health = Math.max(0, c.health - points * (1 - vehicle.fittings.frame));
    const stage: DamageStage = c.health <= DAMAGE.burning ? 'burning' : c.health <= DAMAGE.smoking ? 'smoking' : c.health <= DAMAGE.loose ? 'loose' : 'sound';
    if (stage === c.stage) return;
    c.stage = stage;
    vehicle.power = stage === 'burning' ? DAMAGE.burningPower : stage === 'smoking' ? DAMAGE.smokingPower : 1;
    this.events.emit('vehicle:stage', { id: vehicle.id, stage });
  }

  /** `isNear` keeps wrecks from being replaced while anyone could be looking. */
  step(dt: number, isNear: (v: Vehicle) => boolean): void {
    for (const [vehicle, c] of this.conditions) {
      if (c.stage === 'burning') {
        c.fuse -= dt;
        if (c.fuse <= 0) this.explode(vehicle);
      } else if (c.stage === 'wreck') {
        c.age += dt;
        if (c.age > DAMAGE.replaceSeconds && !isNear(vehicle)) {
          vehicle.renew();
          this.conditions.delete(vehicle);
          this.events.emit('vehicle:renewed', { id: vehicle.id });
        }
      }
    }
  }

  explode(vehicle: Vehicle): void {
    const c = this.of(vehicle);
    if (c.stage === 'wreck') return;
    c.stage = 'wreck';
    c.health = 0;
    c.age = 0;
    vehicle.power = 0;
    vehicle.setWrecked(true);
    const at = centre(vehicle);
    // Tossed by its own blast, heavier vehicles less.
    const lift = 5.5 * Math.min(1.3, Math.sqrt(1000 / vehicle.tuning.mass));
    const turn = vehicle.id % 2 ? 1 : -1;
    vehicle.shove({ x: 0, y: lift, z: 0 }, { x: 0.7 * turn, y: 0.9 * turn, z: 1.1 });
    this.events.emit('vehicle:exploded', { id: vehicle.id, ...at });
    for (const other of this.vehicles) {
      if (other === vehicle) continue;
      const to = centre(other), share = this.blastShare(at, to, 1.5);
      if (share <= 0) continue;
      const push = DAMAGE.blastSpeed * share * Math.min(1.2, Math.sqrt(1000 / other.tuning.mass)), d = Math.hypot(to.x - at.x, to.z - at.z) || 1;
      other.shove({ x: ((to.x - at.x) / d) * push * 0.6, y: push * 0.45, z: ((to.z - at.z) / d) * push * 0.6 }, { x: 0, y: share * turn, z: 0 });
      this.hurt(other, DAMAGE.blastDamage * share * share * (48 / other.spec.strength));
    }
  }

  /** 1 at the blast to 0 at its edge. Walls take most of it. `size` is how far the target reaches towards it. */
  blastShare(from: Vec3, to: Vec3, size = 0): number {
    const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    const share = Math.min(1, 1 - Math.max(0, d - size) / DAMAGE.blastRadius);
    if (share <= 0 || d < 0.1) return Math.max(0, share);
    const wall = this.physics.ray(from, { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d }, d, undefined, RAPIER.QueryFilterFlags.ONLY_FIXED);
    return wall ? share * 0.25 : share;
  }
}

const centre = (v: Vehicle): Vec3 => {
  const p = v.current.position;
  return { x: p.x, y: p.y + 0.7, z: p.z };
};
