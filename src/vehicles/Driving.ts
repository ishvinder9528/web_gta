import type { PlayerController } from '../characters/PlayerController';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { rotate, type Vehicle } from './Vehicle';

const REACH = 1.5;
const EXIT_SPEED = 5;

/** Getting in and out of vehicles. */
export class Driving {
  vehicle: Vehicle | null = null;

  /** Set while the vehicle is on fire, when you may jump out at any speed. */
  urgent = false;

  /** Set while someone has hold of her, when she cannot climb in anywhere. */
  held = false;

  constructor(private readonly physics: PhysicsWorld, private readonly player: PlayerController, private readonly events: EventBus) {}

  /** The nearest vehicle the player could get into, or null. */
  candidate(vehicles: readonly Vehicle[]): Vehicle | null {
    if (this.vehicle || this.held || !['ground', 'swim'].includes(this.player.state)) return null;
    let best: Vehicle | null = null, least = REACH;
    for (const v of vehicles) {
      const d = this.gap(v);
      if (d < least && v.speed < 3 && !v.wrecked && !v.locked && (v.spec.wheels === null || this.player.state === 'ground')) {
        least = d;
        best = v;
      }
    }
    return best;
  }

  enter(vehicle: Vehicle): void {
    this.vehicle = vehicle;
    this.player.setActive(false);
    this.events.emit('vehicle:entered', { id: vehicle.id, name: vehicle.spec.name });
  }

  canLeave(): boolean {
    return this.vehicle !== null && (this.urgent || this.vehicle.speed < EXIT_SPEED) && this.exitSpot(this.vehicle) !== null;
  }

  leave(): boolean {
    const vehicle = this.vehicle;
    if (!vehicle || !this.canLeave()) return false;
    this.stepOut(vehicle, this.exitSpot(vehicle) as Vec3);
    return true;
  }

  /** Out at once, whatever is around. */
  eject(): void {
    const vehicle = this.vehicle, p = vehicle?.current.position;
    if (vehicle && p) this.stepOut(vehicle, this.exitSpot(vehicle) ?? { x: p.x, y: p.y + vehicle.spec.size.height + 0.1, z: p.z });
  }

  private stepOut(vehicle: Vehicle, spot: Vec3): void {
    this.vehicle = null;
    this.urgent = false;
    this.player.setActive(true);
    this.player.teleport(spot);
    this.player.heading = vehicle.heading;
    this.events.emit('vehicle:left', { id: vehicle.id, name: vehicle.spec.name });
  }

  /** Driver's side first, then the other door, the back and the front. From a boat, dry land before water. */
  private exitSpot(v: Vehicle): Vec3 | null {
    const { width, length } = v.spec.size, side = width / 2 + 0.5, end = length / 2 + 0.6;
    const boat = v.spec.wheels === null, places: [number, number][] = [[-side, 0], [side, 0], [-side, -1.2], [side, -1.2], [0, -end], [0, end]];
    if (boat) for (const far of [0.7, 1.4]) places.push([-side - far, 0], [side + far, 0], [-side - far, -1.5], [side + far, -1.5], [-side - far, 1.5], [side + far, 1.5]);
    let swim: Vec3 | null = null;
    for (const [x, z] of places) {
      const o = rotate(v.current.rotation, { x, y: 0, z }), p = v.current.position;
      const top = { x: p.x + o.x, y: p.y + (boat ? 2.4 : 1.6), z: p.z + o.z };
      const floor = this.physics.ray(top, { x: 0, y: -1, z: 0 }, 5);
      if (!floor || floor.distance === 0) continue;
      const spot = { x: top.x, y: floor.point.y + 0.03, z: top.z };
      if (boat && spot.y < p.y) {
        // Over water. Remember the first such place, afloat rather than on the bottom.
        swim ??= { ...spot, y: Math.max(spot.y, p.y - 0.62) };
        continue;
      }
      if (!this.physics.capsuleBlocked({ ...spot, y: spot.y + 0.05 }, 0.3, 1.7, this.player.collider)) return spot;
    }
    return swim;
  }

  /** Distance from the player to the side of the vehicle. */
  gap(v: Vehicle): number {
    const p = this.player.position, c = v.current.position, q = v.current.rotation;
    if (Math.abs(p.y - c.y) > (v.spec.wheels ? 1.2 : 1.7)) return Infinity;
    const local = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z });
    const { width, length } = v.spec.size;
    return Math.hypot(Math.max(0, Math.abs(local.x) - width / 2), Math.max(0, Math.abs(local.z) - length / 2));
  }
}
