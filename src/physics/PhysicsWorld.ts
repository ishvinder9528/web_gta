import RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../core/math';

export interface SolidTag {
  /** Object id of a building that should fade when it hides the player. */
  occluderId?: number;
}

export interface RayHit {
  distance: number;
  point: Vec3;
  normal: Vec3;
  collider: RAPIER.Collider;
}

interface Cell {
  x: number;
  z: number;
  parts: { desc: RAPIER.ColliderDesc; tag: SolidTag | undefined }[];
  live: RAPIER.Collider[] | null;
}

const CELL = 48;
/** Static parts closer than LOAD to the focus exist; they go once further than DROP. */
const LOAD = 110;
const DROP = 150;

const EXCLUDE_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

/** Barriers that only stop vehicles are in a group of their own, and nothing else looks for that group. */
const BARRIER = 0x00080004;
export const ON_FOOT = 0xfffffff7;

/** Loading twice at once would leave earlier worlds pointing into the wrong memory, so it happens only once. */
let ready: Promise<void> | null = null;

/**
 * Thin wrapper that owns the Rapier world and the lookups from colliders back to game objects.
 *
 * Every collider costs time on every step, however far away. Large levels therefore turn `streaming`
 * on while they build, and only the static parts around `focus` exist.
 */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  /** While true, static parts are stored by place and created when the focus comes near. */
  streaming = false;
  private readonly cells = new Map<string, Cell>();
  private focused = '';
  private readonly tags = new Map<number, SolidTag>();

  private constructor(step: number) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = step;
  }

  static async create(step = 1 / 60): Promise<PhysicsWorld> {
    await (ready ??= RAPIER.init());
    return new PhysicsWorld(step);
  }

  step(): void {
    this.world.step();
  }

  /** Loads static parts around a point and drops those left behind. Cheap to call on every step. */
  focus(x: number, z: number): void {
    const key = `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    if (key === this.focused) return;
    this.focused = key;
    for (const cell of this.cells.values()) {
      const away = Math.hypot(Math.max(cell.x - x, 0, x - cell.x - CELL), Math.max(cell.z - z, 0, z - cell.z - CELL));
      if (!cell.live && away < LOAD) cell.live = cell.parts.map((p) => this.create(p.desc, p.tag));
      else if (cell.live && away > DROP) {
        for (const c of cell.live) {
          this.tags.delete(c.handle);
          this.world.removeCollider(c, false);
        }
        cell.live = null;
      }
    }
  }

  addBox(centre: Vec3, half: Vec3, rotY = 0, tag?: SolidTag): void {
    const desc = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
      .setTranslation(centre.x, centre.y, centre.z)
      .setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) });
    this.add(desc, tag);
  }

  addCylinder(centre: Vec3, halfHeight: number, radius: number, tag?: SolidTag): void {
    const desc = RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(centre.x, centre.y, centre.z);
    this.add(desc, tag);
  }

  /** Something a person can pass between, and nothing on wheels can. */
  addBarrier(centre: Vec3, half: Vec3): void {
    this.add(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(centre.x, centre.y, centre.z).setCollisionGroups(BARRIER));
  }

  addHull(points: readonly Vec3[], tag?: SolidTag): void {
    const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(points.flatMap((p) => [p.x, p.y, p.z])));
    if (!desc) throw new Error('Degenerate convex hull');
    this.add(desc, tag);
  }

  tagOf(collider: RAPIER.Collider): SolidTag | undefined {
    return this.tags.get(collider.handle);
  }

  ray(origin: Vec3, dir: Vec3, maxDistance: number, exclude?: RAPIER.Collider, filter = EXCLUDE_SENSORS): RayHit | null {
    const hit = this.world.castRayAndGetNormal(
      new RAPIER.Ray(origin, dir), maxDistance, true, filter, ON_FOOT, exclude,
    );
    if (!hit) return null;
    const d = hit.timeOfImpact;
    return {
      distance: d,
      point: { x: origin.x + dir.x * d, y: origin.y + dir.y * d, z: origin.z + dir.z * d },
      normal: hit.normal,
      collider: hit.collider,
    };
  }

  /** Every occluder id between two points. */
  occludersBetween(from: Vec3, dir: Vec3, maxDistance: number, out: Set<number>): void {
    this.world.intersectionsWithRay(new RAPIER.Ray(from, dir), maxDistance, true, (hit) => {
      const id = this.tags.get(hit.collider.handle)?.occluderId;
      if (id !== undefined) out.add(id);
      return true;
    });
  }

  capsuleBlocked(feet: Vec3, radius: number, height: number, exclude?: RAPIER.Collider): boolean {
    const shape = new RAPIER.Capsule(height / 2 - radius, radius);
    const centre = { x: feet.x, y: feet.y + height / 2, z: feet.z };
    const hit = this.world.intersectionWithShape(
      centre, { x: 0, y: 0, z: 0, w: 1 }, shape, EXCLUDE_SENSORS, ON_FOOT, exclude,
    );
    return hit !== null;
  }

  private add(desc: RAPIER.ColliderDesc, tag?: SolidTag): void {
    if (!this.streaming) {
      this.create(desc, tag);
      return;
    }
    const hull = desc.shape instanceof RAPIER.ConvexPolyhedron ? desc.shape.vertices : null;
    const x = Math.floor((hull?.[0] ?? desc.translation.x) / CELL), z = Math.floor((hull?.[2] ?? desc.translation.z) / CELL), key = `${x},${z}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = { x: x * CELL, z: z * CELL, parts: [], live: null }));
    cell.parts.push({ desc, tag });
  }

  private create(desc: RAPIER.ColliderDesc, tag?: SolidTag): RAPIER.Collider {
    const collider = this.world.createCollider(desc);
    if (tag) this.tags.set(collider.handle, tag);
    return collider;
  }
}
