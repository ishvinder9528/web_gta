import { beforeAll, describe, expect, it } from 'vitest';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { Town } from '../src/world/town/Town';
import { laneRoute, pathThrough, shortest } from './support/route';
import { carOn, follow, makeTown, RING } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

describe('driving in town', () => {
  it('laps the ring road in the wet without touching anything', () => {
    const route = laneRoute(town.roads, RING);
    const { time, hits, wide } = follow(carOn(physics, town, route), route, 400);
    expect(time).toBeLessThan(300);
    expect(hits).toBe(0);
    expect(wide).toBeLessThan(2.6);
  });

  it.each(['truck', 'scooter', 'coupe'])('lets a %s round the ring road too', (model) => {
    const route = laneRoute(town.roads, RING);
    const { time, hits } = follow(carOn(physics, town, route, model), route, 400);
    expect(time).toBeLessThan(330);
    expect(hits).toBe(0);
  });

  it('gives a speedboat clear water from the ferry quay, up the river and between the piers of both bridges', () => {
    const route = pathThrough([[-229, 392], [-228, 415], [-180, 425], [60, 425], [99, 400], [99, 330], [99, 270], [99, 0], [99, -300], [99, -360], [99, -420]].map(([x, z]) => ({ x: x as number, z: z as number })));
    const { time, hits } = follow(carOn(physics, town, route, 'speedboat'), route, 200, 0.5);
    expect(hits).toBe(0);
    expect(time).toBeLessThan(150);
  });

  it('takes about two minutes to cross the map at town speed, and far less flat out', () => {
    const route = laneRoute(town.roads, shortest(town.roads, 'k2', 'hutTown'));
    const steady = route.length / (50 / 3.6);
    expect(steady).toBeGreaterThan(105);
    expect(steady).toBeLessThan(135);
    const { time, hits } = follow(carOn(physics, town, route), route, 300);
    expect(hits).toBe(0);
    expect(time).toBeLessThan(steady);
  });

  it('lets a car through every lane and shortcut', () => {
    for (const e of town.roads.edges.filter((r) => !r.kind.open || r.data.kind === 'dirt')) {
      const route = laneRoute(town.roads, [e.data.from, e.data.to]);
      const { time, hits } = follow(carOn(physics, town, route), route, 60, 0.4);
      expect(hits, e.data.name).toBe(0);
      expect(time, e.data.name).toBeLessThan(59);
    }
  });
});
