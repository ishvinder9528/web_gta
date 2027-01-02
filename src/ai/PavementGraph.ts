import { doorAt } from '../world/Kit';
import { USE, type GroundMap } from '../world/town/GroundMap';
import type { TownPlan } from '../world/town/PlotPlanner';
import { DECK, type FootBridge } from '../world/town/FootBridge';
import { hasCrossing } from '../world/town/RoadPainter';
import { offset, pointAt, type Junction, type RoadEdge, type RoadGraph } from '../world/town/RoadGraph';

export interface Link {
  to: Stop;
  length: number;
  /** `cross` is a painted crossing, `mouth` the open end of a lane, `door` a step up to a building. */
  kind: 'walk' | 'cross' | 'mouth' | 'door';
  /** For `cross` and `mouth`: the arm of the junction whose traffic has to be watched. */
  junction?: Junction;
  arm?: number;
}

/** A place people walk between. */
export interface Stop {
  id: number;
  x: number;
  y: number;
  z: number;
  links: Link[];
  /** A doorway people come out of and go into. */
  door: boolean;
}

/** Dry places under a shop's awning. */
export interface Shelter {
  stop: Stop;
  x: number;
  z: number;
}

const KERB = 0.16, ROAD = 0.03;
const CELL = 16;
const STRIDE = 7;
/** Middle of a painted crossing, from the end of the road. */
const CROSSING_AT = 1.6;
/** How far from the edge of a road without a pavement people keep. */
const VERGE = 1.1;

/** Pavements, crossings and doorways, joined up so people can walk anywhere in town. */
export class PavementGraph {
  readonly stops: Stop[] = [];
  readonly shelters: Shelter[] = [];
  private readonly cells = new Map<string, Stop[]>();

  constructor(private readonly roads: RoadGraph, private readonly map: GroundMap, plan: TownPlan, private readonly bridges: readonly FootBridge[] = []) {
    // The ends of both sides of every road, by junction and arm.
    const ends = new Map<Junction, { left: Stop; right: Stop }[]>(roads.junctions.map((j) => [j, []]));
    for (const edge of roads.edges) this.addSides(edge, ends);
    for (const j of roads.junctions) this.joinCorners(j, ends.get(j) ?? []);
    for (const { building: b, shopfront } of plan.plots) {
      if (!shopfront || b.door === 'none') continue;
      const door = this.beside(doorAt(b), b.max[1] + 0.4, true);
      if (door && b.awning) for (const share of [0.12, 0.5]) {
        this.shelters.push({ stop: door, x: b.min[0] + (b.max[0] - b.min[0]) * share, z: b.max[1] + 0.8 });
      }
    }
    for (const b of bridges) this.addBridge(b);
    this.dropLoose();
  }

  /** Keeps only what can be walked to from the largest part of the town. */
  private dropLoose(): void {
    let best = new Set<Stop>();
    const seen = new Set<Stop>();
    for (const start of this.stops) {
      if (seen.has(start)) continue;
      const part = new Set([start]), open = [start];
      for (let at = open.pop(); at; at = open.pop()) for (const { to } of at.links) if (!part.has(to)) {
        part.add(to);
        open.push(to);
      }
      for (const s of part) seen.add(s);
      if (part.size > best.size) best = part;
    }
    this.stops.splice(0, this.stops.length, ...best);
    for (const [key, cell] of this.cells) this.cells.set(key, cell.filter((s) => best.has(s)));
  }

  near(x: number, z: number, reach: number): Stop[] {
    const found: Stop[] = [], cell = (v: number): number => Math.floor(v / CELL);
    for (let i = cell(x - reach); i <= cell(x + reach); i++) for (let j = cell(z - reach); j <= cell(z + reach); j++) {
      for (const s of this.cells.get(`${i},${j}`) ?? []) if (Math.hypot(s.x - x, s.z - z) <= reach) found.push(s);
    }
    return found;
  }

  nearest(x: number, z: number): Stop | null {
    for (const reach of [10, 30, 80]) {
      const list = this.near(x, z, reach).filter((s) => !s.door);
      if (list.length > 0) return list.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) <= Math.hypot(b.x - x, b.z - z) ? a : b));
    }
    return null;
  }

  /** Height of the ground, on a road or a pavement. `deck` is the height of the bridge, if on one. */
  heightAt(x: number, z: number, deck: number): number {
    const up = deck > DECK - 1;
    for (const b of this.bridges) {
      if (Math.abs(b.at[0] - x) > 20 || Math.abs(b.at[1] - z) > 20) continue;
      const high = b.heightAt(x, z, up);
      if (high) return Math.max(ROAD, high);
    }
    if (up) deck = 0;
    return deck + (this.map.useAt(x, z) === USE.pavement ? KERB : ROAD);
  }

  paved(x: number, z: number): boolean {
    return this.map.useAt(x, z) === USE.pavement;
  }

  /** Whether someone could stand there: dry, and not inside a building. */
  open(x: number, z: number): boolean {
    const use = this.map.useAt(x, z);
    return use >= USE.pavement || (use !== USE.built && this.map.isLand(x, z));
  }

  /** Quickest walk between two stops, both included. Null when it is too far or cut off. */
  route(from: Stop, to: Stop, budget = 900): { stop: Stop; link: Link | null }[] | null {
    const cost = new Map([[from, 0]]), back = new Map<Stop, { stop: Stop; link: Link }>(), done = new Set<Stop>();
    const open: { stop: Stop; score: number }[] = [{ stop: from, score: 0 }];
    while (open.length > 0 && budget-- > 0) {
      let least = 0;
      for (let i = 1; i < open.length; i++) if ((open[i] as { score: number }).score < (open[least] as { score: number }).score) least = i;
      const { stop: here } = open.splice(least, 1)[0] as { stop: Stop };
      if (here === to) {
        const path: { stop: Stop; link: Link | null }[] = [];
        for (let at: Stop | undefined = to; at; at = back.get(at)?.stop) path.unshift({ stop: at, link: back.get(at)?.link ?? null });
        return path;
      }
      if (done.has(here)) continue;
      done.add(here);
      for (const link of here.links) {
        if (link.to.door && link.to !== to) continue;
        const total = (cost.get(here) as number) + link.length + (link.kind === 'cross' ? 8 : link.kind === 'mouth' ? 2 : 0);
        if (total >= (cost.get(link.to) ?? Infinity)) continue;
        cost.set(link.to, total);
        back.set(link.to, { stop: here, link });
        open.push({ stop: link.to, score: total + Math.hypot(link.to.x - to.x, link.to.z - to.z) });
      }
    }
    return null;
  }

  /** Over a foot over bridge and down the other side. Its stops are not among those found by `near`, which knows nothing of height. */
  private addBridge(b: FootBridge): void {
    const way = b.way.map(({ x, y, z }): Stop => ({ id: this.stops.length + 1e5, x, y, z, links: [], door: false }));
    const ends = [way[0], way[3]].map((s) => (s ? this.nearest(s.x, s.z) : null));
    way.forEach((s, i) => {
      s.id = this.stops.length;
      this.stops.push(s);
      const before = way[i - 1];
      if (before) this.join(before, s);
      // It is further than it looks, but safer, and some people think of their mothers.
      for (const l of s.links) l.length *= 0.45;
      for (const l of before?.links ?? []) if (l.to === s) l.length *= 0.45;
    });
    [way[0], way[3]].forEach((s, i) => {
      const end = ends[i];
      if (s && end) this.join(s, end);
    });
  }

  private add(x: number, y: number, z: number, door = false): Stop {
    const stop: Stop = { id: this.stops.length, x, y, z, links: [], door };
    this.stops.push(stop);
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = []));
    cell.push(stop);
    return stop;
  }

  private join(a: Stop, b: Stop, kind: Link['kind'] = 'walk', junction?: Junction, arm?: number): void {
    const length = Math.hypot(a.x - b.x, a.z - b.z), more = junction && arm !== undefined ? { junction, arm } : {};
    a.links.push({ to: b, length, kind, ...more });
    b.links.push({ to: a, length, kind, ...more });
  }

  /** Where people walk along a road: the middle of the pavement, clear of the lamps, the verge of a causeway, or the very edge of a lane. */
  private lineOf(edge: RoadEdge): number {
    if (edge.data.kind === 'causeway') return edge.kind.width / 2 + VERGE;
    return edge.kind.pavement > 0 ? edge.kind.width / 2 + edge.kind.pavement * 0.6 : edge.kind.width / 2 - 0.15;
  }

  private addSides(edge: RoadEdge, ends: Map<Junction, { left: Stop; right: Stop }[]>): void {
    const { kind, data } = edge, line = this.lineOf(edge), up = kind.pavement > 0 ? KERB : ROAD;
    const find = (id: string): { j: Junction; arm: number } => {
      const j = this.roads.junctions.find((n) => n.id === id) as Junction;
      return { j, arm: j.arms.findIndex((a) => a.edge === edge && a.atStart === (id === data.from)) };
    };
    const first = find(data.from), last = find(data.to);
    const crossA = hasCrossing(this.roads, data.from, edge), crossB = hasCrossing(this.roads, data.to, edge);
    const at = [edge.start];
    if (crossA) at.push(edge.start + CROSSING_AT);
    const end = edge.end - (crossB ? CROSSING_AT : 0);
    for (let s = at[at.length - 1] as number; ;) {
      const a = pointAt(edge.points, s), b = pointAt(edge.points, Math.min(edge.end, s + STRIDE));
      s += Math.abs(a.tx * b.tz - a.tz * b.tx) > 0.01 ? 2.2 : STRIDE;
      if (s > end - 1.5) break;
      at.push(s);
    }
    at.push(end);
    if (crossB) at.push(edge.end);
    const sides = [1, -1].map((side) => at.map((s) => {
      const p = pointAt(edge.points, s), o = offset(p, side * line);
      return this.add(o.x, p.y + up, o.z);
    })) as [Stop[], Stop[]];
    for (const side of sides) side.forEach((stop, i) => { if (i > 0) this.join(side[i - 1] as Stop, stop); });
    const [left, right] = sides, n = at.length - 1;
    if (crossA) this.join(left[1] as Stop, right[1] as Stop, 'cross', first.j, first.arm);
    if (crossB) this.join(left[n - 1] as Stop, right[n - 1] as Stop, 'cross', last.j, last.arm);
    if (kind.pavement === 0) {
      this.join(left[0] as Stop, right[0] as Stop, 'mouth', first.j, first.arm);
      this.join(left[n] as Stop, right[n] as Stop, 'mouth', last.j, last.arm);
    }
    // As seen from each junction, looking out along the road.
    (ends.get(first.j) as { left: Stop; right: Stop }[])[first.arm] = { left: left[0] as Stop, right: right[0] as Stop };
    (ends.get(last.j) as { left: Stop; right: Stop }[])[last.arm] = { left: right[n] as Stop, right: left[n] as Stop };
  }

  private joinCorners(j: Junction, ends: { left: Stop; right: Stop }[]): void {
    this.roads.corners(j).forEach(({ kerb, back }, i) => {
      const a = j.arms[i], b = j.arms[(i + 1) % j.arms.length], from = ends[i]?.left, to = ends[(i + 1) % j.arms.length]?.right;
      if (!a || !b || !from || !to || a === b) return;
      const share = (arm: typeof a): number => (arm.edge.kind.pavement > 0 ? 0.6 : 0);
      const paved = a.edge.kind.pavement + b.edge.kind.pavement > 0;
      let before = from;
      for (const k of kerb.length > 4 ? [2, 4] : []) {
        const [kx, kz] = kerb[k] as [number, number], [bx, bz] = back[k] as [number, number], t = k / (kerb.length - 1);
        const f = share(a) * (1 - t) + share(b) * t, stop = this.add(kx + (bx - kx) * f, paved ? KERB : ROAD, kz + (bz - kz) * f);
        this.join(before, stop);
        before = stop;
      }
      this.join(before, to);
    });
  }

  /** Adds a stop off to the side and joins it to the pavement next to it. */
  private beside(x: number, z: number, door: boolean): Stop | null {
    const close = this.near(x, z, STRIDE + 1).filter((s) => !s.door && Math.abs(s.z - z) < 4)
      .sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z)).slice(0, 2);
    if (close.length === 0) return null;
    const stop = this.add(x, (close[0] as Stop).y, z, door);
    for (const s of close) this.join(stop, s, 'door');
    return stop;
  }
}
