import { outfitNamed } from '../../characters/PeopleArt';
import type { Sight } from '../../ai/Visitors';
import { Rng } from '../../core/Rng';
import { CITY } from '../../data/city';
import { MeshBuilder, type FaceStyle } from '../../render/MeshBuilder';
import type { Surface } from '../../render/shaders/common';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import { chooseModel, fitsBay } from '../../vehicles/VehicleData';
import type { Area, AreaData, Streets } from '../Area';
import { inside, Kit, type Pair, type Rect, type Triple } from '../Kit';
import { GroundMap, USE } from './GroundMap';
import { drawStall } from './Bazaar';
import { drawClutter } from './Clutter';
import { buildBusStops, buildGrounds } from './BusStops';
import { dressBuilding } from './Facades';
import { AFLOAT, BOARDED, drawLandmark, landmarkArea, type LandmarkData } from './Landmarks';
import { buildHome } from './Homes';
import { buildMetro } from './Metro';
import { buildTheatres } from './Cinema';
import { buildFootBridges } from './FootBridge';
import { hangWires } from './Overhead';
import { DISTRICTS, heightLimit, planTown, sightLimit, type Plot, type TownPlan } from './PlotPlanner';
import { RoadGraph, offset, pointAt, type RoadData } from './RoadGraph';
import { CROSSING_LENGTH, hasSignals, paintRoads, wearRoads } from './RoadPainter';
import { planStalls, stallArea } from './StallPlanner';

interface LandPatch extends Rect {
  surface: Surface;
  color: string;
  edge: string;
}

interface ParkingData extends Rect {
  name: string;
  rows: number;
  /** Width and length of one bay. */
  bay: Pair;
  /** Share of bays with a car in them. */
  fill: number;
  /** Which models use it. Any that fit, if left out. */
  models?: string[];
  /** Models always found in its first bays. */
  always?: string[];
  /** Way out, from the aisle to a road. */
  drive: Rect;
}

interface TownData {
  seed: number;
  spawn: Triple;
  /** Everything drawn, and the smaller part you can reach. */
  bounds: Rect;
  play: Rect;
  /** The land goes on past the part you can reach, so it is built up there as well. */
  inland?: boolean;
  /** Ground to keep free, where something happens. */
  clear?: Rect[];
  water: { surface: number; bed: number };
  /** Several may share the looks of one style. Without one, the id names it. */
  districts: { id: string; name: string; style?: string; areas: Rect[] }[];
  land: LandPatch[];
  roads: RoadData;
  parking: ParkingData[];
  rails: { from: number; to: number; z: number; across?: Pair[] }[];
  landmarks: LandmarkData[];
  cars: NonNullable<AreaData['vehicles']>;
  props: NonNullable<AreaData['props']>;
}

export interface Bay {
  lot: string;
  at: Pair;
  /** Nose out, towards the aisle. */
  heading: number;
  size: Pair;
}

export interface Town extends Area {
  roads: RoadGraph;
  map: GroundMap;
  plan: TownPlan;
  bays: Bay[];
}

export const TOWN = CITY.town as TownData;

const CHUNK = 48;
/** Half the width of the square kept clear of buildings around a lane's junctions. */
const CORNER = 8;
const WATER: FaceStyle = { color: '#2f8f92', surface: 'water' };

/** The town. Built in the order it was planned: ground, roads, reserved places, plots, then props. */
export function buildTown(physics: PhysicsWorld, data: TownData = TOWN): Town {
  const chunks = new Map<string, MeshBuilder>();
  const kit = new Kit(physics, new Rng(data.seed), (x, z) => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let m = chunks.get(key);
    if (!m) chunks.set(key, (m = new MeshBuilder()));
    return m;
  });
  const map = new GroundMap(data.bounds);
  const placeAt = (x: number, z: number) => data.districts.find((d) => d.areas.some((a) => inside(a, x, z)));
  const districtAt = (x: number, z: number): string => {
    const d = placeAt(x, z);
    return d?.style ?? d?.id ?? '';
  };

  layGround(kit, map, data);
  // The ground and the edges of the map always exist. Everything standing on it comes and goes.
  edgeOfMap(kit, data.play);
  physics.streaming = true;

  const roads = new RoadGraph(data.roads);
  for (const { kind, points } of roads.edges) for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!a || !b) continue;
    if (kind.pavement > 0) map.markLine(a.x, a.z, b.x, b.z, kind.width / 2 + kind.pavement, USE.pavement, 'paving');
    // Lanes get elbow room on their bends and just past them, so there is no wall right on the inside.
    const bends = (p: typeof a, q: typeof b): boolean => Math.abs(p.tx * q.tz - p.tz * q.tx) > 0.001;
    if (!kind.open && bends(pointAt(points, a.s - 6), pointAt(points, b.s + 6))) map.markLine(a.x, a.z, b.x, b.z, kind.width / 2 + 2, USE.reserved);
    map.markLine(a.x, a.z, b.x, b.z, kind.width / 2, kind.open ? USE.road : USE.lane, kind.surface);
  }
  // The same at the corners where lanes meet other roads.
  for (const { data: e } of roads.edges) if (e.kind === 'lane') for (const [x, z] of [data.roads.nodes[e.from], data.roads.nodes[e.to]] as Pair[]) {
    map.mark({ min: [x - CORNER, z - CORNER], max: [x + CORNER, z + CORNER] }, USE.reserved);
  }
  paintRoads(kit, roads);

  const bays = data.parking.flatMap((p) => {
    map.mark(p, USE.reserved, 'asphalt');
    map.mark(p.drive, USE.reserved, 'asphalt');
    return layParking(kit, p);
  });
  for (const r of data.rails) {
    map.mark({ min: [r.from, r.z - 2.4], max: [r.to, r.z + 2.4] }, USE.reserved);
    layRails(kit, r);
  }
  for (const l of data.landmarks) map.mark(landmarkArea(l), USE.reserved, BOARDED.has(l.kind) ? 'planks' : undefined);
  for (const l of data.landmarks) drawLandmark(kit, l, AFLOAT.has(l.kind) ? Infinity : heightLimit(map, landmarkArea(l)));

  for (const p of data.props) for (const [x, z] of p.at) map.mark({ min: [x - 1, z - 1], max: [x + 1, z + 1] }, USE.reserved);
  for (const r of data.clear ?? []) map.mark(r, USE.reserved);
  // What is added to a plain city has dice of its own, so the plain one never changes.
  const { look } = CITY, dice = new Rng(data.seed + 31);
  if (look) map.sights.push(...data.landmarks.filter((l) => look.crowds.at[l.kind]).map(landmarkArea));
  if (look) for (const l of data.landmarks) if (l.holy) openWay(map, landmarkArea(l));
  const extras = look ? { stations: buildMetro(kit, map), busStops: buildBusStops(kit, roads, map), grounds: buildGrounds(kit, map, dice), footBridges: buildFootBridges(kit, roads, map) } : {};
  const pictures = look ? buildTheatres(kit, map) : null;
  const stalls = look ? planStalls(roads, map, (x, z) => {
    const d = placeAt(x, z);
    return d ? { id: d.id, name: d.name, style: d.style ?? d.id } : null;
  }, look, dice) : [];
  const plan = planTown(roads, map, districtAt, new Rng(data.seed + 7), data.inland ? data.bounds : data.play);
  plan.stalls.push(...stalls);
  plan.folk.push(...pictures?.folk ?? []);
  for (const plot of plan.plots) raise(kit, plot, look ? { dice, room: Math.min(heightLimit(map, plot), sightLimit(map, plot)) } : null);
  for (const s of stalls) {
    plan.folk.push(...drawStall(kit, s, dice));
    if (s.kind === 'peepal') plan.trees.push({ at: s.at, kind: 'rainTree', wet: false });
  }
  if (look) {
    wearRoads(kit, roads, new Rng(data.seed + 37));
    hangWires(kit, roads, map, districtAt, look, new Rng(data.seed + 41));
  }
  // No garden wall across the front of a stall.
  const counters = stalls.map((t): Rect => {
    const { min, max } = stallArea(t), [fx, fz] = t.front;
    return { min: [min[0] + Math.min(0, fx) * 1.6, min[1] + Math.min(0, fz) * 1.6], max: [max[0] + Math.max(0, fx) * 1.6, max[1] + Math.max(0, fz) * 1.6] };
  });
  plan.walls = plan.walls.filter((w) => !counters.some((c) => w.min[0] < c.max[0] && w.max[0] > c.min[0] && w.min[1] < c.max[1] && w.max[1] > c.min[1]));
  for (const w of plan.walls) kit.wall(w, 0.8, kit.rng.pick(['#c98a5a', '#b9a78a', '#8fa79a']));
  for (const c of plan.clutter) drawClutter(kit, c.kind, c.at);
  lightStreets(kit, roads, map, districtAt);

  const lights = placeSignals(kit, roads);

  const trees = plan.trees.map(({ at: [x, z], kind, wet }) => {
    if (kind !== 'shrub') physics.addCylinder({ x, y: 1, z }, 2, 0.28);
    return { position: { x, y: wet ? data.water.surface - 0.1 : 0, z }, kind, variant: kit.rng.int(0, 2), id: kit.newId() };
  });

  physics.streaming = false;
  physics.focus(data.spawn[0], data.spawn[2]);

  const parked = data.parking.flatMap((lot) => bays.filter((b) => b.lot === lot.name).flatMap((b, i) => {
    const model = lot.always?.[i] ?? (kit.rng.next() < lot.fill
      ? chooseModel(kit.rng, (m) => fitsBay(m, b.size) && (!lot.models || lot.models.includes(m.id))).id : null);
    return model ? [{ model, at: b.at, heading: b.heading }] : [];
  }));

  // Bridge ramps shed water, so there are no puddles on them.
  const ramps = roads.edges.flatMap((e) => {
    const b = e.data.bridge, z = e.points[0]?.z ?? 0, w = e.kind.width / 2 + e.kind.pavement;
    return b ? [{ min: [b.from, z - w], max: [b.from + b.ramp, z + w] }, { min: [b.to - b.ramp, z - w], max: [b.to, z + w] }] as Rect[] : [];
  });
  const [sx, sy, sz] = data.spawn;
  return {
    data: { seed: data.seed, spawn: data.spawn, bounds: data.play, ground: [], vehicles: [...data.cars, ...parked], props: data.props },
    spawn: { x: sx, y: sy, z: sz },
    washing: data.landmarks.filter((l) => l.kind === 'washing').map(({ at: [x, z] }) => ({ x, y: 0, z })),
    meshes: [...chunks.values()], lamps: kit.lamps, halos: kit.halos, trees, track: null,
    waterSurfaceAt: (x, z) => (map.isLand(x, z) ? null : data.water.surface),
    surfaceAt: (x, z) => map.surfaceAt(x, z),
    raisedAt: (x, z) => ramps.some((r) => inside(r, x, z)),
    placeAt: (x, z) => placeAt(x, z)?.name ?? null,
    roads, map, plan, bays, streets: { ...extras, ...(pictures ? { theatres: pictures.theatres } : {}), styleAt: districtAt, roads, map, plan, lights, holy: data.landmarks.filter((l) => l.holy).map((l) => ({ name: l.name ?? 'Holy place', ...landmarkArea(l) })), sights: sightsOf(data.landmarks) },
  };
}

/** Keeps the shortest way from a holy place to a road free, before anything is planned beside it. */
function openWay(map: GroundMap, { min: [x0, z0], max: [x1, z1] }: Rect): void {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ways = ([[cx, z1, 0, 1], [cx, z0, 0, -1], [x1, cz, 1, 0], [x0, cz, -1, 0]] as const).flatMap(([x, z, dx, dz]) => {
    for (let d = 0.5; d < 40; d++) {
      const use = map.useAt(x + dx * d, z + dz * d);
      if (use >= USE.pavement) return [{ d, x, z, dx, dz }];
      if (d > 1 && use !== USE.open) return [];
    }
    return [];
  });
  const [best] = ways.sort((a, b) => a.d - b.d);
  if (!best) return;
  const { d, x, z, dx, dz } = best, half = 2.2, ex = x + dx * d, ez = z + dz * d;
  map.mark({ min: [Math.min(x, ex) - Math.abs(dz) * half, Math.min(z, ez) - Math.abs(dx) * half], max: [Math.max(x, ex) + Math.abs(dz) * half, Math.max(z, ez) + Math.abs(dx) * half] }, USE.reserved);
}

/** The landmarks that draw a crowd, and who is in it. */
function sightsOf(landmarks: readonly LandmarkData[]): Sight[] {
  const crowds = CITY.look?.crowds;
  return crowds ? landmarks.flatMap((l) => {
    const [wear, people] = crowds.at[l.kind] ?? [];
    if (!wear || !people) return [];
    const r = landmarkArea(l);
    return [{ ...r, name: l.name ?? l.kind, people, holy: l.holy ?? false, wear: (crowds.wear[wear] ?? []).map(outfitNamed), heart: [l.pool ? r.min[0] + 15 : l.at[0], l.at[1]] }];
  }) : [];
}

/** Cuts the overlapping land patches into cells, so nothing is drawn twice, and faces every shore. */
function layGround(kit: Kit, map: GroundMap, { land, bounds, water }: TownData): void {
  const cuts = (axis: 0 | 1): number[] => {
    const all = new Set([bounds.min[axis], bounds.max[axis]]);
    for (const p of land) all.add(p.min[axis]).add(p.max[axis]);
    for (let v = Math.ceil(bounds.min[axis] / CHUNK) * CHUNK; v < bounds.max[axis]; v += CHUNK) all.add(v);
    return [...all].sort((a, b) => a - b);
  };
  const xs = cuts(0), zs = cuts(1);
  const patchAt = (i: number, j: number): LandPatch | null => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= zs.length - 1) return null;
    const x = ((xs[i] as number) + (xs[i + 1] as number)) / 2, z = ((zs[j] as number) + (zs[j + 1] as number)) / 2;
    return land.findLast((p) => inside(p, x, z)) ?? null;
  };
  for (const p of land) {
    map.addLand(p, p.surface);
    kit.solid(p.min[0], p.min[1], p.max[0], p.max[1], -6, 0);
  }
  kit.solid(bounds.min[0], bounds.min[1], bounds.max[0], bounds.max[1], water.bed - 4, water.bed);

  const s = water.surface, foam = 0.9;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i] as number, x1 = xs[i + 1] as number, z0 = zs[j] as number, z1 = zs[j + 1] as number;
    kit.begin((x0 + x1) / 2, (z0 + z1) / 2);
    const m = kit.m, here = patchAt(i, j);
    if (here) {
      m.slab(x0, z0, x1, z1, 0, { color: here.color, surface: here.surface });
      continue;
    }
    m.slab(x0, z0, x1, z1, s, WATER);
    // A shore on each side that has land. The camera only sees banks that face it, with land behind.
    const north = patchAt(i, j - 1), west = patchAt(i - 1, j);
    const bank = (p: LandPatch): FaceStyle => (p.edge === 'quay' ? { color: '#6f7f80', surface: 'brick' } : { color: '#5f6a4c', surface: 'plaster' });
    const coping = { color: '#b9b7a4', surface: 'kerb' } as const;
    if (north) {
      m.face([{ x: x0, y: water.bed, z: z0 }, { x: x1, y: water.bed, z: z0 }, { x: x1, y: 0, z: z0 }, { x: x0, y: 0, z: z0 }], bank(north));
      m.slab(x0, z0, x1, z0 + foam, s + 0.012, WATER, [1, 0, 0, 1]);
      if (north.edge === 'quay') kit.boxAt(x0, z0 - 0.45, x1, z0 + 0.06, 0, 0.09, coping);
    }
    if (west) {
      m.face([{ x: x0, y: water.bed, z: z1 }, { x: x0, y: water.bed, z: z0 }, { x: x0, y: 0, z: z0 }, { x: x0, y: 0, z: z1 }], bank(west));
      m.slab(x0, z0, x0 + foam, z1, s + 0.014, WATER, [1, 1, 0, 0]);
      if (west.edge === 'quay') kit.boxAt(x0 - 0.45, z0, x0 + 0.06, z1, 0, 0.09, coping);
    }
    const south = patchAt(i, j + 1), east = patchAt(i + 1, j);
    if (south) m.slab(x0, z1 - foam, x1, z1, s + 0.012, WATER, [0, 1, 1, 0]);
    if (east) m.slab(x1 - foam, z0, x1, z1, s + 0.014, WATER, [0, 0, 1, 1]);
  }
}

function edgeOfMap(kit: Kit, { min: [x0, z0], max: [x1, z1] }: Rect): void {
  kit.solid(x0 - 1, z0, x0, z1, -8, 14);
  kit.solid(x1, z0, x1 + 1, z1, -8, 14);
  kit.solid(x0, z0 - 1, x1, z0, -8, 14);
  kit.solid(x0, z1, x1, z1 + 1, -8, 14);
}

/** Rows of bays along the long sides with an aisle between. Returns where each vehicle stands. */
function layParking(kit: Kit, p: ParkingData): Bay[] {
  const [x0, z0] = p.min, [x1, z1] = p.max, [w, l] = p.bay;
  kit.begin((x0 + x1) / 2, (z0 + z1) / 2);
  kit.m.slab(x0, z0, x1, z1, 0.014, { color: '#626c7c', surface: 'asphalt' });
  kit.m.slab(p.drive.min[0], p.drive.min[1], p.drive.max[0], p.drive.max[1], 0.013, { color: '#626c7c', surface: 'asphalt' });
  const n = Math.floor((x1 - x0 - 1) / w), left = (x0 + x1 - n * w) / 2;
  const line: FaceStyle = { color: LINE, surface: 'paint' };
  const bays: Bay[] = [];
  const rows = [{ back: z0 + 0.4, dir: 1 }, ...(p.rows > 1 ? [{ back: z1 - 0.4, dir: -1 }] : [])];
  for (const { back, dir } of rows) {
    const front = back + dir * l, low = Math.min(back, front), high = Math.max(back, front);
    for (let i = 0; i <= n; i++) kit.m.slab(left + i * w - 0.07, low, left + i * w + 0.07, high, 0.028, line);
    for (let i = 0; i < n; i++) bays.push({ lot: p.name, at: [left + (i + 0.5) * w, (back + front) / 2], heading: dir > 0 ? 0 : Math.PI, size: p.bay });
  }
  return bays;
}
const LINE = '#d9d6bb';

function layRails(kit: Kit, { from, to, z, across = [] }: TownData['rails'][number]): void {
  const crossing = (x: number): boolean => across.some(([a, b]) => x > a - 5 && x < b + 5);
  for (let x = from; x < to; x += 0.8) {
    kit.begin(x, z);
    if (!crossing(x)) kit.m.slab(x, z - 1.2, x + 0.3, z + 1.2, 0.016, { color: '#6b5444', surface: 'plain' });
  }
  for (const dz of [-0.75, 0.75]) for (let x = from; x < to; x += 12) {
    kit.begin(x, z);
    kit.m.slab(x, z + dz - 0.07, Math.min(to, x + 12), z + dz + 0.07, 0.045, { color: '#b8c4c8', surface: 'kerb' });
  }
}

function raise(kit: Kit, { building, stepped, shopfront }: Plot, dress: { dice: Rng; room: number } | null): void {
  const b = { ...building }, floors = b.storeys ?? 1, floor = b.height / floors, id = kit.occluderId();
  if (dress && b.home) {
    buildHome(kit, b, id, dress.room - b.height - b.rise, dress.dice);
    return;
  }
  if (dress) {
    // Of a building with terraces, only the ground floor fills the plot.
    dressBuilding(kit, stepped ? { ...b, height: floor, storeys: 1, roof: 'gable' } : b, id, dress.room - b.height - b.rise, dress.dice);
    delete b.sign;
  }
  if (!stepped) kit.building({ ...b, id });
  else {
    const back = Math.min(2.2, (b.max[0] - b.min[0] - 4) / (floors - 1), (b.max[1] - b.min[1] - 4) / (floors - 1));
    for (let i = 0; i < floors; i++) {
      const w = b.max[0] - b.min[0] - i * back;
      const tier = { ...b, id, base: i * floor, height: floor, storeys: 1, max: [b.max[0] - i * back, b.max[1] - i * back] as Pair, windows: Math.max(1, Math.round(w / 2.8)), tank: i === floors - 1 };
      if (i > 0) {
        tier.door = 'none';
        delete tier.awning;
        delete tier.sign;
      }
      kit.building(tier);
    }
  }
  // Goods stacked against the shopfront, out of the way of anyone walking past.
  if (!shopfront || !b.awning) return;
  const z = b.max[1] + 0.35, step = 0.62;
  for (let x = b.max[0] - 0.6; x > b.min[0] + (b.max[0] - b.min[0]) * 0.62; x -= step) {
    if (kit.rng.next() < 0.45) kit.crate([x, z], 0.52, kit.rng.pick(['#c08a4a', '#8d5f36', '#6f8f62', '#c9503c']));
  }
}

/** On the left of the stop line, as drivers arrive. */
function placeSignals(kit: Kit, roads: RoadGraph): Streets['lights'] {
  return roads.junctions.filter(hasSignals).flatMap((junction) => junction.arms.map(({ edge, atStart }, arm) => {
    const p = pointAt(edge.points, atStart ? edge.start + CROSSING_LENGTH : edge.end - CROSSING_LENGTH);
    const at = offset(p, (atStart ? -1 : 1) * (edge.kind.width / 2 + 0.4));
    kit.signal([at.x, at.z], p.y);
    return { x: at.x, y: p.y, z: at.z, junction, arm };
  }));
}

function lightStreets(kit: Kit, roads: RoadGraph, map: GroundMap, districtAt: (x: number, z: number) => string): void {
  for (const edge of roads.edges) {
    const { kind } = edge;
    if (kind.lamps > 0) {
      const gaps = Math.max(1, Math.round((edge.end - edge.start - 12) / kind.lamps)), step = (edge.end - edge.start - 12) / gaps;
      for (let i = 0; i <= gaps; i++) {
        const p = pointAt(edge.points, edge.start + 6 + i * step), side = i % 2 ? -1 : 1;
        // At corners and on bends they stand well back, behind the people walking, where nobody who cuts it fine will hit one.
        const turns = i === 0 || i === gaps || [-12, -6, 6, 12].some((d) => { const q = pointAt(edge.points, p.s + d); return Math.abs(q.tx * p.tz - q.tz * p.tx) > 0.05; });
        const at = offset(p, side * (kind.width / 2 + (turns ? Math.max(0.55, kind.pavement - 0.2) : 0.55))), use = map.useAt(at.x, at.z);
        if (use === USE.lane || use === USE.built) continue;
        kit.lamp([at.x, at.z], DISTRICTS[districtAt(at.x, at.z)]?.lamp ?? '#ffd27a', [-side * p.tz, side * p.tx], p.y);
      }
    }
    // Lanes are lit by paper lanterns strung across them.
    if (edge.data.kind === 'lane') for (let s = edge.start + 11; s < edge.end - 10; s += 17) {
      const p = pointAt(edge.points, s);
      // Poles near a bend or a junction would stand where cars cut the corner.
      if ([-16, -8, 0, 8, 16].some((d) => pointAt(edge.points, s + d).tx * p.tz !== pointAt(edge.points, s + d).tz * p.tx)) continue;
      const a = offset(p, kind.width / 2 + 0.2), b = offset(p, -kind.width / 2 - 0.2);
      // Nor may they stand in the way out of a car park.
      const beside = [offset(p, kind.width / 2 + 1.6), offset(p, -kind.width / 2 - 1.6)];
      if (beside.some((q) => [-3.5, 0, 3.5].some((d) => map.useAt(q.x + p.tx * d, q.z + p.tz * d) === USE.reserved))) continue;
      kit.lanternString([a.x, 4.3, a.z], [b.x, 4.3, b.z], 3, ['#ff8a4a', '#ffd27a', '#ff6a5a']);
    }
  }
}
