import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Person } from '../src/ai/Pedestrians';
import type { Lane } from '../src/ai/LaneGraph';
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
/** Someone standing at a place, with a known temper. */
const stand = (live: LiveTown, x: number, z: number, temper: Partial<Person>): Person => {
  live.life.people.most = 1;
  live.life.people.populate({ x, y: 0, z }, []);
  const p = live.walkers[0] as Person;
  Object.assign(p, { x, z, px: x, pz: z, y: 0.16, mood: 'idle', time: 0, lasts: 999, path: [], vx: 0, vz: 0, ...temper });
  live.life.people.most = 0;
  return p;
};

describe('people', () => {
  const lane = (live: LiveTown): Lane => live.driven[0]?.route[0] as Lane;

  it('walk, stop, chat and wait at the kerb, never inside a building or the river', () => {
    const live = open(-90, 90), seen = new Set<string>();
    live.player.setActive(false);
    live.life.populate(live.here);
    expect(live.walkers.length).toBeGreaterThan(18);
    expect(lane(live).kind).toBeDefined();
    live.run(45, () => {
      for (const p of live.walkers) {
        seen.add(p.mood);
        if (!Number.isFinite(p.x + p.y + p.z) || p.y < 0 || p.y > 3) throw new Error(`Lost at ${p.x} ${p.y} ${p.z}`);
      }
    });
    for (const mood of ['walk', 'idle', 'chat', 'wait']) expect(seen, mood).toContain(mood);
    // Everyone moves on sooner or later.
    const then = live.walkers.map((p) => ({ p, x: p.x, z: p.z }));
    live.run(35);
    const stayed = then.filter(({ p, x, z }) => p.active && Math.hypot(p.x - x, p.z - z) < 0.5);
    expect(stayed.length).toBeLessThan(4);
  });

  it('get under an awning when it rains and they have nothing to keep them dry', () => {
    const live = open(-405, 90);
    live.player.setActive(false);
    live.rain = 0.8;
    live.life.traffic.most = 0;
    live.life.populate(live.here);
    let sheltered = 0;
    live.run(60, () => {
      for (const p of live.walkers) if (p.mood === 'shelter' && p.time > 8 && p.shelter) {
        sheltered++;
        expect(Math.hypot(p.x - p.shelter.x, p.z - p.shelter.z), `${p.id} at ${p.x} ${p.z} for ${p.shelter.x} ${p.shelter.z} after ${p.time}, others ${live.walkers.filter((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 1.5).map((q) => `${q.mood} ${q.x} ${q.z}`)}`).toBeLessThan(0.7);
      }
    });
    expect(sheltered).toBeGreaterThan(60);
  });

  it('leap out of the way of a speeding car', () => {
    const live = open(-360, -137, [{ model: 'saloon', x: -380, z: -137, heading: Math.PI / 2 }]);
    live.life.traffic.most = 0;
    const p = stand(live, -360, -137.4, {}), hit: number[] = [];
    live.events.on('person:hit', (e) => hit.push(e.id));
    live.driving.enter(live.vehicles[0] as never);
    live.controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    const moods = new Set<string>();
    live.run(3, () => { moods.add(p.mood); });
    expect(moods).toContain('dodge');
    expect(hit).toEqual([]);
  });

  it('are knocked over when there is no time to leap, and get up again', () => {
    const live = open(-360, -137, [{ model: 'saloon', x: -370, z: -137, heading: Math.PI / 2 }]), crimes: string[] = [];
    live.life.traffic.most = 0;
    const p = stand(live, -355, -137, { mood: 'down', lasts: 0.95 });
    live.events.on('crime:committed', (c) => crimes.push(c.kind));
    const car = live.vehicles[0] as (typeof live.vehicles)[0];
    live.driving.enter(car);
    car.shove({ x: 16, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    live.controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    p.x = -368.6 + 3;
    p.mood = 'walk';
    p.path = [];
    live.run(0.5);
    expect(crimes).toEqual(['hitAndRun']);
    live.run(1.5);
    live.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
    live.run(4);
    expect(p.mood).not.toBe('down');
    expect(p.mood).not.toBe('tumble');
  });

  it('report a crime only after a few seconds, and only if they saw it', () => {
    const live = open(-360, -120), told: number[] = [];
    live.life.traffic.most = 0;
    live.events.on('crime:reported', () => told.push(live.time));
    const p = stand(live, -350, -139.4, { civic: 1 });
    live.run(0.1);
    // Too far away to see.
    live.events.emit('crime:committed', { kind: 'assault', x: -300, z: -139.4 });
    expect(p.mood).toBe('idle');
    live.events.emit('crime:committed', { kind: 'assault', x: -360, z: -139.4 });
    expect(p.mood).toBe('report');
    const start = live.time;
    live.run(10);
    expect(told).toHaveLength(1);
    expect((told[0] as number) - start).toBeGreaterThan(3.4);
    expect((told[0] as number) - start).toBeLessThan(7.5);
  });

  it('lose their nerve if Zoya gets to them first', () => {
    const live = open(-360, -120), told: number[] = [];
    live.life.traffic.most = 0;
    live.events.on('crime:reported', () => told.push(live.time));
    const p = stand(live, -350, -139.4, { civic: 1 });
    live.events.emit('crime:committed', { kind: 'assault', x: -362, z: -139.4 });
    live.run(2);
    live.player.teleport({ x: p.x + 2, y: 0.2, z: p.z });
    live.run(6);
    expect(told).toEqual([]);
  });

  it('push back when they are bold and Zoya runs them down', () => {
    const live = open(-352, -139.4), moods = new Set<string>(), states = new Set<string>();
    live.life.traffic.most = 0;
    const p = stand(live, -346, -139.4, { bold: 1, civic: 0 });
    live.intent = { x: 1, z: 0, sprint: true, roll: false };
    live.run(2.5, () => { moods.add(p.mood); return p.mood === 'tumble'; });
    expect(moods).toContain('tumble');
    live.intent = { x: 0, z: 0, sprint: false, roll: false };
    live.run(9, () => {
      moods.add(p.mood);
      states.add(live.player.state);
    });
    expect(moods).toContain('down');
    expect(moods).toContain('fight');
    expect(states).toContain('roll');
    expect(p.mood).not.toBe('fight');
  });

  it('run from an explosion', () => {
    const live = open(-405, 90);
    live.player.setActive(false);
    live.life.traffic.most = 0;
    live.life.populate(live.here);
    live.run(3);
    const near = live.walkers.map((p) => ({ p, d: Math.hypot(p.x + 405, p.z - 90) })).filter(({ d }) => d < 25);
    expect(near.length).toBeGreaterThan(3);
    live.events.emit('vehicle:exploded', { id: -1, x: -405, y: 0.7, z: 90 });
    live.run(4);
    for (const { p, d } of near) if (p.active) expect(Math.hypot(p.x + 405, p.z - 90)).toBeGreaterThan(d + 4);
  });
});
