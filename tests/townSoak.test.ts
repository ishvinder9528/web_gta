import { beforeAll, describe, it } from 'vitest';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Rng } from '../src/core/Rng';
import { rotate } from '../src/vehicles/Vehicle';
import { pointAt } from '../src/world/town/RoadGraph';
import { TOWN, type Town } from '../src/world/town/Town';
import { DT, rigFor } from './support/driving';
import { makeTown, surroundings } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

describe('careless driving in town', () => {
  it('never drops a car through the ground in ten minutes of careless driving', () => {
    const rng = new Rng(77), { min, max } = TOWN.play;
    const rig = rigFor(physics, surroundings(town), town.spawn.x, town.spawn.z, 1.57);
    let controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    for (let i = 0; i < 36000; i++) {
      // Fresh start somewhere else every twenty seconds, so all of the town gets driven.
      if (i % 1200 === 0) {
        const e = rng.pick(town.roads.edges), p = pointAt(e.points, e.length / 2);
        rig.car.place(p, rng.range(-3, 3));
      }
      if (i % 30 === 0) controls = { throttle: rng.next() < 0.85 ? 1 : 0, brake: rng.next() < 0.1 ? 1 : 0, steer: rng.next() < 0.5 ? 0 : rng.range(-1, 1), handbrake: rng.next() < 0.08 };
      rig.drive(DT, controls);
      const p = rig.car.current.position, up = rotate(rig.car.current.rotation, { x: 0, y: 1, z: 0 }).y;
      const inTown = p.x > min[0] && p.x < max[0] && p.z > min[1] && p.z < max[1];
      if (!Number.isFinite(p.y + up) || !inTown || p.y > 8 || p.y < -4.2 || (town.map.isLand(p.x, p.z) && p.y < -0.9)) throw new Error(`Lost at ${p.x} ${p.y} ${p.z}, step ${i}`);
    }
    physics.world.removeRigidBody(rig.car.body);
  }, 60000);
});
