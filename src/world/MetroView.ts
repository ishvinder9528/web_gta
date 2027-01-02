import { InstancedMesh, Matrix4 } from 'three';
import type { Vec3 } from '../core/math';
import { MeshBuilder } from '../render/MeshBuilder';
import { LAYER, type PixelPipeline } from '../render/PixelPipeline';
import { CAR, CARS, coach, METRO, trainsAt, trainsOn } from './town/Metro';

const IDS = 63900, REACH = 90;

/** The trains on the raised tracks. */
export class MetroView {
  private readonly coaches: InstancedMesh[];
  private readonly matrix = new Matrix4();

  constructor({ scene, instancedSurface }: PixelPipeline) {
    this.coaches = METRO.lines.map(({ color }, i) => {
      const m = new MeshBuilder();
      coach(m, color, IDS + i);
      const mesh = new InstancedMesh(m.build(), instancedSurface, CARS * trainsOn(i));
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.layers.set(LAYER.sprite);
      scene.add(mesh);
      return mesh;
    });
  }

  update(focus: Vec3, time: number): void {
    const counts = this.coaches.map(() => 0);
    for (const t of trainsAt(time)) {
      if (Math.hypot(t.x - focus.x, t.z - focus.z) > REACH) continue;
      for (let i = 0; i < CARS; i++) this.coaches[t.line]?.setMatrixAt((counts[t.line] as number)++, this.matrix.makeTranslation(t.x + (i - (CARS - 1) / 2) * CAR, METRO.deck + 0.05, t.z));
    }
    this.coaches.forEach((mesh, i) => {
      mesh.count = counts[i] as number;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}
