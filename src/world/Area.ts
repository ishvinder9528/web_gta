import type { Ground } from '../ai/Gatherings';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { MeshBuilder, type FaceStyle } from '../render/MeshBuilder';
import type { Lamp } from '../render/PixelPipeline';
import type { Surface } from '../render/shaders/common';
import type { FloraKind } from './FloraArt';
import { inside, Kit, type Building, type Halo, type Pair, type Rect, type Stall, type Triple } from './Kit';
import type { BusStop } from './town/BusStops';
import type { GroundMap } from './town/GroundMap';
import type { Theatre } from './town/Cinema';
import type { FootBridge } from './town/FootBridge';
import type { Station } from './town/Metro';
import type { TownPlan } from './town/PlotPlanner';
import type { Sight } from '../ai/Visitors';
import type { Holy } from './town/Holy';
import type { Junction, RoadGraph } from './town/RoadGraph';
import { TrackPath, type TrackData } from './TrackPath';

export type PropKind = 'cone' | 'crate' | 'barrel' | 'tyres';

/** One authored level. Most lists are optional, so small test areas stay small. */
export interface AreaData {
  seed: number;
  spawn: Triple;
  bounds: Rect;
  ground: (Rect & { top: number; surface: Surface; color: string })[];
  water?: (Rect & { surface: number; bed: number })[];
  decals?: (Rect & { lift: number; surface: Surface; color: string })[];
  dashes?: { from: Pair; to: Pair; length: number; gap: number; width: number; color: string }[];
  crossings?: (Rect & { stripe: number; color: string })[];
  kerbs?: (Rect & { height: number; color: string })[];
  buildings?: Building[];
  walls?: (Rect & { height: number; color: string })[];
  jetties?: (Rect & { top: number; color: string })[];
  slipways?: (Rect & { drop: number; color: string })[];
  /** Raised strips along x: `up` metres of slope, a flat top, then `down` metres of slope (0 is a sheer drop). */
  ramps?: (Rect & { height: number; up: number; down: number; color: string })[];
  crates?: { at: Pair; size: number; color: string; base?: number }[];
  barrels?: { at: Pair; color: string }[];
  bollards?: Pair[];
  lamps?: { at: Pair; color: string }[];
  lanternStrings?: { from: Triple; to: Triple; count: number; colors: string[] }[];
  stalls?: Stall[];
  trees?: { at: Pair; kind: FloraKind }[];
  track?: TrackData;
  /** Loose objects that vehicles can knock about. */
  props?: { kind: PropKind; at: Pair[] }[];
  vehicles?: { model: string; at: Pair; heading: number }[];
}

export interface Area {
  data: AreaData;
  spawn: Vec3;
  /** Static scenery, split into parts that can be culled separately. */
  meshes: MeshBuilder[];
  lamps: Lamp[];
  halos: Halo[];
  trees: { position: Vec3; kind: FloraKind; variant: number; id: number }[];
  track: TrackPath | null;
  /** Water height at a point, or null on dry land. */
  waterSurfaceAt(x: number, z: number): number | null;
  surfaceAt(x: number, z: number): Surface;
  /** On a ramp or bump, where water cannot settle. */
  raisedAt(x: number, z: number): boolean;
  /** Name of the district, where a level has them. */
  placeAt?(x: number, z: number): string | null;
  /** Washing lines with a coat to swap, where a level has them. */
  washing?: Vec3[];
  /** What traffic and people need, where a level has streets. */
  streets?: Streets;
}

export interface Streets {
  roads: RoadGraph;
  map: GroundMap;
  plan: TownPlan;
  /** One traffic light for each arm of a junction that has them. */
  lights: { x: number; y: number; z: number; junction: Junction; arm: number }[];
  /** Where nobody may fight. */
  holy: Holy[];
  /** Where crowds gather. */
  sights: Sight[];
  /** The name of the style of building at a place. */
  styleAt?(x: number, z: number): string;
  /** Only where there are any: ways onto a train, bus shelters, and bare ground for cricket. */
  stations?: Station[];
  footBridges?: readonly FootBridge[];
  theatres?: readonly Theatre[];
  busStops?: BusStop[];
  grounds?: Ground[];
}


/** Builds a level from data: one mesh, matching colliders, lamps, trees and ground queries. */
export function buildArea(data: AreaData, physics: PhysicsWorld): Area {
  const m = new MeshBuilder();
  const kit = new Kit(physics, new Rng(data.seed), () => m);
  const { lamps, halos, rng } = kit;
  const newId = (): number => kit.newId();
  const solid: Kit['solid'] = (...args) => kit.solid(...args);
  const boxAt: Kit['boxAt'] = (...args) => kit.boxAt(...args);

  for (const g of data.ground) {
    const [x0, z0] = g.min, [x1, z1] = g.max;
    m.slab(x0, z0, x1, z1, g.top, { color: g.color, surface: g.surface });
    solid(x0, z0, x1, z1, g.top - 6, g.top);
  }
  for (const w of data.water ?? []) {
    const [x0, z0] = w.min, [x1, z1] = w.max;
    const water: FaceStyle = { color: '#2f8f92', surface: 'water' };
    m.slab(x0, z0, x1, z1, w.surface, water);
    // Quay face, with a dark tide line and a strip of foam at its foot.
    m.face([{ x: x0, y: w.bed, z: z0 }, { x: x1, y: w.bed, z: z0 }, { x: x1, y: 0, z: z0 }, { x: x0, y: 0, z: z0 }], { color: '#6f7f80', surface: 'brick' });
    m.slab(x0, z0, x1, z0 + 0.9, w.surface + 0.012, water, [1, 0, 0, 1]);
    boxAt(x0, z0 - 0.45, x1, z0 + 0.06, 0, 0.09, { color: '#b9b7a4', surface: 'kerb' });
    solid(x0, z0, x1, z1, w.bed - 1, w.bed);
  }
  for (const d of data.decals ?? []) {
    m.slab(d.min[0], d.min[1], d.max[0], d.max[1], d.lift, { color: d.color, surface: d.surface });
  }
  for (const d of data.dashes ?? []) {
    const [ax, az] = d.from, [bx, bz] = d.to;
    const length = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / length, uz = (bz - az) / length;
    for (let s = 0; s + d.length <= length; s += d.length + d.gap) {
      const cx = ax + ux * (s + d.length / 2), cz = az + uz * (s + d.length / 2);
      const hx = Math.abs(ux) * d.length / 2 + Math.abs(uz) * d.width / 2, hz = Math.abs(uz) * d.length / 2 + Math.abs(ux) * d.width / 2;
      m.slab(cx - hx, cz - hz, cx + hx, cz + hz, 0.03, { color: d.color, surface: 'paint' });
    }
  }
  for (const c of data.crossings ?? []) {
    const [x0, z0] = c.min, [x1, z1] = c.max;
    for (let z = z0; z + c.stripe <= z1; z += c.stripe * 2) m.slab(x0, z, x1, z + c.stripe, 0.035, { color: c.color, surface: 'paint' });
  }
  for (const k of data.kerbs ?? []) {
    const [x0, z0] = k.min, [x1, z1] = k.max;
    boxAt(x0, z0, x1, z1, 0, k.height, { color: '#c4c2ae', surface: 'kerb', top: { color: k.color, surface: 'paving' } });
    solid(x0, z0, x1, z1, 0, k.height);
  }

  for (const b of data.buildings ?? []) kit.building(b);
  for (const w of data.walls ?? []) kit.wall(w, w.height, w.color);
  for (const j of data.jetties ?? []) kit.jetty(j, j.top, j.color, data.water?.[0]?.surface ?? 0);
  for (const s of data.slipways ?? []) kit.slipway(s, s.drop, s.color);
  for (const c of data.crates ?? []) kit.crate(c.at, c.size, c.color, c.base);
  for (const b of data.barrels ?? []) kit.barrel(b.at, b.color);
  for (const b of data.bollards ?? []) kit.bollard(b);
  for (const l of data.lamps ?? []) kit.lamp(l.at, l.color);
  for (const s of data.lanternStrings ?? []) kit.lanternString(s.from, s.to, s.count, s.colors);
  for (const s of data.stalls ?? []) kit.stall(s);

  for (const ramp of data.ramps ?? []) {
    const [x0, z0] = ramp.min, [x1, z1] = ramp.max, h = ramp.height, id = newId();
    const top: FaceStyle = { color: ramp.color, surface: 'tiles', id, outline: true };
    const flat: FaceStyle = { ...top, color: '#e6dcc0' };
    const cheek: FaceStyle = { color: '#7a4f3c', id, outline: true };
    const rise = x0 + ramp.up, fall = x1 - ramp.down;
    const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
    m.face([p(x0, 0, z0), p(x0, 0, z1), p(rise, h, z1), p(rise, h, z0)], top);
    if (fall > rise) m.face([p(rise, h, z0), p(rise, h, z1), p(fall, h, z1), p(fall, h, z0)], flat);
    m.face([p(fall, h, z0), p(fall, h, z1), p(x1, 0, z1), p(x1, 0, z0)], ramp.down > 0 ? top : cheek);
    m.face([p(x0, 0, z1), p(x1, 0, z1), p(fall, h, z1), p(rise, h, z1)], cheek);
    const outline = [[x0, -0.5], [x1, -0.5], [x0, 0], [x1, 0], [rise, h], [fall, h]] as Pair[];
    physics.addHull(outline.flatMap(([x, y]) => [p(x, y, z0), p(x, y, z1)]));
  }
  const track = data.track ? new TrackPath(data.track) : null;
  track?.paint(m);

  const trees = (data.trees ?? []).map((t) => {
    const [x, z] = t.at;
    const kind = t.kind;
    if (kind !== 'shrub') physics.addCylinder({ x, y: 1.5, z }, 1.5, 0.28);
    const kerb = data.kerbs?.find((k) => x >= (k.min[0]) && x <= (k.max[0]) && z >= (k.min[1]) && z <= (k.max[1]));
    return { position: { x, y: kerb?.height ?? 0, z }, kind, variant: rng.int(0, 2), id: newId() };
  });

  const [bx0, bz0] = data.bounds.min, [bx1, bz1] = data.bounds.max;
  solid(bx0 - 1, bz0, bx0, bz1, -8, 12);
  solid(bx1, bz0, bx1 + 1, bz1, -8, 12);
  solid(bx0, bz0 - 1, bx1, bz0, -8, 12);
  solid(bx0, bz1, bx1, bz1 + 1, -8, 12);

  const [spawnX, spawnY, spawnZ] = data.spawn;
  return {
    data, meshes: [m], lamps, halos, trees, track,
    spawn: { x: spawnX, y: spawnY, z: spawnZ },
    waterSurfaceAt: (x, z) => data.water?.find((w) => inside(w, x, z))?.surface ?? null,
    raisedAt: (x, z) => data.ramps?.some((r) => inside(r, x, z)) ?? false,
    surfaceAt: (x, z) => {
      if (data.ramps?.some((r) => inside(r, x, z))) return 'planks';
      if (data.kerbs?.some((k) => inside(k, x, z))) return 'paving';
      if (data.jetties?.some((j) => inside(j, x, z))) return 'planks';
      if (track?.covers(x, z)) return 'asphalt';
      return data.decals?.find((d) => inside(d, x, z))?.surface ?? data.ground.find((g) => inside(g, x, z))?.surface ?? 'earth';
    },
  };
}
