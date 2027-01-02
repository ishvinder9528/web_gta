import './support/inDelhi';
import { beforeAll, describe, expect, it } from 'vitest';
import pickups from '../src/data/delhi/pickups.json';
import { NO_FIGHT } from '../src/combat/Combat';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { MODELS } from '../src/vehicles/VehicleData';
import { NO_CONTROLS } from '../src/vehicles/Vehicle';
import { holyAt } from '../src/world/town/Holy';
import { landmarkArea, type LandmarkData } from '../src/world/town/Landmarks';
import { USE } from '../src/world/town/GroundMap';
import { TOWN, type Town } from '../src/world/town/Town';
import { LiveTown, STILL } from './support/streets';
import { makeTown } from './support/town';
import { raise } from './support/wanted';

const HOLY = TOWN.landmarks.filter((l) => l.holy).map((l) => [l.name as string, l] as const);
const find = (name: string): LandmarkData => HOLY.find(([n]) => n.includes(name))?.[1] as LandmarkData;
let physics: PhysicsWorld, town: Town;
beforeAll(async () => { ({ physics, town } = await makeTown()); });

/** A fresh, empty town around a spot. */
function at<T>(x: number, z: number, play: (live: LiveTown) => T, parked: ConstructorParameters<typeof LiveTown>[3] = []): T {
  const live = new LiveTown(physics, town, { x, y: 0.2, z }, parked);
  live.life.traffic.share = 0;
  try {
    return play(live);
  } finally {
    for (const v of live.vehicles) physics.world.removeRigidBody(v.body);
    // Cows are solid, so they must not be left standing where the next walk goes.
    live.life.bustle?.clear();
    live.player.setActive(false);
  }
}

/** Walks in a straight line, and says how far short she stopped. */
function walk(live: LiveTown, x: number, z: number, seconds = 20): number {
  const left = (): number => Math.hypot(x - live.here.x, z - live.here.z);
  live.run(seconds, () => {
    live.intent = { x: (x - live.here.x) / (left() || 1), z: (z - live.here.z) / (left() || 1), sprint: false, roll: false };
    expect(live.here.y, 'her feet').toBeGreaterThan(-0.03);
    return left() < 0.5;
  });
  live.intent = STILL;
  return left();
}

interface Gate { x: number; z: number; dx: number; dz: number }

/** The gates of a place, with the way out of each. The Lotus Temple and its pools are entered from the south. */
function gates(l: LandmarkData): { heart: readonly [number, number]; list: Gate[] } {
  const { min: [x0, z0], max: [x1, z1] } = landmarkArea(l), cx = l.pool ? x0 + 15 : l.at[0], cz = l.at[1];
  const south = { x: cx, z: z1, dx: 0, dz: 1 }, north = { x: cx, z: z0, dx: 0, dz: -1 }, east = { x: x1, z: cz, dx: 1, dz: 0 };
  const list = l.kind === 'lotus' ? [south] : l.kind === 'rajGhat' || l.pool ? [south, north] : [south, north, east];
  return { heart: [cx, l.kind === 'rajGhat' ? z1 - 7 : cz], list: l.kind === 'rajGhat' ? [south] : list };
}

describe('the holy places', () => {
  it('include the gurdwaras and mandirs people know by name', () => {
    for (const name of ['Sis Ganj', 'Bangla Sahib', 'Rakab Ganj', 'Majnu ka Tilla', 'Nanak Piao', 'Moti Bagh', 'Bala Sahib', 'Damdama', 'Mata Sundri', 'Birla', 'Hanuman', 'Jhandewalan', 'Kalkaji', 'Chhatarpur', 'Akshardham', 'ISKCON', 'Gauri Shankar', 'Jama Masjid', 'Lotus', 'Nizamuddin', 'Cathedral']) expect(find(name), name).toBeDefined();
    expect(new Set(HOLY.map(([n]) => n)).size).toBe(HOLY.length);
  });

  it('are not shut off by a cow: lean on one and it steps aside', () => {
    at(-290, -222, (live) => {
      const cow = (): { x: number; z: number } | undefined => live.life.bustle?.animals.all.find((a) => a.kind === 'cow' && a.rest > 5 && a.out === 0);
      live.run(60, () => cow() !== undefined);
      const it = cow();
      if (!it) throw new Error('no cow');
      const from = { x: it.x, z: it.z };
      live.player.teleport({ x: it.x + 1.1, y: 0.2, z: it.z });
      live.run(4, () => {
        const d = Math.hypot(it.x - live.here.x, it.z - live.here.z) || 1;
        live.intent = { x: (it.x - live.here.x) / d, z: (it.z - live.here.z) / d, sprint: false, roll: false };
        return false;
      });
      expect(Math.hypot(it.x - from.x, it.z - from.z)).toBeGreaterThan(1);
    });
  });

  it('have no weapons lying about in them', () => {
    for (const { tool, at: [x, z] } of pickups) expect(holyAt(town.streets!.holy, x as number, z as number, 2), tool).toBeNull();
  });

  it.each(HOLY)('%s can be walked into from the road', (_, l) => {
    const { heart, list } = gates(l);
    for (const g of list) at(g.x + g.dx * 2.5, g.z + g.dz * 2.5, (live) => {
      expect(walk(live, ...heart), `gate ${g.dx},${g.dz}`).toBeLessThan(0.6);
      expect(live.life.combat.sanctuary?.name).toBe(l.name);
      expect(walk(live, g.x + g.dx * 2.5, g.z + g.dz * 2.5), `out again ${g.dx},${g.dz}, at ${live.here.x.toFixed(2)},${live.here.y.toFixed(2)},${live.here.z.toFixed(2)}`).toBeLessThan(0.6);
      expect(live.life.combat.sanctuary?.name).not.toBe(l.name);
    });
    // And from at least one gate there is a clear way to a road.
    const all: Gate[] = [...list, { x: landmarkArea(l).min[0], z: l.at[1], dx: -1, dz: 0 }];
    const reached = all.some((g) => [0, 1.2, -1.2].some((side) => at(g.x + g.dx, g.z + g.dz, (live) => {
      let road = 0;
      while (road < 60 && town.map.useAt(g.x + g.dx * road, g.z + g.dz * road) < USE.lane) road++;
      return road < 60 && walk(live, g.x + g.dx * road + g.dz * side, g.z + g.dz * road + g.dx * side, 40) < 1;
    })));
    expect(reached, 'a way to the road').toBe(true);
  }, 60000);

  it.each(HOLY)('%s keeps vehicles out at its gates', (_, l) => {
    const thin = MODELS.filter((m) => m.wheels).reduce((a, b) => (a.size.width < b.size.width ? a : b)).id, { min, max } = landmarkArea(l);
    for (const g of gates(l).list) at(g.x + g.dx * 20, g.z + g.dz * 20, (live) => {
      const car = live.vehicles[0]!, inner = l.kind === 'jamaMasjid' ? 5.5 : 1.6;
      live.driving.enter(car);
      live.controls = { ...NO_CONTROLS, throttle: 1 };
      live.run(4);
      const { x, z } = car.current.position;
      expect(x > min[0] + inner && x < max[0] - inner && z > min[1] + inner && z < max[1] - inner, `${thin} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
    }, [{ model: thin, x: g.x + g.dx * 7, z: g.z + g.dz * 7, heading: Math.atan2(-g.dx, -g.dz) }]);
  }, 60000);
});

describe('on holy ground', () => {
  const { at: [x, z] } = find('Sis Ganj'), edge = landmarkArea(find('Sis Ganj')).max[1];

  it('her tools stay in the bag, and come out again when she leaves', () => at(x, edge + 4, (live) => {
    const { combat } = live.life, news: string[] = [];
    let fired = 0, struck = 0;
    live.events.on('news', ({ text }) => news.push(text));
    live.events.on('shot:fired', () => fired++);
    live.events.on('crime:committed', () => struck++);
    combat.arsenal.add('pistol', 12);
    combat.arsenal.current = 'pistol';
    walk(live, x, z);
    expect(combat.arsenal.current).toBeNull();
    live.life.people.addOfficer(x + 1, live.here.y, z, 0, false, true);
    for (let i = 0; i < 6; i++) {
      live.fight = { ...NO_FIGHT, attack: true, pressed: true, select: i % 2 ? 'pistol' : 'wrench', aim: { x: x + 1, z } };
      live.run(1 / 60);
      live.fight = NO_FIGHT;
      live.run(0.5);
    }
    expect([fired, struck]).toEqual([0, 0]);
    expect(combat.arsenal.current).toBeNull();
    expect(news).toContain('No fighting in a holy place');
    walk(live, x, edge + 4);
    expect(combat.arsenal.current).toBe('pistol');
  }));

  it('no bullet gets in from outside', () => at(x, z + 11.6, (live) => {
    const { shots } = live.life.police, shoot = (): number => {
      live.zoya.health.restore();
      const { x: px, y, z: pz } = live.here;
      shots.fire({ x: px + 4, y: y + 0.8, z: pz + 4 }, { x: px, y: y + 0.8, z: pz });
      live.run(0.6);
      return live.zoya.health.value;
    };
    live.run(0.3);
    expect(live.life.combat.sanctuary).not.toBeNull();
    expect(shoot()).toBe(100);
    // The same shot out on the street does hurt.
    live.player.teleport({ x, y: 0.2, z: edge + 1.5 });
    live.run(0.3);
    expect(shoot()).toBeLessThan(100);
  }));

  for (const [tier, name] of [[1, 'Sis Ganj'], [3, 'Birla'], [5, 'Bangla Sahib'], [4, 'Jama Masjid']] as const) it(`the police wait outside ${name} at tier ${tier}`, () => {
    const l = find(name), { heart } = gates(l), { min, max } = landmarkArea(l);
    at(...heart, (live) => {
      raise(live, tier);
      for (const [dx, dz] of [[0, 1], [1, 0]] as const) live.life.people.addOfficer(dx ? max[0] + 2 : heart[0], 0.1, dz ? max[1] + 2 : l.at[1], 0, tier > 2, true);
      let inside = 0, fired = 0, close = 0;
      live.events.on('shot:fired', () => fired++);
      live.run(35, () => {
        live.life.police.heat.seenAt(live.here.x, live.here.z);
        for (const o of live.life.people.officers) {
          if (!o.active) continue;
          if (o.x > min[0] && o.x < max[0] && o.z > min[1] && o.z < max[1]) inside++;
          else close++;
        }
      });
      expect(close).toBeGreaterThan(0);
      expect([inside, fired]).toEqual([0, 0]);
      expect(live.zoya.fate).toBeNull();
      expect(live.zoya.health.value).toBe(100);
    });
  }, 60000);

  it('the Heat dies down while she stays out of sight in there', () => at(x, z, (live) => {
    raise(live, 2);
    live.run(100, () => live.life.police.heat.value === 0);
    expect(live.life.police.heat.value).toBe(0);
  }), 60000);
});
