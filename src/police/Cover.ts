import RAPIER from '@dimforge/rapier3d-compat';
import type { PavementGraph } from '../ai/PavementGraph';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

/** Walls and vehicles, but not Zoya. */
const SOLID = RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC;
const RINGS = [0, 2, 4, 6.5, 9], AROUND = 12;
/** Bullets come in about this high, and this is how close behind something counts as hidden. */
const CHEST = 1.05, SNUG = 2.2;

/** Somewhere to hide, and a place beside it to shoot from. */
export interface Cover {
  x: number;
  z: number;
  peek: { x: number; z: number };
}

/** Whether something solid stands between two places at chest height. */
export function shielded(physics: PhysicsWorld, y: number, from: { x: number; z: number }, to: { x: number; z: number }, within = Infinity): boolean {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  return d > 0.5 && physics.ray({ x: from.x, y: y + CHEST, z: from.z }, { x: dx / d, y: 0, z: dz / d }, Math.min(d - 0.4, within), undefined, SOLID) !== null;
}

/** The nearest spot with something solid close in front of it and a clear shot one step to the side. */
export function findCover(physics: PhysicsWorld, graph: PavementGraph, at: Vec3, foe: Vec3, taken: readonly { x: number; z: number }[]): Cover | null {
  for (const r of RINGS) for (let i = 0; i < (r === 0 ? 1 : AROUND); i++) {
    const a = (i / AROUND) * Math.PI * 2, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, d = Math.hypot(foe.x - x, foe.z - z);
    if (d < 6 || d > 18 || !graph.open(x, z) || taken.some((t) => Math.hypot(t.x - x, t.z - z) < 1.8) || !shielded(physics, at.y, { x, z }, foe, SNUG)) continue;
    // Not inside the very thing it hides behind.
    if (physics.capsuleBlocked({ x, y: at.y + 0.1, z }, 0.28, 1.5)) continue;
    const sx = (foe.z - z) / d, sz = -(foe.x - x) / d;
    for (const side of [1.2, -1.2, 2.1, -2.1]) {
      const peek = { x: x + sx * side, z: z + sz * side };
      if (graph.open(peek.x, peek.z) && !shielded(physics, at.y, { x, z }, peek) && !shielded(physics, at.y, peek, foe)) return { x, z, peek };
    }
  }
  return null;
}
