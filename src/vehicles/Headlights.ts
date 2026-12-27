import { InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, CustomBlending, DstColorFactor, DynamicDrawUsage, GLSL3, Matrix4, Mesh, OneFactor, RawShaderMaterial, type IUniform } from 'three';
import { hexToRgb } from '../core/math';
import type { FxLayer } from '../render/Fx';
import { VIEW } from '../render/PixelGrid';
import type { Lamp, PixelPipeline } from '../render/PixelPipeline';
import { BEAM_FRAG, BEAM_VERT } from '../render/shaders/beam';
import type { Vehicle } from './Vehicle';
import type { VehicleView } from './VehicleView';

const MOST = 40;
const WARM = '#ffe9b0';
const LENGTH = 11;
/** Drivers turn theirs on once this share of the town's lamps is lit. */
const DUSK = 0.3;

/**
 * Beams on the road ahead. Every vehicle gets a painted one, which costs almost nothing.
 * Only the car Zoya drives gets a real light as well, so that people and walls catch it.
 */
export class Headlights {
  readonly lights: Lamp[] = [];
  private readonly geometry = new InstancedBufferGeometry();
  private readonly place: InstancedBufferAttribute;
  private readonly offset = new Matrix4();
  private readonly matrix = new Matrix4();
  private readonly passes: { uniform: IUniform<number>; strength: number }[] = [];

  constructor(private readonly views: readonly VehicleView[], pipeline: PixelPipeline) {
    const g = this.geometry;
    // x runs across the beam from -1 to 1, z along it from 0 to 1.
    g.setAttribute('aCorner', new BufferAttribute(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), 2));
    g.setIndex([0, 2, 3, 0, 3, 1]);
    this.place = new InstancedBufferAttribute(new Float32Array(MOST * 16), 16);
    this.place.setUsage(DynamicDrawUsage);
    g.setAttribute('iPlace', this.place);
    g.instanceCount = 0;
    // One pass brings out the colour of the road and the other adds light of its own.
    for (const [blendSrc, strength] of [[DstColorFactor, 0.85], [OneFactor, 0.3]] as const) {
      const uniform = { value: strength }, uniforms: Record<string, IUniform> = { ...pipeline.shared, uStrength: uniform };
      this.passes.push({ uniform, strength });
      const mesh = new Mesh(g, new RawShaderMaterial({
        glslVersion: GLSL3, vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, uniforms, side: 2,
        depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendSrc, blendDst: OneFactor,
      }));
      mesh.frustumCulled = false;
      pipeline.addOverlay(mesh);
    }
  }

  /** `lamps` is how many of the town's lights are on, `dark` how dark it is, and `manned` tells whether someone is at the wheel. */
  update({ lamps, dark }: { lamps: number; dark: number }, driven: Vehicle | null, manned: (v: Vehicle) => boolean, fx: FxLayer): void {
    let n = 0;
    this.lights.length = 0;
    for (const p of this.passes) p.uniform.value = p.strength * dark;
    if (lamps > DUSK) for (const view of this.views) {
      const { vehicle: v, root } = view;
      if (!root.visible || v.wrecked || n >= MOST || !(v === driven || manned(v))) continue;
      const { length, width } = v.spec.size, nose = length / 2, single = v.wheels.length === 2;
      root.updateMatrixWorld();
      this.offset.makeScale(single ? 1.7 : width / 2 + 1.5, 1, single ? LENGTH * 0.8 : LENGTH).setPosition(0, 0.06, nose - 0.1);
      this.matrix.multiplyMatrices(root.matrixWorld, this.offset).toArray(this.place.array, n++ * 16);
      const facing = -(Math.sin(v.heading) * VIEW.x + Math.cos(v.heading) * VIEW.z);
      if (facing > 0.1) for (const side of single ? [0] : [-0.34, 0.34]) fx.glints.push({ p: view.point(side * width, 0.75, nose + 0.1), size: 20, color: hexToRgb(WARM), opacity: 0.75 * facing });
      if (v === driven) this.lights.push({ position: view.point(0, 1.3, nose + 4.2), radius: 7.5, color: WARM });
    }
    this.geometry.instanceCount = n;
    this.place.needsUpdate = true;
  }
}
