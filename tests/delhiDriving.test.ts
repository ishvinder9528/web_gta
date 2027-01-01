import './support/inDelhi';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { Town } from '../src/world/town/Town';
import { laneRoute, pathThrough } from './support/route';
import { carOn, follow, makeTown } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});
const RING = ['isbt', 'rajGhat', 'itoRing', 'bhairon', 'saraiKale', 'ashram', 'lajpatE', 'moolchand', 'southEx', 'aiims', 'bhikaji', 'rkPuram', 'rtr', 'dhaula', 'patelS', 'patel', 'patelN', 'ridgeN', 'civil', 'isbt'];

describe('driving in Delhi', () => {
  it.each(['saloon', 'truck'])('laps the whole Ring Road in the wet in a %s without touching anything', (model) => {
    const route = laneRoute(town.roads, RING), { time, hits } = follow(carOn(physics, town, route, model), route, 500);
    expect(hits).toBe(0);
    expect(time).toBeLessThan(450);
  });

  it('lets a car round both circles, and through every lane', () => {
    const rounds: [string, string[]][] = [['India Gate', ['igN', 'igNE', 'igE', 'igSE', 'igS', 'igW', 'igNW', 'igN']], ['Connaught Circus', ['cpN', 'cpE', 'cpSE', 'cpS', 'cpSW', 'cpW', 'cpN']], ['Connaught Place', ['inN', 'inE', 'inS', 'inW', 'inN']]];
    for (const [name, way] of [...rounds, ...town.roads.edges.filter((r) => !r.kind.open).map((e) => [e.data.name, [e.data.from, e.data.to]] as [string, string[]])]) {
      const route = laneRoute(town.roads, way), { time, hits } = follow(carOn(physics, town, route), route, 90, 0.4);
      expect(hits, name).toBe(0);
      expect(time, name).toBeLessThan(89);
    }
  });

  it('gives a boat clear water from Wazirabad to Okhla, under all three bridges', () => {
    const route = pathThrough([[298, -680], [298, -500], [310, -400], [324, -260], [324, -190], [370, -60], [374, 20], [374, 100], [400, 180], [470, 260], [535, 340], [560, 480], [560, 700]].map(([x, z]) => ({ x: x as number, z: z as number })));
    const { time, hits } = follow(carOn(physics, town, route, 'speedboat'), route, 240, 0.5);
    expect(hits).toBe(0);
    expect(time).toBeLessThan(200);
  });
});
