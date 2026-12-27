import { EventBus } from '../../src/core/EventBus';
import { clamp, wrapAngle } from '../../src/core/math';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { Surface } from '../../src/render/shaders/common';
import { createVehicle } from '../../src/vehicles/Boat';
import { NO_CONTROLS, rotate, type Vehicle, type VehicleControls, type VehicleSurroundings } from '../../src/vehicles/Vehicle';
import { vehicleSpec } from '../../src/vehicles/VehicleData';


export const DT = 1 / 60;
export const KMH = 3.6;

export interface Rig {
  physics: PhysicsWorld;
  car: Vehicle;
  events: EventBus;
  drive(seconds: number, controls: Partial<VehicleControls>, until?: () => boolean): number;
  tilt(): number;
}

export function rigFor(physics: PhysicsWorld, surroundings: VehicleSurroundings, x: number, z: number, heading: number, model = 'saloon'): Rig {
  const events = new EventBus();
  const spec = vehicleSpec(model);
  const car = createVehicle(physics, spec, structuredClone(spec.tuning), surroundings, events, { x, y: 0, z }, heading);
  physics.step();
  return {
    physics, car, events,
    drive(seconds, controls, until) {
      const steps = Math.round(seconds / DT);
      for (let i = 0; i < steps; i++) {
        physics.focus(car.current.position.x, car.current.position.z);
        car.step({ ...NO_CONTROLS, ...controls }, DT);
        physics.step();
        car.afterStep();
        if (until?.()) return (i + 1) * DT;
      }
      return Infinity;
    },
    tilt: () => Math.acos(clamp(rotate(car.current.rotation, { x: 0, y: 1, z: 0 }).y, -1, 1)) * (180 / Math.PI),
  };
}

/** Endless flat ground of one surface. */
export async function flatRig(surface: Surface = 'asphalt', wetness = 0, puddle = false, model = 'saloon'): Promise<Rig> {
  const physics = await PhysicsWorld.create();
  physics.addBox({ x: 0, y: -3, z: 0 }, { x: 2000, y: 3, z: 2000 });
  const rig = rigFor(physics, { surfaceAt: () => surface, isPuddle: () => puddle, waterSurfaceAt: () => null, wetness: () => wetness }, 0, 0, 0, model);
  rig.drive(1, {});
  return rig;
}

/** Endless deep water. */
export async function seaRig(model = 'speedboat'): Promise<Rig> {
  const physics = await PhysicsWorld.create();
  physics.addBox({ x: 0, y: -6.2, z: 0 }, { x: 2000, y: 3, z: 2000 });
  const rig = rigFor(physics, { surfaceAt: () => 'earth', isPuddle: () => false, waterSurfaceAt: () => -0.9, wetness: () => 1 }, 0, 0, 0, model);
  rig.drive(2, {});
  return rig;
}

/** Anything the simple driver can follow: a closed track or a route through town. */
export interface Followable {
  locate(x: number, z: number): { s: number; offset: number };
  along(s: number): { x: number; z: number; bend: number };
}

/** Simple driver: aims down the road and brakes for what it can see. */
export function autopilot(car: Vehicle, track: Followable, bold = 1): VehicleControls {
  const p = car.current.position, here = track.locate(p.x, p.z);
  const goal = track.along(here.s + 3.6 + car.speed * 0.38);
  const turn = wrapAngle(Math.atan2(goal.x - p.x, goal.z - p.z) - car.heading);
  let target = 40;
  for (let d = 0; d < 46; d += 4) {
    const bend = Math.abs(track.along(here.s + d).bend);
    const corner = Math.sqrt((10.5 * bold) / Math.max(bend, 0.004));
    target = Math.min(target, Math.sqrt(corner * corner + 2 * 9 * d));
  }
  const over = car.speed - target;
  return { throttle: over < 0 ? clamp(-over / 2, 0.15, 1) : 0, brake: over > 0.8 ? clamp(over / 4, 0.2, 1) : 0, steer: clamp(turn * 2.4, -1, 1), handbrake: false };
}
