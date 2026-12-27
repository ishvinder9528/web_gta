import { spot, type Connector, type Lane, type LaneGraph } from '../ai/LaneGraph';
import type { Disc } from '../ai/Obstacles';
import { turnOf } from '../ai/Traffic';
import type { Vec3 } from '../core/math';
import type { Vehicle } from '../vehicles/Vehicle';

/** Middle of a road to be blocked, and the direction she will come from. */
export interface BlockSpot extends Vec3 {
  tx: number;
  tz: number;
  width: number;
  pavement: number;
}

/** Clear length needed on either side of a roadblock, so it never stands in a junction. */
const MARGIN = 13;

/** Follows the road the player is on, straight ahead at each junction, to a stretch that is out of sight and empty. */
export function findBlock(lanes: LaneGraph, driven: Vehicle, eye: Vec3, [least, most]: [number, number], unseen: number, discs: readonly Disc[]): BlockSpot | null {
  const p = driven.current.position, speed = driven.speed || 1, vx = driven.velocity.x / speed, vz = driven.velocity.z / speed, at = spot();
  let lane: Lane | null = null, s = 0, closest = Infinity;
  for (const o of lanes.spotsNear(p.x, p.z, 14)) {
    o.lane.path.at(o.s, at);
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (at.tx * vx + at.tz * vz > 0.6 && d < closest) [lane, s, closest] = [o.lane, o.s, d];
  }
  let gone = -s;
  for (let hops = 0; lane && hops < 5 && gone < most; hops++) {
    const { edge, path, rule } = lane, { kind, data } = edge;
    if (!rule.narrow && kind.open && !data.bridge) for (let d = Math.max(MARGIN, least - gone); d < path.length - MARGIN && gone + d < most; d += 6) {
      path.at(d, at);
      const left = kind.width * rule.offset, x = at.x - at.tz * left, z = at.z + at.tx * left;
      if (Math.abs(path.bend(d)) > 0.01 || Math.hypot(x - eye.x, z - eye.z) < unseen) continue;
      if (discs.some((o) => Math.hypot(o.x - x, o.z - z) < 9)) continue;
      return { x, y: at.y, z, tx: at.tx, tz: at.tz, width: kind.width, pavement: kind.pavement };
    }
    gone += path.length;
    const ahead: Connector | undefined = [...lane.exits].sort((a, b) => Math.abs(turnOf(a)) - Math.abs(turnOf(b)))[0];
    gone += ahead?.path.length ?? 0;
    lane = ahead?.to ?? null;
  }
  return null;
}
