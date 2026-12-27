import RAPIER from '@dimforge/rapier3d-compat';
import { DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type RawShaderMaterial } from 'three';
import { MeshBuilder } from '../render/MeshBuilder';
import { LAYER } from '../render/PixelPipeline';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Vec3 } from '../core/math';
import { shove } from '../vehicles/Debris';
import type { AreaData, PropKind } from './Area';

interface PropShape {
  mass: number;
  /** Distance from the base to the body's centre. */
  half: number;
  collider: () => RAPIER.ColliderDesc;
  draw: (m: MeshBuilder, id: number) => void;
}

const SHAPES: Record<PropKind, PropShape> = {
  cone: {
    mass: 3, half: 0.35, collider: () => RAPIER.ColliderDesc.cone(0.35, 0.24),
    draw: (m, id) => {
      m.box({ x: 0, y: -0.35, z: 0 }, 0.5, 0.06, 0.5, { color: '#3b3f58', id, outline: true });
      m.cylinder({ x: 0, y: -0.29, z: 0 }, 0.2, 0.13, 0.26, 7, { color: '#e8743a', id, outline: true });
      m.cylinder({ x: 0, y: -0.03, z: 0 }, 0.13, 0.09, 0.15, 7, { color: '#f3ead0', id, outline: true });
      m.cylinder({ x: 0, y: 0.12, z: 0 }, 0.09, 0.04, 0.23, 7, { color: '#e8743a', id, outline: true });
    },
  },
  crate: {
    mass: 28, half: 0.45, collider: () => RAPIER.ColliderDesc.cuboid(0.45, 0.45, 0.45),
    draw: (m, id) => {
      m.box({ x: 0, y: -0.45, z: 0 }, 0.9, 0.9, 0.9, { color: '#c08a4a', id, outline: true, top: { color: '#d9a865' } });
      for (const s of [-0.4, 0.32]) m.box({ x: 0, y: s, z: 0 }, 0.95, 0.09, 0.95, { color: '#8d5f36', id });
    },
  },
  barrel: {
    mass: 34, half: 0.46, collider: () => RAPIER.ColliderDesc.cylinder(0.46, 0.32),
    draw: (m, id) => {
      m.cylinder({ x: 0, y: -0.46, z: 0 }, 0.32, 0.32, 0.92, 9, { color: '#3d5fa0', id, outline: true, top: { color: '#c9d6cc' } });
      m.cylinder({ x: 0, y: -0.06, z: 0 }, 0.34, 0.34, 0.1, 9, { color: '#e6dcc0', id });
    },
  },
  tyres: {
    mass: 45, half: 0.5, collider: () => RAPIER.ColliderDesc.cylinder(0.5, 0.42),
    draw: (m, id) => {
      for (let i = 0; i < 4; i++) {
        const y = -0.5 + i * 0.25, color = i === 1 || i === 3 ? '#e6dcc0' : '#3a3a4c';
        m.cylinder({ x: 0, y, z: 0 }, 0.42, 0.42, 0.2, 9, { color, id, outline: true, top: { color: '#24243a' } });
        m.cylinder({ x: 0, y: y + 0.2, z: 0 }, 0.36, 0.36, 0.05, 9, { color: '#24243a', id });
      }
    },
  },
};

interface Body {
  body: RAPIER.RigidBody;
  from: { p: Vector3; q: Quaternion };
  to: { p: Vector3; q: Quaternion };
  settled: boolean;
}

/** Loose objects, instanced per kind. Bodies at rest cost nothing to update. */
export class LooseProps {
  readonly meshes: InstancedMesh[] = [];
  private readonly sets: { bodies: Body[]; visible: InstancedMesh; shadow: InstancedMesh }[] = [];
  private readonly matrix = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();

  constructor(physics: PhysicsWorld, list: NonNullable<AreaData['props']>, surface: RawShaderMaterial, shadow: RawShaderMaterial) {
    let id = 50000;
    for (const { kind, at } of list) {
      const shape = SHAPES[kind], builder = new MeshBuilder();
      shape.draw(builder, id);
      id += at.length;
      const geometry = builder.build();
      const bodies = at.map(([x, z]): Body => {
        const body = physics.world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setTranslation(x, shape.half + 0.02, z).setLinearDamping(0.25).setAngularDamping(0.6).setGravityScale(1.5),
        );
        physics.world.createCollider(shape.collider().setMass(shape.mass).setFriction(0.6).setRestitution(0.25), body);
        const p = new Vector3(x, shape.half + 0.02, z);
        return { body, from: { p, q: new Quaternion() }, to: { p: p.clone(), q: new Quaternion() }, settled: false };
      });
      const visible = this.instances(geometry, surface, at.length, LAYER.sprite);
      const caster = this.instances(geometry, shadow, at.length, LAYER.spriteShadow);
      this.sets.push({ bodies, visible, shadow: caster });
    }
  }

  afterStep(): void {
    for (const { bodies } of this.sets) for (const b of bodies) {
      b.from.p.copy(b.to.p);
      b.from.q.copy(b.to.q);
      if (b.body.isSleeping()) continue;
      const p = b.body.translation(), q = b.body.rotation();
      b.to.p.set(p.x, p.y, p.z);
      b.to.q.set(q.x, q.y, q.z, q.w);
      b.settled = false;
    }
  }

  /** Throws everything near a blast. */
  blast(at: Vec3, radius: number, speed: number): void {
    for (const { bodies } of this.sets) for (const b of bodies) shove(b.body, at, radius, speed);
  }

  update(alpha: number): void {
    for (const { bodies, visible, shadow } of this.sets) {
      let changed = false;
      bodies.forEach((b, i) => {
        if (b.settled) return;
        changed = true;
        this.matrix.compose(this.p.lerpVectors(b.from.p, b.to.p, alpha), this.q.slerpQuaternions(b.from.q, b.to.q, alpha), ONE);
        visible.setMatrixAt(i, this.matrix);
        b.settled = b.body.isSleeping() && b.from.p.equals(b.to.p) && b.from.q.equals(b.to.q);
      });
      if (!changed) continue;
      visible.instanceMatrix.needsUpdate = true;
      shadow.instanceMatrix = visible.instanceMatrix;
    }
  }

  private instances(geometry: BufferGeometry, material: RawShaderMaterial, count: number, layer: number): InstancedMesh {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.layers.set(layer);
    this.meshes.push(mesh);
    return mesh;
  }
}

const ONE = new Vector3(1, 1, 1);
