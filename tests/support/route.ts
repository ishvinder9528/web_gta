import { clamp } from '../../src/core/math';
import { offset, slice, type RoadEdge, type RoadGraph } from '../../src/world/town/RoadGraph';
import type { Followable } from './driving';

export interface Route extends Followable {
  points: { x: number; z: number; tx: number; tz: number; s: number; bend: number }[];
  length: number;
}

/** Shortest list of junctions between two. */
export function shortest(roads: RoadGraph, from: string, to: string): string[] {
  const cost = new Map([[from, 0]]), back = new Map<string, string>(), open = new Set([from]);
  while (open.size > 0) {
    const here = [...open].reduce((a, b) => ((cost.get(a) as number) <= (cost.get(b) as number) ? a : b));
    if (here === to) break;
    open.delete(here);
    for (const e of roads.edges) {
      const next = e.data.from === here ? e.data.to : e.data.to === here ? e.data.from : null;
      const total = (cost.get(here) as number) + e.length;
      if (!next || total >= (cost.get(next) ?? Infinity)) continue;
      cost.set(next, total);
      back.set(next, here);
      open.add(next);
    }
  }
  const path = [to];
  while (path[0] !== from) {
    const previous = back.get(path[0] as string);
    if (!previous) throw new Error(`No way from ${from} to ${to}`);
    path.unshift(previous);
  }
  return path;
}

/** Evenly spaced path through a list of points. */
export function pathThrough(raw: { x: number; z: number }[]): Route {
  const points: Route['points'] = [];
  let walked = 0, next = 0;
  raw.forEach((a, i) => {
    const b = raw[i + 1];
    if (!b) return;
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    while (d > 0 && next <= walked + d) {
      const t = (next - walked) / d;
      points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / d, tz: (b.z - a.z) / d, s: next, bend: 0 });
      next += 1;
    }
    walked += d;
  });
  const at = (i: number): Route['points'][number] => points[clamp(i, 0, points.length - 1)] as Route['points'][number];
  points.forEach((p, i) => {
    const a = at(i - 2), b = at(i + 2);
    p.bend = Math.asin(clamp(a.tz * b.tx - a.tx * b.tz, -1, 1)) / 4;
  });
  let near = 0;
  return {
    points, length: points.length - 1,
    along: (s) => at(Math.round(s)),
    // Looks only a little way on from the last answer, so routes may cross themselves.
    locate(x, z) {
      let best = near, least = Infinity;
      for (let i = Math.max(0, near - 5); i < Math.min(points.length, near + 40); i++) {
        const d = Math.hypot(at(i).x - x, at(i).z - z);
        if (d < least) [least, best] = [d, i];
      }
      near = best;
      const p = at(best);
      return { s: p.s, offset: (x - p.x) * p.tz - (z - p.z) * p.tx };
    },
  };
}

/** Left-hand lane through a list of junctions, with rounded turns. */
export function laneRoute(roads: RoadGraph, junctions: string[]): Route {
  const raw: { x: number; z: number }[] = [];
  for (let i = 1; i < junctions.length; i++) {
    const a = junctions[i - 1], b = junctions[i];
    const edge = roads.edges.find((e) => (e.data.from === a && e.data.to === b) || (e.data.from === b && e.data.to === a)) as RoadEdge;
    const run = slice(edge.points, edge.start, edge.end), left = edge.kind.width / 4;
    const lane = edge.data.from === a
      ? run.map((p) => ({ ...offset(p, left), tx: p.tx, tz: p.tz }))
      : run.reverse().map((p) => ({ ...offset(p, -left), tx: -p.tx, tz: -p.tz }));
    const first = lane[0] as (typeof lane)[number], last = raw[raw.length - 1] as (typeof lane)[number] | undefined;
    if (last) {
      const sin = last.tz * first.tx - last.tx * first.tz;
      if (Math.abs(sin) > 0.05) {
        const t = ((first.x - last.x) * -first.tz + (first.z - last.z) * first.tx) / sin * -1;
        const mid = { x: last.x + last.tx * t, z: last.z + last.tz * t };
        for (let k = 1; k < 8; k++) {
          const u = k / 8, v = 1 - u;
          raw.push({ x: v * v * last.x + 2 * v * u * mid.x + u * u * first.x, z: v * v * last.z + 2 * v * u * mid.z + u * u * first.z });
        }
      }
    }
    raw.push(...lane);
  }
  return pathThrough(raw);
}
