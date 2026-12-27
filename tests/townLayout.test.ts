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
import { blocker, makeTown, RING, show } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

describe('road layout', () => {
  it('joins every junction to every other, with no dead ends', () => {
    for (const j of town.roads.junctions) {
      expect(j.arms.length, j.id).toBeGreaterThanOrEqual(2);
      expect(() => shortest(town.roads, 'west', j.id)).not.toThrow();
    }
  });

  it('has a ring road through all five districts, over two bridges', () => {
    const seen = new Set<string | null | undefined>();
    let bridges = 0;
    for (let i = 1; i < RING.length; i++) {
      const edge = town.roads.edges.find((e) => [e.data.from, e.data.to].sort().join() === [RING[i - 1], RING[i]].sort().join());
      expect(edge?.data.id, `${RING[i - 1]} to ${RING[i]}`).toMatch(/^ring/);
      if (edge?.data.bridge) bridges++;
      for (const p of edge?.points ?? []) seen.add(town.placeAt?.(p.x, p.z));
    }
    expect([...seen].sort()).toEqual(TOWN.districts.map((d) => d.name).sort());
    expect(bridges).toBe(2);
    expect(town.roads.edges.filter((e) => e.data.bridge)).toHaveLength(2);
  });

  it('leaves junctions room: roads never shrink away between two of them', () => {
    for (const e of town.roads.edges) expect(e.end - e.start, e.data.id).toBeGreaterThan(8);
  });

  it('keeps boats clear of the bridges', () => {
    for (const e of town.roads.edges.filter((r) => r.data.bridge)) {
      const middle = pointAt(e.points, e.length / 2);
      show(physics, middle.x, middle.z);
      const under = physics.ray({ x: middle.x, y: -0.85, z: middle.z }, { x: 0, y: 1, z: 0 }, 10);
      expect(under?.distance ?? 0).toBeGreaterThan(2.4);
    }
  });

  it('has solid ground on every road and nothing standing in the way', () => {
    for (const e of town.roads.edges) for (let s = 0; s <= e.length; s += 2) {
      const p = pointAt(e.points, s), half = e.kind.width / 2 - 0.3;
      show(physics, p.x, p.z);
      for (const l of [-half, 0, half]) {
        const q = offset(p, l);
        const ground = physics.ray({ ...q, y: p.y + 1.5 }, { x: 0, y: -1, z: 0 }, 3);
        // Near a junction the edge of one road can run under the pavement of the next.
        expect(Math.abs((ground?.point.y ?? -9) - p.y), `${e.data.id} at ${s}`).toBeLessThan(0.2);
      }
      const hit = blocker(physics, p.x, p.y + 1.35, p.z, [half - 0.1, 0.9, 0.5], Math.atan2(p.tx, p.tz));
      expect(hit && hit.translation(), `${e.data.id} at ${s}`).toBeNull();
    }
  });
});

describe('plots', () => {
  it('use only things that can be drawn', () => {
    for (const d of Object.values(DISTRICTS)) for (const kind of d.clutter.kinds) expect(CLUTTER[kind], kind).toBeTypeOf('function');
    expect(town.plan.clutter.length).toBeGreaterThan(300);
  });

  it('fill all four built-up districts', () => {
    const count: Record<string, number> = {};
    for (const p of town.plan.plots) {
      const name = town.placeAt?.((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2) ?? '';
      count[name] = (count[name] ?? 0) + 1;
    }
    for (const name of ['Terrace Colony', 'Lantern Bazaar', 'Ferry Ghat', 'Millworks']) expect(count[name], name).toBeGreaterThan(60);
  });

  it('never overlap each other, a landmark, a car park, a road or the water', () => {
    const taken = [...TOWN.landmarks.map((l) => landmarkArea(l)), ...TOWN.parking, ...TOWN.parking.map((p) => p.drive)];
    town.plan.plots.forEach((a, i) => {
      for (const b of [...town.plan.plots.slice(i + 1), ...taken]) {
        const apart = a.max[0] <= b.min[0] || b.max[0] <= a.min[0] || a.max[1] <= b.min[1] || b.max[1] <= a.min[1];
        if (!apart) throw new Error(`Overlap at ${a.min} and ${b.min}`);
      }
      for (const [x, z] of [a.min, a.max, [a.min[0], a.max[1]], [a.max[0], a.min[1]]] as const) {
        expect(town.map.isLand(x - 0.01, z - 0.01), `${x}, ${z}`).toBe(true);
        expect(town.map.useAt(x, z)).toBeLessThan(USE.lane);
      }
    });
  });

  it('do not hide the main roads from the camera', () => {
    const toCamera = { x: -VIEW.x, y: -VIEW.y, z: -VIEW.z }, hidden = new Set<number>();
    let total = 0, covered = 0;
    for (const e of town.roads.edges.filter((r) => r.kind.open)) for (let s = 0; s <= e.length; s += 2) for (const side of [-1, 0, 1]) {
      const p = offset(pointAt(e.points, s), side * (e.kind.width / 2 - 1), 0.3);
      hidden.clear();
      show(physics, p.x, p.z);
      physics.occludersBetween(p, toCamera, 60, hidden);
      total++;
      if (hidden.size > 0) covered++;
    }
    // Chimneys, towers and cranes are allowed to cross a road as thin shapes.
    expect(covered / total).toBeLessThan(0.02);
  });
});
