import type RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';

export interface VaultTuning {
  minHeight: number;
  maxHeight: number;
  maxThickness: number;
  reach: number;
}

export interface VaultPlan {
  kind: 'over' | 'onto';
  land: Vec3;
  /** Highest point the feet must clear, in world y. */
  crest: number;
}

const DOWN: Vec3 = { x: 0, y: -1, z: 0 };

/**
 * Looks for a low obstacle in front of the feet and works out where the player would land.
 * `baseY` is the height the obstacle is measured from: the feet on land, the surface when swimming.
 */
export function probeVault(
  physics: PhysicsWorld, self: RAPIER.Collider, feet: Vec3, dir: { x: number; z: number },
  baseY: number, body: { radius: number; height: number }, tuning: VaultTuning,
): VaultPlan | null {
  const probeY = baseY + Math.min(0.3, tuning.minHeight * 0.75);
  const hit = physics.ray(
    { x: feet.x, y: probeY, z: feet.z }, { x: dir.x, y: 0, z: dir.z }, body.radius + tuning.reach, self,
  );
  if (!hit || hit.distance === 0 || Math.abs(hit.normal.y) > 0.4) return null;

  // Cross square to the face, so a shallow approach still lands clear of the wall.
  const flat = Math.hypot(hit.normal.x, hit.normal.z);
  const nx = -hit.normal.x / flat;
  const nz = -hit.normal.z / flat;
  if (nx * dir.x + nz * dir.z < 0.5) return null;

  const at = (d: number, y: number): Vec3 => ({ x: hit.point.x + nx * d, y, z: hit.point.z + nz * d });
  const ceiling = baseY + tuning.maxHeight + 0.05;
  const top = physics.ray(at(0.08, ceiling), DOWN, tuning.maxHeight + 0.05, self);
  if (!top || top.distance === 0) return null;
  const crest = top.point.y;
  if (crest - baseY < tuning.minHeight) return null;

  const clear = (p: Vec3): boolean =>
    !physics.capsuleBlocked({ x: p.x, y: p.y + 0.06, z: p.z }, body.radius, body.height, self);

  // Thin obstacle: find the far side.
  for (let d = 0.2; d <= tuning.maxThickness; d += 0.1) {
    const beyond = physics.ray(at(d, crest + 0.1), DOWN, 4, self);
    if (beyond && beyond.point.y > crest - 0.3) continue;
    const landing = at(d + body.radius + 0.12, 0);
    const floor = physics.ray({ ...landing, y: crest + 0.1 }, DOWN, 1.8, self);
    // A step up on the far side means "climb onto it" is the better reading.
    if (floor && floor.point.y > crest - 0.3) break;
    landing.y = floor ? floor.point.y : Math.min(feet.y, crest - 0.6);
    return clear(landing) ? { kind: 'over', land: landing, crest } : null;
  }
  const onto = at(body.radius + 0.1, crest);
  return clear(onto) ? { kind: 'onto', land: onto, crest } : null;
}
