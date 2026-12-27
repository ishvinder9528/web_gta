import { spot, type Lane, type LaneGraph } from '../ai/LaneGraph';
import type { Pair } from '../world/Kit';

/** How far from a road a place may be and still be reached by it. */
const OFF_ROAD = 75;
/** Metres between the points of the line. */
const SPACING = 6;
/** What turning round costs, in metres. */
const TURN_ROUND = 40;
/** Seconds between looks at the way ahead. */
const EVERY = 1.2;
/** Beside the road, and still in the street of that name. */
const IN_STREET = 13;

interface End {
  lane: Lane;
  s: number;
}

/** Both sides of the road nearest to a place. */
function sides(lanes: LaneGraph, x: number, z: number): End[] {
  let best: Lane | null = null, least = Infinity;
  for (const s of lanes.spotsNear(x, z, OFF_ROAD)) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < least) [best, least] = [s.lane, d];
  }
  return best ? lanes.lanes.filter((l) => l.edge === best.edge).map((lane) => ({ lane, s: lane.path.nearest(x, z) })) : [];
}

/** The way by road from one place to another, as points. Empty when no road goes there. `heading` is that of a car, which would rather not turn round. */
export function wayByRoad(lanes: LaneGraph, from: Pair, to: Pair, heading: number | null): Pair[] {
  const ends = sides(lanes, ...to), at = spot();
  let best: Pair[] = [], least = Infinity;
  for (const a of sides(lanes, ...from)) {
    a.lane.path.at(a.s, at);
    const turn = heading !== null && Math.sin(heading) * at.tx + Math.cos(heading) * at.tz < -0.2 ? TURN_ROUND : 0;
    for (const b of ends) {
      // Behind her on the same side: she only has to go back along it.
      const back = a.lane === b.lane && b.s < a.s, way = back ? [a.lane] : lanes.wayTo(a.lane, new Set([b.lane]));
      if (!way) continue;
      const points: Pair[] = [];
      let length = turn;
      for (const part of way) {
        const s0 = part === way[0] ? a.s : 0, s1 = part === way[way.length - 1] ? b.s : part.path.length, n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / SPACING));
        length += Math.abs(s1 - s0);
        for (let i = 0; i <= n; i++) {
          part.path.at(s0 + ((s1 - s0) * i) / n, at);
          points.push([at.x, at.z]);
        }
      }
      if (length < least) [best, least] = [points, length];
    }
  }
  return best;
}

/** Keeps the line on the maps from where she is to where she wants to be, and knows what street she is in. */
export class Guide {
  line: Pair[] = [];
  street = '';
  private to: Pair | null = null;
  private wait = 0;

  constructor(private readonly lanes: LaneGraph) {}

  step(dt: number, x: number, z: number, heading: number | null, to: Pair | null): void {
    const moved = (to === null) !== (this.to === null) || (to !== null && this.to !== null && Math.hypot(to[0] - this.to[0], to[1] - this.to[1]) > 12);
    this.wait -= dt;
    if (moved || this.wait <= 0) this.look(x, z, heading, to);
    // What is behind her is of no more use.
    while (this.line.length > 1 && gap(this.line[1] as Pair, x, z) <= gap(this.line[0] as Pair, x, z)) this.line.shift();
  }

  private look(x: number, z: number, heading: number | null, to: Pair | null): void {
    this.wait = EVERY;
    this.to = to;
    this.line = to ? wayByRoad(this.lanes, [x, z], to, heading) : [];
    let least = IN_STREET;
    this.street = '';
    for (const s of this.lanes.spotsNear(x, z, IN_STREET)) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < least) [this.street, least] = [s.lane.edge.data.name, d];
    }
  }
}

const gap = ([px, pz]: Pair, x: number, z: number): number => Math.hypot(px - x, pz - z);
