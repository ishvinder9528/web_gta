import type { Vec3 } from '../../core/math';
import type { Surface } from '../../render/shaders/common';
import type { Pair } from '../Kit';

export interface RoadKind {
  width: number;
  /** Width of the raised pavement on each side; 0 for none. */
  pavement: number;
  surface: Surface;
  color: string;
  /** Edge lines, centre dashes, stop lines and crossings. */
  marked: boolean;
  /** Main roads must stay visible to the camera, so buildings may not hide them. */
  open: boolean;
  /** Distance between street lamps; 0 for none. */
  lamps: number;
}

export interface EdgeData {
  id: string;
  name: string;
  kind: string;
  from: string;
  to: string;
  /** Corners on the way: x, z and radius. */
  via?: [number, number, number][];
  /** A hump along x, from the start of one ramp to the end of the other. */
  bridge?: { from: number; to: number; ramp: number; height: number };
}

export interface RoadData {
  kinds: Record<string, RoadKind>;
  nodes: Record<string, Pair>;
  edges: EdgeData[];
}

export interface PathPoint {
  x: number;
  y: number;
  z: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
  /** Distance from the start. */
  s: number;
}

export interface RoadEdge {
  data: EdgeData;
  kind: RoadKind;
  points: PathPoint[];
  length: number;
  /** Where the road proper starts and ends; beyond these the junctions take over. */
  start: number;
  end: number;
}

/** One road as seen from a junction. `x, z` points away from the junction. */
export interface Arm {
  edge: RoadEdge;
  atStart: boolean;
  x: number;
  z: number;
  heading: number;
  trim: number;
}

export interface Junction {
  id: string;
  at: Pair;
  /** In order of rising heading. */
  arms: Arm[];
}

/** A run between two neighbouring arms: the kerb line and the back of the pavement. */
export interface Corner {
  kerb: Pair[];
  back: Pair[];
}

const ARC_STEP = 1.6;
const STRAIGHT_STEP = 24;
const RAMP_STEP = 3;

/** Line through rounded corners, with exact directions at every point. */
export function roundedPath(points: readonly [number, number, number][]): PathPoint[] {
  const out: PathPoint[] = [];
  const push = (x: number, z: number, tx: number, tz: number): void => {
    const last = out[out.length - 1];
    const step = last ? Math.hypot(x - last.x, z - last.z) : 0;
    if (last && step < 1e-6) return;
    out.push({ x, y: 0, z, tx, tz, s: last ? last.s + step : 0 });
  };
  const straight = (x: number, z: number, tx: number, tz: number): void => {
    const last = out[out.length - 1];
    if (last) {
      const d = Math.hypot(x - last.x, z - last.z), n = Math.ceil(d / STRAIGHT_STEP), { x: x0, z: z0 } = last;
      for (let i = 1; i < n; i++) push(x0 + ((x - x0) * i) / n, z0 + ((z - z0) * i) / n, tx, tz);
    }
    push(x, z, tx, tz);
  };
  const direction = (i: number): Pair => {
    const [ax, az] = points[i] as [number, number, number], [bx, bz] = points[i + 1] as [number, number, number];
    const d = Math.hypot(bx - ax, bz - az);
    return [(bx - ax) / d, (bz - az) / d];
  };
  points.forEach(([x, z, r], i) => {
    if (i === 0 || i === points.length - 1) {
      const [tx, tz] = direction(i === 0 ? 0 : i - 1);
      straight(x, z, tx, tz);
      return;
    }
    const [ax, az] = direction(i - 1), [bx, bz] = direction(i);
    const turn = Math.atan2(az * bx - ax * bz, ax * bx + az * bz);
    const back = r * Math.tan(Math.abs(turn) / 2);
    straight(x - ax * back, z - az * back, ax, az);
    const n = Math.max(2, Math.ceil((r * Math.abs(turn)) / ARC_STEP)), side = Math.sign(turn);
    // Centre of the arc, on the inside of the turn.
    const cx = x - ax * back + side * az * r, cz = z - az * back - side * ax * r;
    const from = Math.atan2(ax, az);
    for (let k = 1; k <= n; k++) {
      const h = from + (turn * k) / n, tx = Math.sin(h), tz = Math.cos(h);
      push(cx - side * tz * r, cz + side * tx * r, tx, tz);
    }
  });
  return out;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

function withBridge(points: PathPoint[], b: NonNullable<EdgeData['bridge']>): PathPoint[] {
  const height = (x: number): number => b.height * smooth(Math.min(1, Math.max(0, Math.min(x - b.from, b.to - x) / b.ramp)));
  const out: PathPoint[] = [];
  points.forEach((p, i) => {
    out.push({ ...p, y: height(p.x) });
    const q = points[i + 1];
    if (!q || Math.max(p.x, q.x) <= b.from || Math.min(p.x, q.x) >= b.to) return;
    const n = Math.ceil(Math.abs(q.x - p.x) / RAMP_STEP);
    for (let k = 1; k < n; k++) {
      const t = k / n, x = p.x + (q.x - p.x) * t;
      out.push({ x, y: height(x), z: p.z + (q.z - p.z) * t, tx: p.tx, tz: p.tz, s: p.s + (q.s - p.s) * t });
    }
  });
  return out;
}

/** Roads and junctions worked out from data. Traffic and routes will use the same graph. */
export class RoadGraph {
  readonly edges: RoadEdge[];
  readonly junctions: Junction[];

  constructor(data: RoadData) {
    const node = (id: string): Pair => {
      const n = data.nodes[id];
      if (!n) throw new Error(`Unknown road node "${id}"`);
      return n;
    };
    this.edges = data.edges.map((d) => {
      const kind = data.kinds[d.kind];
      if (!kind) throw new Error(`Unknown road kind "${d.kind}"`);
      const flat = roundedPath([[...node(d.from), 0], ...(d.via ?? []), [...node(d.to), 0]]);
      const points = d.bridge ? withBridge(flat, d.bridge) : flat;
      const length = (points[points.length - 1] as PathPoint).s;
      return { data: d, kind, points, length, start: 0, end: length };
    });
    this.junctions = Object.entries(data.nodes).map(([id, at]) => {
      const arms: Arm[] = [];
      for (const edge of this.edges) {
        const a = edge.points[0] as PathPoint, b = edge.points[edge.points.length - 1] as PathPoint;
        if (edge.data.from === id) arms.push({ edge, atStart: true, x: a.tx, z: a.tz, heading: Math.atan2(a.tx, a.tz), trim: 0.5 });
        if (edge.data.to === id) arms.push({ edge, atStart: false, x: -b.tx, z: -b.tz, heading: Math.atan2(-b.tx, -b.tz), trim: 0.5 });
      }
      arms.sort((p, q) => p.heading - q.heading);
      const junction = { id, at, arms };
      this.trim(junction);
      return junction;
    });
  }

  /** Outline pieces between each arm and the next, going round with rising heading. */
  corners(j: Junction): Corner[] {
    return j.arms.map((a, i) => {
      const b = j.arms[(i + 1) % j.arms.length] as Arm;
      const run = (extraA: number, extraB: number): Pair[] => {
        const wa = a.edge.kind.width / 2 + extraA, wb = b.edge.kind.width / 2 + extraB;
        const from = mouth(a, wa), to = mouth(b, -wb);
        const t = meeting(a, b, wa, wb);
        const mid: Pair = t === null ? [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] : [j.at[0] + a.x * t + a.z * wa, j.at[1] + a.z * t - a.x * wa];
        const n = t === null ? 1 : 6;
        return Array.from({ length: n + 1 }, (_, k) => {
          const u = k / n, v = 1 - u;
          return [v * v * from[0] + 2 * v * u * mid[0] + u * u * to[0], v * v * from[1] + 2 * v * u * mid[1] + u * u * to[1]] as Pair;
        });
      };
      return { kerb: run(0, 0), back: run(a.edge.kind.pavement, b.edge.kind.pavement) };
    });
  }

  private trim(j: Junction): void {
    j.arms.forEach((a, i) => {
      const b = j.arms[(i + 1) % j.arms.length] as Arm;
      if (a === b) return;
      const radius = a.edge.kind.pavement > 0 && b.edge.kind.pavement > 0 ? 4.5 : 2.5;
      const wa = a.edge.kind.width / 2, wb = b.edge.kind.width / 2;
      const ta = meeting(a, b, wa, wb), tb = meeting(a, b, wb, wa);
      if (ta === null || tb === null) return;
      if (ta > 0) a.trim = Math.max(a.trim, ta + radius);
      if (tb > 0) b.trim = Math.max(b.trim, tb + radius);
    });
    for (const a of j.arms) {
      if (a.atStart) a.edge.start = a.trim;
      else a.edge.end = a.edge.length - a.trim;
    }
  }
}

/** Where one side of an arm's road begins, `left` metres to the left as seen from the junction. On a bend that is not straight out. */
function mouth({ edge, atStart, trim }: Arm, left: number): Pair {
  const p = offset(pointAt(edge.points, atStart ? trim : edge.length - trim), atStart ? left : -left);
  return [p.x, p.z];
}

/** How far out along the first arm its left side meets the right side of the next. Null if they run straight on. */
function meeting(a: Arm, b: Arm, wa: number, wb: number): number | null {
  const sin = a.z * b.x - a.x * b.z, cos = a.x * b.x + a.z * b.z;
  return Math.abs(sin) < 0.05 ? null : (wb + wa * cos) / sin;
}

/** Point a given distance along a road. */
export function pointAt(points: readonly PathPoint[], s: number): PathPoint {
  let i = 1;
  while (i < points.length - 1 && (points[i] as PathPoint).s < s) i++;
  const a = points[i - 1] as PathPoint, b = points[i] as PathPoint;
  const t = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))), mix = (p: number, q: number): number => p + (q - p) * t;
  const tx = mix(a.tx, b.tx), tz = mix(a.tz, b.tz), n = Math.hypot(tx, tz);
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), tx: tx / n, tz: tz / n, s };
}

/** The part of a road between two distances, with exact ends. */
export function slice(points: readonly PathPoint[], from: number, to: number): PathPoint[] {
  return [pointAt(points, from), ...points.filter((p) => p.s > from + 0.01 && p.s < to - 0.01), pointAt(points, to)];
}

/** Moves a road point `left` metres to the driver's left. */
export const offset = (p: PathPoint, left: number, up = 0): Vec3 => ({ x: p.x + p.tz * left, y: p.y + up, z: p.z - p.tx * left });
