import type { Rng } from '../../core/Rng';
import type { Ground } from '../../ai/Gatherings';
import bustle from '../../data/delhi/bustle.json';
import type { Kit, Pair, Rect } from '../Kit';
import { USE, type GroundMap } from './GroundMap';
import { roomNear } from './Metro';
import { heightLimit } from './PlotPlanner';
import { offset, pointAt, type RoadEdge, type RoadGraph } from './RoadGraph';
import type { Style } from './Shapes';

/** Where buses stop, and where people wait for them. */
export interface BusStop {
  x: number;
  z: number;
  edge: RoadEdge;
  /** For those going the way the road was drawn. */
  forward: boolean;
  wait: Pair;
}

const SHORTEST = 74, ALONG = 3.6, DEEP = 1.3;

/** A shelter on each side of the longer roads, behind the pavement. */
export function buildBusStops(kit: Kit, roads: RoadGraph, map: GroundMap): BusStop[] {
  const stops: BusStop[] = [];
  for (const edge of roads.edges) {
    const { kind, data } = edge;
    if (kind.pavement < 2.4 || edge.end - edge.start < SHORTEST || data.bridge) continue;
    for (const forward of [true, false]) {
      const middle = (edge.start + edge.end) / 2, side = forward ? 1 : -1;
      for (const d of [14, 20, 8, 26, 2]) {
        const s = middle + d * side, p = pointAt(edge.points, s), back = offset(p, side * (kind.width / 2 + kind.pavement + DEEP / 2 + 0.3)), flat = Math.abs(p.tx) > 0.999;
        if (!flat && Math.abs(p.tz) < 0.999) continue;
        const [w, l] = flat ? [ALONG, DEEP] : [DEEP, ALONG], area: Rect = { min: [back.x - w / 2, back.z - l / 2], max: [back.x + w / 2, back.z + l / 2] };
        if (!map.every(area, 0.3, (u) => u === USE.open) || heightLimit(map, area) < 2.4) continue;
        map.mark(area, USE.built);
        const out: Pair = [Math.round(p.x - back.x) ? Math.sign(p.x - back.x) * (flat ? 0 : 1) : 0, flat ? Math.sign(p.z - back.z) : 0];
        shelter(kit, area, out);
        const on = offset(p, side * kind.width * 0.25);
        stops.push({ x: on.x, z: on.z, edge, forward, wait: [back.x + out[0] * 1.15, back.z + out[1] * 1.15] });
        break;
      }
    }
  }
  return stops;
}

/** Steel, glass, a bench nobody has dried, and a list of routes. */
function shelter(kit: Kit, { min: [x0, z0], max: [x1, z1] }: Rect, [ox, oz]: Pair): void {
  kit.begin(x0, z0);
  const id = kit.occluderId(), steel: Style = { color: '#8f9aa2', id, outline: true }, green: Style = { color: '#2f8f5a', id, outline: true };
  kit.boxAt(x0, z0, x1, z1, 2.25, 0.14, { ...green, top: { color: '#3aa76a' } });
  for (const x of [x0 + 0.08, x1 - 0.2]) for (const z of [z0 + 0.08, z1 - 0.2]) kit.boxAt(x, z, x + 0.12, z + 0.12, 0, 2.25, steel);
  const pane: Style = { color: '#4f8a9a', surface: 'glass', id };
  // The glass is at the back, on whichever side that is.
  if (oz !== 0) {
    const z = oz > 0 ? z0 + 0.1 : z1 - 0.16;
    kit.boxAt(x0 + 0.2, z, x1 - 0.2, z + 0.06, 0.35, 1.6, pane);
    kit.boxAt(x0 + 0.4, z + (oz > 0 ? 0.1 : -0.4), x1 - 1.2, z + (oz > 0 ? 0.46 : -0.04), 0.4, 0.1, steel);
    kit.boxAt(x1 - 1, z - 0.03, x1 - 0.25, z + 0.1, 0.6, 1.2, { color: '#f2c22e', id, emissive: 0.35, outline: true });
  } else {
    const x = ox > 0 ? x0 + 0.1 : x1 - 0.16;
    kit.boxAt(x, z0 + 0.2, x + 0.06, z1 - 0.2, 0.35, 1.6, pane);
    kit.boxAt(x + (ox > 0 ? 0.1 : -0.4), z0 + 0.4, x + (ox > 0 ? 0.46 : -0.04), z1 - 1.2, 0.4, 0.1, steel);
    kit.boxAt(x - 0.03, z1 - 1, x + 0.1, z1 - 0.25, 0.6, 1.2, { color: '#f2c22e', id, emissive: 0.35, outline: true });
  }
  kit.solid(x0, z0, x1, z1, 2.25, 2.4, id);
  if (oz !== 0) kit.solid(x0, oz > 0 ? z0 : z1 - 0.3, x1, oz > 0 ? z0 + 0.3 : z1, 0, 2.2, id);
  else kit.solid(ox > 0 ? x0 : x1 - 0.3, z0, ox > 0 ? x0 + 0.3 : x1, z1, 0, 2.2, id);
  kit.lamps.push({ position: { x: (x0 + x1) / 2, y: 2, z: (z0 + z1) / 2 }, radius: 4, color: '#e6f0d8', from: 0.1 });
}

const WIDE = 11, LONG = 15.5;

/** Bare earth with a strip worn into it, bricks for stumps, and a rule about the balcony. */
export function buildGrounds(kit: Kit, map: GroundMap, rng: Rng): Ground[] {
  return (bustle.grounds as Pair[]).flatMap((near): Ground[] => {
    const at = roomNear(map, near, WIDE, LONG, 1, 44);
    if (!at) return [];
    const [x, z] = at, area: Rect = { min: [x - WIDE / 2, z - LONG / 2], max: [x + WIDE / 2, z + LONG / 2] };
    map.mark(area, USE.reserved);
    kit.begin(x, z);
    kit.m.slab(area.min[0] + 0.5, area.min[1] + 0.5, area.max[0] - 0.5, area.max[1] - 0.5, 0.012, { color: '#a88a5c', surface: 'earth' });
    kit.m.slab(x - 1.1, z - 5.2, x + 1.1, z + 5.2, 0.02, { color: '#c7a977', surface: 'earth' });
    for (const end of [-1, 1]) {
      const wz = z + end * 4.6, id = kit.newId();
      kit.m.slab(x - 1.2, wz - end * 0.9 - 0.05, x + 1.2, wz - end * 0.9 + 0.05, 0.026, { color: '#f4efe0', surface: 'paint' });
      if (end > 0) for (const dx of [-0.16, 0, 0.16]) kit.boxAt(x + dx - 0.035, wz - 0.035, x + dx + 0.035, wz + 0.035, 0, 0.75, { color: '#d8b06a', id, outline: true });
      else for (let i = 0; i < 4; i++) kit.boxAt(x - 0.22, wz - 0.13, x + 0.22, wz + 0.13, i * 0.17, 0.16, { color: i % 2 ? '#b0543a' : '#c4674a', id, outline: true });
    }
    for (let i = 0; i < 3; i++) kit.crate([area.min[0] + 0.9 + i * 0.7, area.min[1] + 0.7], rng.range(0.4, 0.55), '#8d5f36');
    return [{ ...area, at }];
  });
}
