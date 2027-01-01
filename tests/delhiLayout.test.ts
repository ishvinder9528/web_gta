import './support/inDelhi';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { VIEW } from '../src/render/PixelGrid';
import { CLUTTER } from '../src/world/town/Clutter';
import { USE } from '../src/world/town/GroundMap';
import { landmarkArea } from '../src/world/town/Landmarks';
import { DISTRICTS } from '../src/world/town/PlotPlanner';
import { offset, pointAt } from '../src/world/town/RoadGraph';
import { TOWN, type Town } from '../src/world/town/Town';
import { shortest } from './support/route';
import { blocker, makeTown, show } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

/** Latitude and longitude of well-known places, and where each stands in the game. */
const REAL: [string, number, number][] = [
  ['Connaught Place', 28.6328, 77.2197], ['Red Fort', 28.6558, 77.2406], ['Chandni Chowk', 28.6561, 77.2301], ['India Gate', 28.6129, 77.2295], ['Raisina Hill', 28.614, 77.2022], ['Purana Qila', 28.6096, 77.2437],
  ["Nizamuddin", 28.5914, 77.2425], ['Chanakyapuri', 28.595, 77.189], ['R K Puram', 28.566, 77.1767], ['Sarojini Nagar', 28.5795, 77.1975], ['AIIMS', 28.567, 77.21], ['Lajpat Nagar', 28.568, 77.243],
  ['Hauz Khas', 28.5494, 77.2001], ['Nehru Place', 28.5491, 77.2533], ['Kalkaji', 28.5498, 77.2591], ['Saket', 28.5244, 77.2066], ['Mehrauli', 28.5245, 77.1855], ['Karol Bagh', 28.6514, 77.1907], ['Civil Lines', 28.6794, 77.2256],
  ['Laxmi Nagar', 28.6304, 77.2773], ['Akshardham', 28.6127, 77.2773], ['Shahdara', 28.6706, 77.2876], ['Dhaula Kuan', 28.5929, 77.1615], ['Patel Nagar', 28.6506, 77.1677], ['Kashmere Gate', 28.6667, 77.2288],
];
const middle = (name: string): [number, number] => {
  const a = TOWN.districts.find((d) => d.name === name)?.areas[0];
  if (!a) throw new Error(`No ${name}`);
  return [(a.min[0] + a.max[0]) / 2, (a.min[1] + a.max[1]) / 2];
};

describe('the map of Delhi', () => {
  it('has its real areas, each on the right side of every other', () => {
    for (const [a, latA, lonA] of REAL) for (const [b, latB, lonB] of REAL) {
      const [ax, az] = middle(a), [bx, bz] = middle(b);
      // Two kilometres apart is far enough to be sure which is further north or east.
      if (latA - latB > 0.018) expect(az, `${a} north of ${b}`).toBeLessThan(bz);
      if (lonA - lonB > 0.0205) expect(ax, `${a} east of ${b}`).toBeGreaterThan(bx);
    }
  });

  it('covers all the ground with them, and names none twice', () => {
    expect(new Set(TOWN.districts.map((d) => d.name)).size).toBe(TOWN.districts.length);
    for (const d of TOWN.districts) expect(DISTRICTS[d.style ?? ''], d.name).toBeDefined();
    const nowhere: string[] = [];
    for (const e of town.roads.edges) for (const p of e.points) if (!town.placeAt?.(p.x, p.z) && town.map.isLand(p.x, p.z)) nowhere.push(`${e.data.name} ${Math.round(p.x)},${Math.round(p.z)}`);
    expect(nowhere).toEqual([]);
  });
});

describe('road layout', () => {
  it('joins every junction to every other, with no dead ends and room between them', () => {
    for (const j of town.roads.junctions) {
      expect(j.arms.length, j.id).toBeGreaterThanOrEqual(2);
      expect(() => shortest(town.roads, 'isbt', j.id)).not.toThrow();
    }
    for (const e of town.roads.edges) expect(e.end - e.start, `${e.data.name} ${e.data.from}-${e.data.to}`).toBeGreaterThan(8);
  });

  it('crosses the Yamuna on three bridges that boats fit under', () => {
    const bridges = town.roads.edges.filter((r) => r.data.bridge);
    expect(bridges).toHaveLength(3);
    for (const e of bridges) {
      const p = pointAt(e.points, e.length / 2);
      show(physics, p.x, p.z);
      expect(physics.ray({ x: p.x, y: -0.85, z: p.z }, { x: 0, y: 1, z: 0 }, 10)?.distance ?? 0).toBeGreaterThan(2.4);
    }
  });

  it('has solid ground on every road and nothing standing in the way', () => {
    const wrong: string[] = [];
    for (const e of town.roads.edges) for (let s = 0; s <= e.length; s += 2) {
      const p = pointAt(e.points, s), half = e.kind.width / 2 - 0.3, name = `${e.data.name} (${e.data.from}-${e.data.to}) at ${Math.round(p.x)},${Math.round(p.z)}`;
      show(physics, p.x, p.z);
      for (const l of [-half, 0, half]) {
        const ground = physics.ray({ ...offset(p, l), y: p.y + 1.5 }, { x: 0, y: -1, z: 0 }, 3);
        if (Math.abs((ground?.point.y ?? -9) - p.y) > 0.2) wrong.push(`ground: ${name}`);
      }
      const hit = blocker(physics, p.x, p.y + 1.35, p.z, [half - 0.1, 0.9, 0.5], Math.atan2(p.tx, p.tz));
      if (hit) wrong.push(`blocked: ${name}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('plots', () => {
  it('fill the built-up areas, out of things that can be drawn', () => {
    for (const d of Object.values(DISTRICTS)) for (const kind of d.clutter.kinds) expect(CLUTTER[kind], kind).toBeTypeOf('function');
    const count: Record<string, number> = {};
    for (const p of town.plan.plots) {
      const name = town.placeAt?.((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2) ?? '';
      count[name] = (count[name] ?? 0) + 1;
    }
    for (const d of TOWN.districts.filter((a) => ['old', 'colony', 'east'].includes(a.style ?? ''))) expect(count[d.name] ?? 0, d.name).toBeGreaterThan(5);
    expect(town.plan.plots.length).toBeGreaterThan(900);
  });

  it('never overlap each other, a landmark, a car park, a road or the water', () => {
    const taken = [...TOWN.landmarks.map((l) => landmarkArea(l)), ...TOWN.parking, ...TOWN.parking.map((p) => p.drive)];
    town.plan.plots.forEach((a, i) => {
      for (const b of [...town.plan.plots.slice(i + 1), ...taken]) {
        if (!(a.max[0] <= b.min[0] || b.max[0] <= a.min[0] || a.max[1] <= b.min[1] || b.max[1] <= a.min[1])) throw new Error(`Overlap at ${a.min} and ${b.min}`);
      }
      for (const [x, z] of [a.min, a.max, [a.min[0], a.max[1]], [a.max[0], a.min[1]]] as const) {
        expect(town.map.isLand(x - 0.01, z - 0.01), `${x}, ${z}`).toBe(true);
        expect(town.map.useAt(x, z)).toBeLessThan(USE.lane);
      }
    });
  });

  it('do not hide the main roads from the camera', () => {
    const toCamera = { x: -VIEW.x, y: -VIEW.y, z: -VIEW.z }, hidden = new Set<number>(), where: Record<string, number> = {};
    let total = 0, covered = 0;
    for (const e of town.roads.edges.filter((r) => r.kind.open)) for (let s = 0; s <= e.length; s += 2) for (const side of [-1, 0, 1]) {
      const p = offset(pointAt(e.points, s), side * (e.kind.width / 2 - 1), 0.3);
      hidden.clear();
      show(physics, p.x, p.z);
      physics.occludersBetween(p, toCamera, 60, hidden);
      total++;
      if (hidden.size === 0) continue;
      covered++;
      where[`${e.data.name} ${e.data.from}-${e.data.to}`] = (where[`${e.data.name} ${e.data.from}-${e.data.to}`] ?? 0) + 1;
    }
    expect(covered / total, JSON.stringify(where)).toBeLessThan(0.02);
  });
});
