import { damp, type Vec3 } from '../core/math';
import cfg from '../data/render.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { RIGHT, VIEW } from './PixelGrid';

const TOWARDS_CAMERA: Vec3 = { x: -VIEW.x, y: -VIEW.y, z: -VIEW.z };
// Feet, waist and head, plus a margin either side so a wall opens before the player goes behind it.
const PROBES: readonly [across: number, up: number][] = [[0, 0.2], [0, 0.9], [0, 1.7], [-0.9, 0.9], [0.9, 0.9]];

/** Eases buildings between solid and see-through while they stand between the player and the camera. */
export class OcclusionFader {
  readonly opacity = new Map<number, number>();
  private readonly hiding = new Set<number>();

  /** `spread` widens the probes for subjects larger than a person. */
  update(physics: PhysicsWorld, player: Readonly<Vec3>, dt: number, spread = 1): void {
    this.hiding.clear();
    for (const [across, up] of PROBES) {
      const from = { x: player.x + RIGHT.x * across * spread, y: player.y + up, z: player.z + RIGHT.z * across * spread };
      physics.occludersBetween(from, TOWARDS_CAMERA, 60, this.hiding);
    }
    for (const id of this.hiding) if (!this.opacity.has(id)) this.opacity.set(id, 1);
    for (const [id, value] of this.opacity) {
      const next = damp(value, this.hiding.has(id) ? cfg.fadedOccluderOpacity : 1, 9, dt);
      if (next > 0.985 && !this.hiding.has(id)) this.opacity.delete(id);
      else this.opacity.set(id, next);
    }
  }
}
