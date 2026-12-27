import RAPIER from '@dimforge/rapier3d-compat';
import { clamp, wrapAngle } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { NO_CONTROLS, type Vehicle, type VehicleControls } from '../vehicles/Vehicle';

const FIXED = RAPIER.QueryFilterFlags.ONLY_FIXED;
const TURNS = [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2.2, -2.2, 3];
const LOOK = 24;

/** Steers a police boat towards a place, round banks, jetties and bridge piers. */
export class PatrolBoat {
  controls: VehicleControls = NO_CONTROLS;
  /** Highest speed. */
  top = Infinity;
  private thinkIn = 0;
  private course = 0;
  private stuck = 0;
  private reversing = 0;

  constructor(readonly vehicle: Vehicle, private readonly waterAt: (x: number, z: number) => number | null, private readonly physics: PhysicsWorld) {}

  reset(): void {
    this.controls = NO_CONTROLS;
    this.thinkIn = this.stuck = this.reversing = 0;
  }

  /** `hold` is how close to come; `pace` the speed of whoever it is after. */
  drive(x: number, z: number, hold: number, pace: number, dt: number): void {
    const v = this.vehicle, p = v.current.position, away = Math.hypot(x - p.x, z - p.z), wanted = Math.atan2(x - p.x, z - p.z);
    this.thinkIn -= dt;
    if (this.thinkIn <= 0) {
      this.thinkIn = 0.25;
      let furthest = -1;
      for (const turn of TURNS) {
        const room = this.room(wanted + turn, Math.min(LOOK, Math.max(8, away)));
        if (room <= furthest + 0.5) continue;
        [this.course, furthest] = [wanted + turn, room];
        if (room >= Math.min(LOOK, Math.max(8, away)) - 0.5) break;
      }
    }
    if (this.reversing > 0) {
      this.reversing -= dt;
      this.controls = { throttle: 0, brake: 1, steer: 0.6, handbrake: false };
      return;
    }
    const turn = wrapAngle(this.course - v.heading), near = away - hold, target = near < 0 && pace < 3 ? 0 : Math.min(this.top, Math.max(pace + near * 0.6, 3));
    const push = v.speed < target ? clamp((target - v.speed) / 3, 0.25, 1) * (Math.abs(turn) > 1.2 ? 0.5 : 1) : 0;
    this.controls = { throttle: push, brake: v.speed > target + 3 ? 0.6 : 0, steer: clamp(turn * 2, -1, 1), handbrake: target === 0 };
    this.stuck = push > 0 && v.speed < 0.6 ? this.stuck + dt : 0;
    if (this.stuck < 2) return;
    this.stuck = 0;
    this.reversing = 1.6;
  }

  /** Open water ahead on a heading. */
  private room(heading: number, most: number): number {
    const p = this.vehicle.current.position, dx = Math.sin(heading), dz = Math.cos(heading), hit = this.physics.ray({ x: p.x, y: -0.5, z: p.z }, { x: dx, y: 0, z: dz }, most, undefined, FIXED);
    const end = hit ? Math.max(0, hit.distance - 2.5) : most;
    for (let s = 3; s < end; s += 2) if (this.waterAt(p.x + dx * s, p.z + dz * s) === null) return s - 2;
    return end;
  }
}
