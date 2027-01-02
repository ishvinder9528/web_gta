import traffic from '../data/traffic.json';
import { hasCrossing } from '../world/town/RoadPainter';
import { offset, slice, type Junction, type RoadEdge, type RoadGraph } from '../world/town/RoadGraph';
import { Path, type Spot } from './Path';

export interface RoadRule {
  /** Metres per second. */
  speed: number;
  /** How readily drivers choose it. */
  weight: number;
  /** Too tight for long vehicles. */
  narrow: boolean;
  /** Middle of each lane, as a share of the road's width from its centre. Lanes leave people room at the side. */
  offset: number;
}

/** One side of a road, in its direction of travel. Traffic keeps left. */
export interface Lane {
  kind: 'lane';
  id: number;
  edge: RoadEdge;
  rule: RoadRule;
  path: Path;
  speed: number;
  /** Where drivers stop for the junction ahead. */
  stop: number;
  /** Length taken by the crossing at the start, which must stay clear. */
  clear: number;
  /** The junction it leads to, and which of its arms it arrives by. */
  junction: Junction;
  arm: number;
  exits: Connector[];
  /** No place for long vehicles: too tight itself, or every way on from it is. */
  tight: boolean;
}

/** A turn through a junction, joining the end of one lane to the start of another. */
export interface Connector {
  kind: 'connector';
  id: number;
  from: Lane;
  to: Lane;
  junction: Junction;
  path: Path;
  speed: number;
  /** Turns that may not be used at the same time as this one. */
  conflicts: Set<Connector>;
}

export type Segment = Lane | Connector;

const RULES: Record<string, RoadRule> = traffic.roads;
/** Two turns closer than this at any point cannot be driven at once. */
const CLASH = 2.5;
const CROSSING_STOP = 4.4;
const CELL = 24;

/** Everything traffic needs to know about the roads: directed lanes, curved turns, and which turns clash. */
export class LaneGraph {
  readonly lanes: Lane[] = [];
  readonly connectors: Connector[] = [];
  /** Roads nobody may start along at the moment. */
  readonly closed = new Set<RoadEdge>();
  private readonly cells = new Map<string, { lane: Lane; s: number; x: number; z: number }[]>();

  constructor(readonly roads: RoadGraph) {
    for (const edge of roads.edges) for (const forward of [true, false]) this.addLane(edge, forward);
    const leaving = new Map<Junction, Lane[]>();
    for (const lane of this.lanes) {
      const start = this.junctionOf(this.origin(lane));
      leaving.set(start, [...(leaving.get(start) ?? []), lane]);
    }
    for (const from of this.lanes) {
      const ways = (leaving.get(from.junction) ?? []).filter((to) => to.edge !== from.edge);
      from.exits = ways.map((to) => this.connect(from, to));
    }
    for (let more = true; more;) {
      more = false;
      for (const lane of this.lanes) if (!lane.tight && lane.exits.length > 0 && lane.exits.every((e) => e.to.tight)) lane.tight = more = true;
    }
    for (const j of roads.junctions) {
      const here = this.connectors.filter((c) => c.junction === j);
      here.forEach((a, i) => {
        for (const b of here.slice(i + 1)) if (clash(a, b)) {
          a.conflicts.add(b);
          b.conflicts.add(a);
        }
      });
    }
    this.fillCells();
  }

  /** Places along lanes, a few metres apart, within `reach` of a point. */
  spotsNear(x: number, z: number, reach: number): { lane: Lane; s: number; x: number; z: number }[] {
    const found: { lane: Lane; s: number; x: number; z: number }[] = [], cell = (v: number): number => Math.floor(v / CELL);
    for (let i = cell(x - reach); i <= cell(x + reach); i++) for (let j = cell(z - reach); j <= cell(z + reach); j++) {
      for (const s of this.cells.get(`${i},${j}`) ?? []) if (Math.hypot(s.x - x, s.z - z) <= reach) found.push(s);
    }
    return found;
  }

  /** Quickest way from one lane to any of several others, both ends included. Null when there is none. */
  wayTo(from: Lane, goals: ReadonlySet<Lane>): Segment[] | null {
    const cost = new Map<Lane, number>([[from, 0]]), back = new Map<Lane, Connector>(), open = new Set<Lane>([from]);
    while (open.size > 0) {
      let here: Lane = from, least = Infinity;
      for (const lane of open) {
        const c = cost.get(lane) as number;
        if (c < least) [here, least] = [lane, c];
      }
      open.delete(here);
      if (goals.has(here)) {
        const way: Segment[] = [here];
        for (let c = back.get(here); c; c = back.get(c.from)) way.unshift(c.from, c);
        return way;
      }
      for (const exit of here.exits) {
        const total = least + exit.path.length + exit.to.path.length;
        if (this.closed.has(exit.to.edge) || total >= (cost.get(exit.to) ?? Infinity)) continue;
        cost.set(exit.to, total);
        back.set(exit.to, exit);
        open.add(exit.to);
      }
    }
    return null;
  }

  private junctionOf(id: string): Junction {
    const j = this.roads.junctions.find((n) => n.id === id);
    if (!j) throw new Error(`Unknown junction "${id}"`);
    return j;
  }

  private origin(lane: Lane): string {
    const { from, to } = lane.edge.data;
    return lane.junction.id === to ? from : to;
  }

  private addLane(edge: RoadEdge, forward: boolean): void {
    const { kind, data } = edge, rule = RULES[data.kind];
    if (!rule) throw new Error(`No traffic rule for road kind "${data.kind}"`);
    const run = slice(edge.points, edge.start, edge.end), left = kind.width * rule.offset;
    const path = new Path(forward ? run.map((p) => offset(p, left)) : run.reverse().map((p) => offset(p, -left)));
    const end = forward ? data.to : data.from, start = forward ? data.from : data.to, junction = this.junctionOf(end);
    this.lanes.push({
      kind: 'lane', id: this.lanes.length, edge, rule, path, speed: rule.speed, junction,
      stop: path.length - (hasCrossing(this.roads, end, edge) ? CROSSING_STOP : 0.7),
      clear: hasCrossing(this.roads, start, edge) ? CROSSING_STOP : 0,
      arm: junction.arms.findIndex((a) => a.edge === edge && a.atStart !== forward),
      exits: [],
      tight: rule.narrow,
    });
  }

  private connect(from: Lane, to: Lane): Connector {
    const a = from.path.at(from.path.length, spot()), b = to.path.at(0, spot());
    const path = new Path(curve(a, b), 0.8);
    let tightest = 0;
    for (let s = 0; s <= path.length; s += 0.8) tightest = Math.max(tightest, Math.abs(path.bend(s)));
    const limit = Math.sqrt((traffic.driver.corneringG * 9.81) / Math.max(tightest, 0.002));
    const c: Connector = {
      kind: 'connector', id: this.connectors.length, from, to, junction: from.junction, path,
      speed: Math.max(2.6, Math.min(limit, from.speed, to.speed)), conflicts: new Set(),
    };
    this.connectors.push(c);
    return c;
  }

  private fillCells(): void {
    const p = spot();
    for (const lane of this.lanes) for (let s = 6; s < lane.stop - 6; s += 6) {
      lane.path.at(s, p);
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
      let cell = this.cells.get(key);
      if (!cell) this.cells.set(key, (cell = []));
      cell.push({ lane, s, x: p.x, z: p.z });
    }
  }
}

export const spot = (): Spot => ({ x: 0, y: 0, z: 0, tx: 0, tz: 1 });

/** Smooth turn that leaves one lane and joins the other in their own directions. */
function curve(a: Spot, b: Spot): Spot[] {
  const sin = a.tx * b.tz - a.tz * b.tx, d = Math.hypot(b.x - a.x, b.z - a.z);
  // Where the two lanes would meet, when they do; otherwise an S-bend.
  const t = Math.abs(sin) > 0.05 ? ((b.x - a.x) * b.tz - (b.z - a.z) * b.tx) / sin : -1;
  const u = Math.abs(sin) > 0.05 ? ((b.x - a.x) * a.tz - (b.z - a.z) * a.tx) / sin : 1;
  const meets = t > 0.1 && u < -0.1;
  // These handle lengths turn a corner into something very close to an arc.
  const ha = meets ? t * 0.6 : d * 0.4, hb = meets ? -u * 0.6 : d * 0.4;
  return Array.from({ length: 25 }, (_, i) => {
    const k = i / 24, v = 1 - k, w = [v * v * v, 3 * v * v * k, 3 * v * k * k, k * k * k] as const;
    const mix = (p: number, q: number, r: number, s: number): number => w[0] * p + w[1] * q + w[2] * r + w[3] * s;
    return {
      x: mix(a.x, a.x + a.tx * ha, b.x - b.tx * hb, b.x), y: a.y + (b.y - a.y) * k,
      z: mix(a.z, a.z + a.tz * ha, b.z - b.tz * hb, b.z), tx: 0, tz: 1,
    };
  });
}

function clash(a: Connector, b: Connector): boolean {
  if (a.from === b.from) return false;
  if (a.to === b.to) return true;
  const p = spot(), q = spot();
  for (let s = 0; s <= a.path.length; s += 0.8) {
    a.path.at(s, p);
    for (let t = 0; t <= b.path.length; t += 0.8) {
      b.path.at(t, q);
      if (Math.hypot(p.x - q.x, p.z - q.z) < CLASH) return true;
    }
  }
  return false;
}
