import type { Rng } from '../../core/Rng';
import type { Look } from '../../data/look';
import type { Pair, Rect } from '../Kit';
import { stallDesign, type Stall, type StallKind } from './Bazaar';
import { USE, type GroundMap } from './GroundMap';
import { heightLimit } from './PlotPlanner';
import { offset, pointAt, type RoadGraph } from './RoadGraph';

/** Distance kept from the corners, so that nobody turning has to look through a tea stall. */
const CORNER = 7;

/** The ground something takes up when its front faces a road. */
export function stallArea({ kind, at: [x, z], front: [fx] }: Stall): Rect {
  const [along, back] = stallDesign(kind).size, [w, d] = fx !== 0 ? [back, along] : [along, back];
  return { min: [x - w / 2, z - d / 2], max: [x + w / 2, z + d / 2] };
}

/** What stands along the roads, just behind the pavement. It is there before the buildings, which have to fit round it. */
export function planStalls(roads: RoadGraph, map: GroundMap, placeAt: (x: number, z: number) => { id: string; name: string; style: string } | null, look: Look, rng: Rng): Stall[] {
  const stalls: Stall[] = [], named = new Set<string>();
  let last = '';
  for (const edge of roads.edges) {
    const { kind } = edge;
    if (edge.data.kind === 'causeway' || edge.data.kind === 'dirt') continue;
    const edgeOfRoad = kind.width / 2 + kind.pavement, near = kind.pavement > 0 ? 0.4 : 1;
    for (const side of [-1, 1]) {
      let s = edge.start + CORNER + rng.range(0, 8);
      while (s < edge.end - CORNER) {
        const p = pointAt(edge.points, s), beside = offset(p, side * (edgeOfRoad + 3)), place = placeAt(beside.x, beside.z), street = look.streets[place?.style ?? ''];
        if (!place || !street || p.y > 0 || Math.max(Math.abs(p.tx), Math.abs(p.tz)) < 0.9999) {
          s += 4;
          continue;
        }
        const sign = kind.pavement > 0 && !named.has(place.id) ? look.names[place.id] : undefined;
        const what = sign ? 'name' : (rng.pick(street.kinds.filter((k) => k !== last)) as StallKind), { size: [along, back], high } = stallDesign(what);
        const out = offset({ ...p, x: 0, z: 0 }, side), front = [Math.round(-out.x) + 0, Math.round(-out.z) + 0] as const;
        let placed = false;
        // On the camera's side of a road, tall things stand further back.
        for (const setback of [near, near + 1]) {
          const at = offset(pointAt(edge.points, s + along / 2), side * (edgeOfRoad + setback + back / 2)), stall: Stall = { kind: what, at: [at.x, at.z] as Pair, front, ...(sign ? { words: [sign, place.name] as const } : {}) }, area = stallArea(stall);
          // Where the road climbs to a bridge, its parapet would shut the customers out.
          if (s + along > edge.end - CORNER || pointAt(edge.points, s + along + 2).y > 0 || !map.every(area, 0.2, (use) => use === USE.open) || heightLimit(map, area) < high) continue;
          map.mark(area, USE.built);
          stalls.push(stall);
          if (sign) named.add(place.id);
          last = what;
          placed = true;
          break;
        }
        s += placed ? along + rng.range(...(street.gap as [number, number])) : 3;
      }
    }
  }
  return stalls;
}
