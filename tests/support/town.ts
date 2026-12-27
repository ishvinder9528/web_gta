import RAPIER from '@dimforge/rapier3d-compat';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { buildTown, type Town } from '../../src/world/town/Town';
import { autopilot, DT, rigFor, type Rig } from './driving';
import type { Route } from './route';

export async function makeTown(): Promise<{ physics: PhysicsWorld; town: Town }> {
  const physics = await PhysicsWorld.create();
  const town = buildTown(physics);
  physics.step();
  return { physics, town };
}

export const RING = [
  'west', 'westStair', 'k2', 'northB', 'northWest', 'northMid', 'northRiver', 'millGate', 'millNorth', 'millEast', 'yardEast', 'marshGate',
  'marshTurn', 'hutTown', 'marshWest', 'ghatEast', 'ghatWest', 'terminal', 'k5', 'southWest', 'k1', 'west',
];
export const surroundings = (town: Town, wet = 1) => ({ surfaceAt: town.surfaceAt, waterSurfaceAt: town.waterSurfaceAt, isPuddle: () => false, wetness: () => wet });

/** Brings the static parts around a place into the world, ready for queries. */
export function show(physics: PhysicsWorld, x: number, z: number): void {
  const before = physics.world.colliders.len();
  physics.focus(x, z);
  if (physics.world.colliders.len() !== before) physics.step();
}

/** First static solid touching an upright box. */
export function blocker(physics: PhysicsWorld, x: number, y: number, z: number, half: [number, number, number], heading: number): RAPIER.Collider | null {
  show(physics, x, z);
  return physics.world.intersectionWithShape(
    { x, y, z }, { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, new RAPIER.Cuboid(...half), RAPIER.QueryFilterFlags.ONLY_FIXED,
  );
}

export function follow(rig: Rig, route: Route, limit: number, bold = 1): { time: number; hits: number; wide: number } {
  let time = 0, hits = 0, wide = 0;
  const off = rig.events.on('vehicle:impact', () => hits++);
  while (time < limit) {
    const p = rig.car.current.position, at = route.locate(p.x, p.z);
    if (at.s > route.length - 6) break;
    wide = Math.max(wide, Math.abs(at.offset));
    rig.drive(DT, autopilot(rig.car, route, bold));
    time += DT;
  }
  off();
  rig.physics.world.removeRigidBody(rig.car.body);
  return { time, hits, wide };
}


/** A car waiting at the start of a route. */
export function carOn(physics: PhysicsWorld, town: Town, route: Route, model = 'saloon'): Rig {
  const p = route.points[0] as Route['points'][number];
  return rigFor(physics, surroundings(town), p.x, p.z, Math.atan2(p.tx, p.tz), model);
}
