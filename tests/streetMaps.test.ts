import { beforeAll, describe, expect, it } from 'vitest';
import { LaneGraph, spot, type Lane } from '../src/ai/LaneGraph';
import { leftOf, Path } from '../src/ai/Path';
import { PavementGraph, type Stop } from '../src/ai/PavementGraph';
import { Signals } from '../src/ai/Signals';
import missions from '../src/data/missions.json';
import { CIVILIANS, OUTFITS, outfitPalette, rowFor, streetPalette, VARIETIES, wornSheets } from '../src/characters/PeopleArt';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import type { Town } from '../src/world/town/Town';
import { blocker, makeTown } from './support/town';

let physics: PhysicsWorld, town: Town, lanes: LaneGraph, pavements: PavementGraph;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
  lanes = new LaneGraph(town.roads);
  pavements = new PavementGraph(town.roads, town.map, town.plan);
});

describe('paths', () => {
  it('measure distance and side along a corner', () => {
    const path = new Path([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 20 }, { x: 20, y: 2, z: 20 }]);
    expect(path.length).toBeCloseTo(40);
    expect(path.nearest(-1, 10)).toBeCloseTo(10, 1);
    const p = path.at(10, spot());
    expect(p.tz).toBeCloseTo(1);
    // Facing +z, the driver's left is +x.
    expect(leftOf(p, 2, 10)).toBeCloseTo(2);
    expect(path.at(30, spot()).y).toBeCloseTo(1);
    expect(path.bend(20)).toBeGreaterThan(0.2);
  });
});

describe('lanes', () => {
  it('run both ways along every road, on the left', () => {
    expect(lanes.lanes.length).toBe(town.roads.edges.length * 2);
    for (const { edge, path } of lanes.lanes) {
      const p = path.at(path.length / 2, spot()), middle = edge.points.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
      if (Math.abs(p.tx * middle.tx + p.tz * middle.tz) > 0.999) expect(leftOf(p, middle.x, middle.z)).toBeLessThan(-1);
    }
  });

  it('can be driven from anywhere to anywhere, by long vehicles too', () => {
    for (const wideOnly of [false, true]) {
      const list = lanes.lanes.filter((l) => !wideOnly || !l.rule.narrow), first = list[0] as Lane, seen = new Set([first]), open = [first];
      for (let at = open.pop(); at; at = open.pop()) for (const { to } of at.exits) if (!seen.has(to) && (!wideOnly || !to.rule.narrow)) {
        seen.add(to);
        open.push(to);
      }
      expect(seen.size).toBe(list.length);
    }
  });

  it('are joined by turns that start and end in line with them', () => {
    const a = spot(), b = spot();
    for (const c of lanes.connectors) {
      c.from.path.at(c.from.path.length, a);
      c.path.at(0, b);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.01);
      expect(a.tx * b.tx + a.tz * b.tz).toBeGreaterThan(0.95);
      c.to.path.at(0, a);
      c.path.at(c.path.length, b);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.01);
      expect(a.tx * b.tx + a.tz * b.tz).toBeGreaterThan(0.95);
    }
  });

  it('know which turns get in each other\'s way', () => {
    const j = town.roads.junctions.find((n) => n.id === 's5');
    const here = lanes.connectors.filter((c) => c.junction === j), straight = here.filter((c) => c.path.at(0, spot()).tx * c.path.at(c.path.length, spot()).tx + c.path.at(0, spot()).tz * c.path.at(c.path.length, spot()).tz > 0.9);
    expect(straight).toHaveLength(4);
    for (const c of straight) {
      const [tx, tz] = [c.path.at(0, spot()).tx, c.path.at(0, spot()).tz];
      for (const d of straight) if (c !== d) {
        const crossing = Math.abs(tx * d.path.at(0, spot()).tx + tz * d.path.at(0, spot()).tz) < 0.1;
        expect(c.conflicts.has(d)).toBe(crossing);
      }
    }
  });
});

describe('traffic lights', () => {
  it('never show green to roads that cross, and give every road a turn', () => {
    const signals = new Signals(town.roads);
    expect(signals.junctions.length).toBeGreaterThan(8);
    for (const j of signals.junctions) {
      const had = new Set<number>();
      for (signals.time = 0; signals.time < 80; signals.time += 0.25) {
        const go = j.arms.map((_, i) => i).filter((i) => signals.light(j, i) !== 'red');
        for (const a of go) for (const b of go) {
          const p = j.arms[a], q = j.arms[b];
          if (p && q && a !== b) expect(p.x * q.x + p.z * q.z).toBeLessThan(-0.7);
        }
        for (const i of go) had.add(i);
        // People trust this number with their lives.
        for (const i of j.arms.keys()) {
          const left = signals.redLeft(j, i), now = signals.time;
          signals.time = now + left - 0.05;
          if (left > 0.1) expect(signals.light(j, i)).toBe('red');
          signals.time = now;
        }
      }
      expect(had.size).toBe(j.arms.length);
    }
  });
});

describe('pavements', () => {
  it('are clear to walk along from end to end', () => {
    const stops = [...pavements.stops].sort((a, b) => Math.floor(a.x / 48) - Math.floor(b.x / 48) || a.z - b.z);
    for (const s of stops) for (const { to, length } of s.links) {
      if (to.id < s.id) continue;
      for (let d = 0; d <= length; d += 1.6) {
        const t = d / length, x = s.x + (to.x - s.x) * t, y = s.y + (to.y - s.y) * t, z = s.z + (to.z - s.z) * t;
        expect(blocker(physics, x, y + 1, z, [0.2, 0.6, 0.2], 0), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBeNull();
      }
    }
  });

  it('join up, with doors and dry places to stand', () => {
    const first = pavements.stops[0] as Stop, seen = new Set([first]), open = [first];
    for (let at = open.pop(); at; at = open.pop()) for (const { to } of at.links) if (!seen.has(to)) {
      seen.add(to);
      open.push(to);
    }
    expect(seen.size).toBe(pavements.stops.length);
    expect(pavements.stops.filter((s) => s.door).length).toBeGreaterThan(120);
    // Every district has somewhere to walk, the marsh along its verges.
    for (const [x, z] of [[-160, 366], [-158, -20], [-380, -226], [300, -120], [320, 299]] as const) expect(pavements.near(x, z, 60).length).toBeGreaterThan(20);
    expect(pavements.shelters.length).toBeGreaterThan(100);
    for (const s of pavements.shelters) expect(blocker(physics, s.x, 1.1, s.z, [0.2, 0.6, 0.2], 0)).toBeNull();
  });
});

describe('outfits', () => {
  it('are thirty different rows drawn from six bodies, each worn in four ways', () => {
    // Thirty for the public, then the uniforms.
    expect(CIVILIANS).toBe(30);
    expect(new Set(OUTFITS.map((o) => o.name)).size).toBe(OUTFITS.length);
    expect(new Set(OUTFITS.map((o) => o.body)).size).toBe(6);
    expect(new Set(outfitPalette().map((row) => JSON.stringify(row))).size).toBe(OUTFITS.length);
    for (const o of OUTFITS) {
      for (const c of Object.values(o.colors)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(wornSheets(o, false)).toContain(o.body === 'shirt' ? 'bare' : 'arm');
      expect(wornSheets(o, true).includes('umbrella')).toBe(o.umbrella);
      expect(wornSheets(o, true).length).toBeLessThanOrEqual(5);
    }
    const rows = streetPalette();
    expect(rows).toHaveLength(OUTFITS.length * VARIETIES);
    for (const row of rows) for (const c of Object.values(row)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    // Drivers in a story keep the clothes it describes. Everybody else varies.
    const drivers = new Set(missions.fleet.flatMap((f) => ('driver' in f && f.driver ? [f.driver as string] : [])));
    for (let i = 0; i < CIVILIANS; i++) {
      const ways = new Set(Array.from({ length: 200 }, (_, who) => rowFor(i, who)));
      expect(ways.size, OUTFITS[i]?.name).toBe(drivers.has(OUTFITS[i]?.name ?? '') ? 1 : VARIETIES);
    }
    // The police, and anybody with a name, are always recognisable.
    for (let i = CIVILIANS; i < OUTFITS.length; i++) for (let who = 0; who < 20; who++) expect(rowFor(i, who)).toBe(i);
  });
});
