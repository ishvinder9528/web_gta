import type { Vec3 } from '../../core/math';
import type { Rng } from '../../core/Rng';
import { CITY } from '../../data/city';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit, Pair } from '../Kit';
import { offset, pointAt, slice, type Junction, type PathPoint, type RoadEdge, type RoadGraph } from './RoadGraph';
import { write } from './Signs';

const KERB = 0.14;
const LIFT = 0.02;
const PAINT = 0.012;
const { look } = CITY;
const LINE = look?.line ?? '#d9d6bb', CENTRE = look?.centre ?? '#e9c56a';
const PAVING: FaceStyle = { color: look?.paving ?? '#a9a798', surface: 'paving' };
const KERBSTONE: FaceStyle = { color: '#c4c2ae', surface: 'kerb' };
/** Length of one kerbstone, where they are painted in turns. */
const STONE = 1.7;
const DECK_DEPTH = 0.7;
/** How far the crossing and its stop line reach back from the junction. */
export const CROSSING_LENGTH = 4;

/** Draws roads, junctions and pavements, with colliders for whatever is not level ground. */
export function paintRoads(kit: Kit, roads: RoadGraph): void {
  for (const edge of roads.edges) paintEdge(kit, edge, roads);
  for (const j of roads.junctions) paintJunction(kit, j, roads);
}

function paintEdge(kit: Kit, edge: RoadEdge, roads: RoadGraph): void {
  const { kind } = edge, half = kind.width / 2;
  const points = slice(edge.points, edge.start, edge.end);
  const strip = (a: PathPoint, b: PathPoint, right: number, left: number, up: number, style: FaceStyle): void =>
    kit.m.face([offset(a, right, up), offset(b, right, up), offset(b, left, up), offset(a, left, up)], style);

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as PathPoint, b = points[i] as PathPoint;
    kit.begin((a.x + b.x) / 2, (a.z + b.z) / 2);
    strip(a, b, -half, half, LIFT, { color: kind.color, surface: kind.surface });
    if (kind.marked) for (const side of [-1, 1]) {
      const [p, q] = [side * (half - 0.38), side * (half - 0.24)];
      strip(a, b, Math.min(p, q), Math.max(p, q), LIFT + PAINT, { color: LINE, surface: 'paint' });
    }
    const raised = a.y > 0 || b.y > 0;
    if (kind.pavement > 0) for (const side of [-1, 1]) {
      const inner = side * half, outer = side * (half + kind.pavement);
      const kerb = [offset(a, inner), offset(b, inner)] as const, back = [offset(a, outer), offset(b, outer)] as const;
      if (side > 0) pavement(kit, kerb, back);
      else pavement(kit, [kerb[1], kerb[0]], [back[1], back[0]]);
    }
    if (raised) deck(kit, a, b, half + kind.pavement);
  }

  if (kind.marked) {
    const crossing = (junction: string): number => (hasCrossing(roads, junction, edge) ? CROSSING_LENGTH + 0.6 : 0.5);
    const from = edge.start + crossing(edge.data.from), to = edge.end - crossing(edge.data.to);
    for (let s = from + 1; s + 2.4 < to; s += 5) {
      const a = pointAt(edge.points, s), b = pointAt(edge.points, s + 2.4);
      kit.begin(a.x, a.z);
      strip(a, b, -0.09, 0.09, LIFT + PAINT, { color: CENTRE, surface: 'paint' });
    }
  }
}

/** Patches, mended trenches and speed breakers: what a road looks like once a city has used it. */
export function wearRoads(kit: Kit, roads: RoadGraph, rng: Rng): void {
  for (const edge of roads.edges) {
    const { kind } = edge, half = kind.width / 2;
    if (kind.surface !== 'asphalt') continue;
    const patch = (s: number, length: number, right: number, left: number, up: number, style: FaceStyle): void => {
      const a = pointAt(edge.points, s), b = pointAt(edge.points, s + length);
      kit.begin(a.x, a.z);
      kit.m.face([offset(a, right, up), offset(b, right, up), offset(b, left, up), offset(a, left, up)], style);
    };
    for (let s = edge.start + 6; s < edge.end - 8; s += rng.range(5, 19)) {
      const wide = rng.range(0.8, 2.6), right = rng.range(-half + 0.6, half - 0.6 - wide);
      patch(s, rng.range(0.9, 3.4), right, right + wide, LIFT + 0.005, { color: rng.pick(['#4a4c56', '#50525c', '#72727a']), surface: 'asphalt' });
    }
    if (edge.data.kind !== 'street' || edge.end - edge.start < 46) continue;
    // Painted across the road where children cross, or used to.
    const s = (edge.start + edge.end) / 2 + rng.range(-6, 6);
    for (let i = 0; i < 8; i++) for (const k of [0, 1]) patch(s + k * 0.45, 0.45, -half + 0.4 + i * (kind.width - 0.8) / 8, -half + 0.4 + (i + 1) * (kind.width - 0.8) / 8, LIFT + PAINT + 0.003, { color: (i + k) % 2 ? '#2c2c36' : '#eec23a', surface: 'paint' });
    for (const way of [1, -1]) slow(kit, edge, s + 0.45 - way * 7, way);
  }
}

/** The word for "slowly", painted on the side of the road that it is meant for. */
function slow(kit: Kit, edge: RoadEdge, s: number, way: number): void {
  const p = pointAt(edge.points, s), on = { x: p.tx * way, y: 0, z: p.tz * way };
  // Traffic keeps left.
  const at = offset(p, way * edge.kind.width / 4, LIFT + PAINT + 0.003);
  kit.begin(at.x, at.z);
  write(kit, 'dheere', at, { x: -on.z, y: 0, z: on.x }, on, 0.11, { color: '#f2f0e4', surface: 'paint' }, 2);
}

/** Crossings go wherever a road with pavements meets a proper junction. */
export function hasCrossing(roads: RoadGraph, junction: string, edge: RoadEdge): boolean {
  const j = roads.junctions.find((n) => n.id === junction);
  return edge.kind.pavement > 0 && edge.kind.marked && (j?.arms.filter((a) => a.edge.kind.marked).length ?? 0) >= 3;
}

/** Big junctions have traffic lights. */
export const hasSignals = (j: Junction): boolean =>
  j.arms.length >= 4 && j.arms.filter((a) => a.edge.kind.marked && a.edge.kind.pavement > 0).length >= 3;

function paintJunction(kit: Kit, j: Junction, roads: RoadGraph): void {
  const [x, z] = j.at;
  kit.begin(x, z);
  const best = [...j.arms].sort((a, b) => b.edge.kind.width - a.edge.kind.width)[0];
  if (!best) return;
  const style: FaceStyle = { color: best.edge.kind.color, surface: best.edge.kind.surface };
  const flat = (p: Pair, y = LIFT): Vec3 => ({ x: p[0], y, z: p[1] });
  const corners = roads.corners(j);
  const outline = corners.flatMap((c) => c.kerb);
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length] as Pair;
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) kit.m.face([flat([x, z]), flat(p), flat(q)], style);
  });
  corners.forEach(({ kerb, back }, i) => {
    const a = j.arms[i], b = j.arms[(i + 1) % j.arms.length];
    if (!a || !b || a.edge.kind.pavement + b.edge.kind.pavement === 0) return;
    for (let k = 1; k < kerb.length; k++) {
      const [k0, k1, b0, b1] = [kerb[k - 1], kerb[k], back[k - 1], back[k]] as [Pair, Pair, Pair, Pair];
      pavement(kit, [flat(k1, 0), flat(k0, 0)], [flat(b1, 0), flat(b0, 0)]);
    }
  });

  for (const arm of j.arms) {
    const { edge, atStart } = arm;
    if (!hasCrossing(roads, j.id, edge)) continue;
    const half = edge.kind.width / 2, paint: FaceStyle = { color: '#dedbc4', surface: 'paint' };
    const at = (out: number, left: number): Vec3 => {
      const p = pointAt(edge.points, atStart ? edge.start + out : edge.end - out);
      return offset(p, atStart ? left : -left, LIFT + PAINT);
    };
    const patch = (o0: number, o1: number, l0: number, l1: number): void => kit.m.face([at(o0, l0), at(o1, l0), at(o1, l1), at(o0, l1)], paint);
    for (let l = -half + 0.6; l + 0.55 < half - 0.4; l += 1.1) patch(0.4, 2.8, l, l + 0.55);
    // Traffic keeps left, so vehicles arriving at the junction are on its right-hand side as seen from the middle.
    patch(3.5, 3.85, -half + 0.45, -0.15);
  }
}

/** One raised slab. `kerb` and `back` run in the same direction, with the back to the left. */
function pavement(kit: Kit, kerb: readonly [Vec3, Vec3], back: readonly [Vec3, Vec3]): void {
  const up = (p: Vec3): Vec3 => ({ x: p.x, y: p.y + KERB, z: p.z });
  const [a, b] = kerb, [d, c] = back;
  const area = Math.abs((b.x - a.x) * (d.z - a.z) - (b.z - a.z) * (d.x - a.x)) + Math.abs((c.x - b.x) * (d.z - c.z) - (c.z - b.z) * (d.x - c.x));
  if (area < 0.02) return;
  kit.m.face([up(a), up(b), up(c), up(d)], PAVING);
  const inset = 0.28, towards = (p: Vec3, q: Vec3): Vec3 => {
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, t = Math.min(1, inset / l);
    return { x: p.x + (q.x - p.x) * t, y: p.y + KERB + 0.006, z: p.z + (q.z - p.z) * t };
  };
  const lip = (p: Vec3): Vec3 => ({ x: p.x, y: p.y + KERB + 0.006, z: p.z });
  const stones = look ? Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / STONE)) : 1, mix = (p: Vec3, q: Vec3, t: number): Vec3 => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
  const ends = [towards(a, d), towards(b, c)] as const, turn = Math.floor((a.x + a.z) / STONE);
  for (let i = 0; i < stones; i++) {
    const t = i / stones, u = (i + 1) / stones, p = mix(a, b, t), q = mix(a, b, u), stone: FaceStyle = look ? { ...KERBSTONE, color: look.kerb[(turn + i) & 1] as string } : KERBSTONE;
    kit.m.face([lip(p), lip(q), mix(...ends, u), mix(...ends, t)], stone);
    kit.m.face([q, p, up(p), up(q)], stone);
  }
  kit.m.face([d, c, up(c), up(d)], KERBSTONE);
  const base = (p: Vec3): Vec3 => ({ x: p.x, y: p.y - 0.3, z: p.z });
  kit.physics.addHull([a, b, c, d].flatMap((p) => [up(p), base(p)]));
}

/** Bridge deck or ramp, with walls down to the ground, parapets and piers. */
function deck(kit: Kit, a: PathPoint, b: PathPoint, half: number): void {
  const { physics, m } = kit;
  const overLand = Math.min(a.y, b.y) < 1.9;
  const floor = (p: PathPoint): number => (overLand ? -0.2 : p.y - DECK_DEPTH);
  const drop = (p: PathPoint, left: number, y: number): Vec3 => ({ ...offset(p, left), y });
  physics.addHull([a, b].flatMap((p) => [-half, half].flatMap((l) => [offset(p, l), drop(p, l, p.y - DECK_DEPTH)])));
  const stone: FaceStyle = { color: '#a58f78', surface: 'brick' }, cap: FaceStyle = { color: '#d8ccb0', surface: 'kerb' };
  const thick = 0.35, high = 0.95;
  for (const side of [-1, 1]) {
    const out = side * half, inn = side * (half - thick), t = high;
    const wall = (l: number, faceOut: boolean, low: (p: PathPoint) => number): void => {
      const pts = [drop(a, l, low(a)), drop(b, l, low(b)), offset(b, l, t), offset(a, l, t)];
      // The driver's right-hand side reads a to b from outside; the left reads b to a.
      m.face((side < 0) === faceOut ? pts : pts.reverse(), stone);
    };
    wall(out, true, floor);
    wall(inn, false, (p) => p.y);
    const [r, l] = [Math.min(out, inn), Math.max(out, inn)];
    m.face([offset(a, r, t), offset(b, r, t), offset(b, l, t), offset(a, l, t)], cap);
    physics.addHull([a, b].flatMap((p) => [out, inn].flatMap((w) => [offset(p, w, t), offset(p, w, 0)])));
  }
  if (!overLand && Math.floor(a.s / 15) !== Math.floor(b.s / 15)) {
    for (const l of [-half + 1.6, half - 1.6]) {
      const p = offset(b, l), top = b.y - DECK_DEPTH;
      m.cylinder({ x: p.x, y: -3.2, z: p.z }, 0.9, 0.9, 3.2 + top, 8, { color: '#8f8470', surface: 'brick' });
      physics.addCylinder({ x: p.x, y: (top - 3.2) / 2, z: p.z }, (top + 3.2) / 2, 0.9);
    }
  }
}
