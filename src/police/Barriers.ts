import RAPIER from '@dimforge/rapier3d-compat';
import type { Disc } from '../ai/Obstacles';
import type { LaneGraph } from '../ai/LaneGraph';
import { approach, type Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { pointAt, type RoadEdge, type RoadGraph } from '../world/town/RoadGraph';

export const TRESTLE = { width: 2, height: 1, depth: 0.5 } as const;
const TRESTLES = 4;
const AWAY = -60;

/** A light wooden barrier that anything can knock flying. */
export interface Trestle {
  readonly body: RAPIER.RigidBody;
  p: Vec3;
  q: RAPIER.Rotation;
  out: boolean;
}

/** A gate across one end of a bridge. Nothing drives through it once it is down. */
export interface Gate {
  readonly edge: RoadEdge;
  x: number;
  y: number;
  z: number;
  /** Half its length, kerb to parapet. */
  half: number;
  readonly collider: RAPIER.Collider;
  /** 0 up to 1 down. */
  down: number;
}

/** Things the police put in the road. */
export class Barriers {
  readonly trestles: Trestle[];
  readonly gates: Gate[];
  /** Whether the bridges should be shut. */
  closed = false;

  constructor(physics: PhysicsWorld, roads: RoadGraph, private readonly lanes: LaneGraph) {
    const { world } = physics;
    this.trestles = Array.from({ length: TRESTLES }, (_, i) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(i * 4, AWAY, 0).setLinearDamping(0.4).setAngularDamping(0.7).setGravityScale(1.5));
      world.createCollider(RAPIER.ColliderDesc.cuboid(TRESTLE.width / 2, TRESTLE.height / 2, TRESTLE.depth / 2).setMass(24).setFriction(0.7), body);
      body.setEnabled(false);
      return { body, p: { x: 0, y: AWAY, z: 0 }, q: { x: 0, y: 0, z: 0, w: 1 }, out: false };
    });
    this.gates = roads.edges.flatMap((edge) => {
      const { bridge } = edge.data, half = edge.kind.width / 2 + edge.kind.pavement;
      if (!bridge) return [];
      const z = edge.points[0]?.z ?? 0;
      return [bridge.from - 3, bridge.to + 3].map((x): Gate => {
        const s = Math.abs(x - (edge.points[0]?.x ?? 0)), y = pointAt(edge.points, s).y;
        const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(0.25, 0.65, half).setTranslation(x, y + 0.65, z));
        collider.setEnabled(false);
        return { edge, x, y, z, half, collider, down: 0 };
      });
    });
  }

  /** Stands a trestle in the road, across a direction of travel. */
  stand(at: Vec3, heading: number): void {
    const t = this.trestles.find((o) => !o.out);
    if (!t) return;
    t.out = true;
    t.body.setEnabled(true);
    t.body.setTranslation({ x: at.x, y: at.y + TRESTLE.height / 2 + 0.05, z: at.z }, true);
    t.body.setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, true);
    t.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    t.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  clearTrestles(): void {
    for (const t of this.trestles) {
      if (!t.out) continue;
      t.out = false;
      t.body.setTranslation({ x: 0, y: AWAY, z: 0 }, false);
      t.body.setEnabled(false);
    }
  }

  /** Gates only come down on an empty road, so they never land on anyone. */
  step(dt: number, discs: readonly Disc[]): void {
    for (const g of this.gates) {
      const clear = g.down > 0.02 || !discs.some((d) => Math.abs(d.x - g.x) < d.r + 5 && Math.abs(d.z - g.z) < g.half + 2);
      if (this.closed && clear) g.down = approach(g.down, 1, dt / 1.6);
      if (!this.closed) g.down = approach(g.down, 0, dt / 1.6);
      if (g.collider.isEnabled() !== g.down > 0.3) g.collider.setEnabled(g.down > 0.3);
      if (this.closed) this.lanes.closed.add(g.edge);
      else this.lanes.closed.delete(g.edge);
    }
  }

  afterStep(): void {
    for (const t of this.trestles) if (t.out) {
      t.p = t.body.translation();
      t.q = t.body.rotation();
    }
  }

  /** So drivers stop for a closed gate. */
  addTo(discs: Disc[]): void {
    for (const g of this.gates) if (g.down > 0.02) for (let z = -g.half + 0.6; z < g.half; z += 1.2) {
      discs.push({ x: g.x, y: g.y, z: g.z + z, vx: 0, vz: 0, r: 0.6, owner: g, kind: 'vehicle' });
    }
  }
}
