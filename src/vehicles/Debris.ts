import RAPIER from '@dimforge/rapier3d-compat';
import { Mesh, Quaternion, Vector3, type BufferGeometry, type RawShaderMaterial, type Scene } from 'three';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { LAYER } from '../render/PixelPipeline';
import type { LoosePart } from './BodyKit';
import { DEBRIS_GROUPS, type Pose } from './Vehicle';
import { DAMAGE } from './VehicleData';

const SLOTS = 28;
/** Seconds before a part may touch vehicles, so it has fallen clear of its own. */
const CLEAR = 0.9;

interface Slot {
  mesh: Mesh;
  shadow: Mesh;
  body: RAPIER.RigidBody | null;
  collider: RAPIER.Collider | null;
  age: number;
  from: { p: Vector3; q: Quaternion };
  to: { p: Vector3; q: Quaternion };
}

/** Parts that have broken off. A fixed number of slots, the oldest reused first. */
export class Debris {
  private readonly slots: Slot[];

  constructor(private readonly physics: PhysicsWorld, scene: Scene, empty: BufferGeometry, surface: RawShaderMaterial, shadow: RawShaderMaterial) {
    const mesh = (material: RawShaderMaterial, layer: number): Mesh => {
      const m = new Mesh(empty, material);
      m.visible = m.frustumCulled = false;
      m.layers.set(layer);
      scene.add(m);
      return m;
    };
    const place = (): Slot['from'] => ({ p: new Vector3(), q: new Quaternion() });
    this.slots = Array.from({ length: SLOTS }, () => ({
      mesh: mesh(surface, LAYER.sprite), shadow: mesh(shadow, LAYER.spriteShadow), body: null, collider: null, age: 0, from: place(), to: place(),
    }));
  }

  get active(): number {
    return this.slots.filter((s) => s.body).length;
  }

  /** `pose` places the space the part was drawn in. */
  spawn(part: LoosePart, pose: Pose, velocity: Vec3, spin: Vec3): void {
    const slot = this.slots.find((s) => !s.body) ?? this.slots.reduce((a, b) => (a.age > b.age ? a : b));
    this.free(slot);
    const { position: p, rotation: q } = pose, { centre: c, half: h } = part;
    slot.body = this.physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(velocity.x, velocity.y, velocity.z)
        .setAngvel(spin).setGravityScale(1.5).setAngularDamping(0.8).setLinearDamping(0.2),
    );
    // A wheel is a cylinder lying along x. Everything else is near enough a box.
    const shape = part.round
      ? RAPIER.ColliderDesc.cylinder(h.x, h.y).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
      : RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z);
    slot.collider = this.physics.world.createCollider(
      shape.setTranslation(c.x, c.y, c.z).setMass(part.mass).setFriction(0.5).setRestitution(0.3).setCollisionGroups(DEBRIS_GROUPS), slot.body,
    );
    slot.age = 0;
    slot.from.p.set(p.x, p.y, p.z);
    slot.from.q.set(q.x, q.y, q.z, q.w);
    slot.to.p.copy(slot.from.p);
    slot.to.q.copy(slot.from.q);
    slot.mesh.geometry = slot.shadow.geometry = part.geometry;
    slot.mesh.visible = slot.shadow.visible = true;
  }

  afterStep(dt: number): void {
    for (const s of this.slots) {
      if (!s.body) continue;
      const before = s.age;
      s.age += dt;
      if (before < CLEAR && s.age >= CLEAR) s.collider?.setCollisionGroups(0xffffffff);
      s.from.p.copy(s.to.p);
      s.from.q.copy(s.to.q);
      const p = s.body.translation(), q = s.body.rotation();
      s.to.p.set(p.x, p.y, p.z);
      s.to.q.set(q.x, q.y, q.z, q.w);
      if (s.age > DAMAGE.debrisSeconds || p.y < -10) this.free(s);
    }
  }

  update(alpha: number): void {
    for (const s of this.slots) {
      if (!s.body) continue;
      s.mesh.position.lerpVectors(s.from.p, s.to.p, alpha);
      s.mesh.quaternion.slerpQuaternions(s.from.q, s.to.q, alpha);
      // Shrinks away at the end of its time, about its own middle rather than the old vehicle's.
      const size = Math.min(1, (DAMAGE.debrisSeconds - s.age) / 0.4);
      if (size < 1) {
        const c = s.mesh.geometry.boundingSphere?.center;
        if (c) s.mesh.position.add(SHIFT.copy(c).applyQuaternion(s.mesh.quaternion).multiplyScalar(1 - size));
      }
      s.mesh.scale.setScalar(Math.max(0.01, size));
      s.shadow.position.copy(s.mesh.position);
      s.shadow.quaternion.copy(s.mesh.quaternion);
      s.shadow.scale.copy(s.mesh.scale);
    }
  }

  /** Throws every loose part near a blast. */
  blast(at: Vec3, radius: number, speed: number): void {
    for (const { body } of this.slots) if (body) shove(body, at, radius, speed);
  }

  /** Clears the slots showing parts that are about to be put back on a vehicle. */
  recall(geometries: ReadonlySet<BufferGeometry>): void {
    for (const s of this.slots) if (s.body && geometries.has(s.mesh.geometry)) this.free(s);
  }

  private free(slot: Slot): void {
    if (slot.body) this.physics.world.removeRigidBody(slot.body);
    slot.body = slot.collider = null;
    slot.mesh.visible = slot.shadow.visible = false;
  }
}

/** Pushes one loose body away from a blast, by speed so that light and heavy things both move. */
export function shove(body: RAPIER.RigidBody, at: Vec3, radius: number, speed: number): void {
  const p = body.worldCom(), dx = p.x - at.x, dy = p.y - at.y, dz = p.z - at.z, d = Math.hypot(dx, dy, dz);
  if (d >= radius) return;
  const k = (speed * (1 - d / radius)) / Math.max(0.5, d), v = body.linvel();
  body.setLinvel({ x: v.x + dx * k, y: v.y + Math.abs(dy) * k + speed * 0.4 * (1 - d / radius), z: v.z + dz * k }, true);
  body.setAngvel({ x: dz * k, y: 1.5, z: -dx * k }, true);
}

const SHIFT = new Vector3();
