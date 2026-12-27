import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Car } from '../src/ai/Traffic';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { Town } from '../src/world/town/Town';
import { LiveTown } from './support/streets';
import { makeTown } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

let live: LiveTown | null = null;
/** Clears the physics world of the last test's vehicles, even when it failed. */
afterEach(() => {
  for (const v of live?.vehicles ?? []) physics.world.removeRigidBody(v.body);
  live?.player.setActive(false);
  live = null;
});
const open = (x: number, z: number, parked: ConstructorParameters<typeof LiveTown>[3] = [], seed = 5): LiveTown =>
  (live = new LiveTown(physics, town, { x, y: 0.2, z }, parked, seed));
describe('drivers', () => {
  it('come and go only out of sight', () => {
    const live = open(-225, 90), { traffic } = live.life;
    live.player.setActive(false);
    const was = new Map(traffic.cars.map((c) => [c, { state: c.state, x: 0, z: 0 }]));
    let came = 0;
    live.run(40, () => {
      for (const c of traffic.cars) {
        const p = c.vehicle.current.position, before = was.get(c) as { state: string; x: number; z: number };
        if (before.state === 'free' && c.state !== 'free') {
          came++;
          expect(Math.hypot(p.x + 225, p.z - 90)).toBeGreaterThan(45);
        }
        if (before.state !== 'free' && c.state === 'free') expect(Math.hypot(before.x + 225, before.z - 90)).toBeGreaterThan(45);
        was.set(c, { state: c.state, x: p.x, z: p.z });
      }
    });
    expect(came).toBeGreaterThan(12);
    expect(traffic.active).toBeLessThanOrEqual(25);
  });

  it('wait behind something left in the road, then go round it without touching it', () => {
    // Broken down in the eastbound lane of Lantern Street.
    const live = open(-360, -139.6, [{ model: 'saloon', x: -362, z: -137, heading: Math.PI / 2 }]);
    live.life.people.most = 0;
    live.life.populate(live.here);
    const behind = new Set<Car>(), past = new Set<Car>();
    live.run(110, () => {
      for (const c of live.driven) {
        const { x, z } = c.vehicle.current.position;
        if (Math.abs(z + 136) > 4 || Math.cos(c.vehicle.heading - Math.PI / 2) < 0.7) continue;
        if (x < -368 && x > -390) behind.add(c);
        if (x > -354 && x < -335 && behind.has(c)) past.add(c);
      }
    });
    expect(past.size).toBeGreaterThan(2);
    expect(live.hits).toEqual([]);
  });

  it('stop for someone standing in the road and honk', () => {
    const live = open(-360, -137), honks: number[] = [];
    live.events.on('vehicle:horn', ({ x, z }) => honks.push(Math.hypot(x + 360, z + 137)));
    live.life.people.most = 0;
    live.life.populate(live.here);
    let nearest = Infinity;
    live.run(60, () => {
      for (const c of live.driven) nearest = Math.min(nearest, Math.hypot(c.vehicle.current.position.x - live.player.position.x, c.vehicle.current.position.z - live.player.position.z));
    });
    expect(Math.hypot(live.player.position.x + 360, live.player.position.z + 137)).toBeLessThan(0.3);
    expect(live.player.state).toBe('ground');
    expect(nearest).toBeGreaterThan(0.6);
    expect(Math.min(...honks)).toBeLessThan(12);
  });

  it('speed away from an explosion', () => {
    const live = open(-225, -90);
    live.player.setActive(false);
    live.life.people.most = 0;
    live.life.populate(live.here);
    live.run(6);
    live.events.emit('vehicle:exploded', { id: -1, x: -225, y: 0.7, z: -90 });
    const near = live.driven.filter((c) => c.panic > 0);
    expect(near.length).toBeGreaterThan(2);
    for (const c of near) expect(Math.hypot(c.vehicle.current.position.x + 225, c.vehicle.current.position.z + 90)).toBeLessThan(45);
    live.run(14);
    expect(near.filter((c) => c.state === 'driven').every((c) => c.panic === 0)).toBe(true);
  });

  it('give up the wheel when Zoya takes the car, and it stays where she leaves it', () => {
    const live = open(-225, 90), out: string[] = [];
    live.events.on('driver:out', (e) => out.push(e.why));
    live.life.people.most = 0;
    live.life.populate(live.here);
    const car = live.driven[0] as Car, before = live.walkers.length;
    live.driving.enter(car.vehicle);
    expect(out).toEqual(['robbed']);
    expect(car.state).toBe('left');
    expect(live.walkers.length).toBe(before + 1);
    expect(live.walkers[0]?.outfit).toBe(car.outfit);
    live.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    live.run(3);
    const at = { ...car.vehicle.current.position };
    live.driving.eject();
    live.run(45);
    expect(Math.hypot(car.vehicle.current.position.x - at.x, car.vehicle.current.position.z - at.z)).toBeLessThan(1);
    expect(car.state).toBe('left');
  });
});
