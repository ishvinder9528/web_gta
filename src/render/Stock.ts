import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../core/math';
import { MeshBuilder } from './MeshBuilder';
import { LAYER, type PixelPipeline } from './PixelPipeline';

export interface Design {
  /** The most that can be seen at once. */
  most: number;
  draw(m: MeshBuilder, id: number): void;
}

const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);

/** Small solid things that come, go and move, each drawn once and shown in many places. Fill it afresh on every frame. */
export class Stock<Name extends string> {
  private readonly shelves = new Map<Name, { mesh: InstancedMesh; n: number; most: number }>();
  private readonly matrix = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly tip = new Quaternion();
  private readonly s = new Vector3();

  constructor({ scene, instancedSurface }: PixelPipeline, designs: Record<Name, Design>, firstId: number) {
    (Object.entries(designs) as [Name, Design][]).forEach(([name, { most, draw }], i) => {
      const m = new MeshBuilder();
      draw(m, firstId + i);
      const mesh = new InstancedMesh(m.build(), instancedSurface, most);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.layers.set(LAYER.sprite);
      scene.add(mesh);
      this.shelves.set(name, { mesh, n: 0, most });
    });
  }

  put(name: Name, at: Vec3, turn = 0, size = 1, tip = 0): void {
    const shelf = this.shelves.get(name);
    if (!shelf || shelf.n >= shelf.most) return;
    this.q.setFromAxisAngle(Y, turn);
    if (tip !== 0) this.q.multiply(this.tip.setFromAxisAngle(X, tip));
    shelf.mesh.setMatrixAt(shelf.n++, this.matrix.compose(this.p.set(at.x, at.y, at.z), this.q, this.s.setScalar(size)));
  }

  /** Shows what was put out since the last time. */
  show(): void {
    for (const shelf of this.shelves.values()) {
      shelf.mesh.visible = shelf.n > 0;
      shelf.mesh.count = shelf.n;
      if (shelf.n > 0) shelf.mesh.instanceMatrix.needsUpdate = true;
      shelf.n = 0;
    }
  }
}
