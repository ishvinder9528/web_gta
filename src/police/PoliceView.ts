import { InstancedMesh, Matrix4, Quaternion, Vector3, type RawShaderMaterial, type Scene } from 'three';
import type { StreetLife } from '../ai/StreetLife';
import { hexToRgb, type Vec3 } from '../core/math';
import type { FxLayer } from '../render/Fx';
import { MeshBuilder } from '../render/MeshBuilder';
import { LAYER, type Lamp, type PixelPipeline, type RenderOptions } from '../render/PixelPipeline';
import type { VehicleView } from '../vehicles/VehicleView';
import { TRESTLE } from './Barriers';

const RED = '#ff4a3c', BLUE = '#5a9cff';
/** Bridge booms stand this far from upright to level. */
const RAISED = 1.35;
const BOOM_HEIGHT = 0.95;
const POST_IDS = 52000, BOOM_IDS = 52100, TRESTLE_IDS = 52200;
/** Beacon changes per second. */
const FLASH = 5;
/** The same with flashes turned off: a slow swap. */
const CALM = 0.5;

/** Draws what the police bring with them: beacons, trestles and bridge gates. */
export class PoliceView {
  /** Light the beacons throw on the street. */
  readonly lights: Lamp[] = [];
  private readonly trestles: InstancedMesh[];
  private readonly booms: InstancedMesh[];
  private readonly matrix = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly options: RenderOptions;

  constructor(private readonly life: StreetLife, private readonly views: readonly VehicleView[], { scene, instancedSurface, instancedShadow, options }: PixelPipeline) {
    this.options = options;
    const { trestles, gates } = life.police.barriers, both = (m: MeshBuilder, count: number): InstancedMesh[] => {
      const geometry = m.build();
      return [[instancedSurface, LAYER.sprite], [instancedShadow, LAYER.spriteShadow]].map(([material, layer]) => {
        const mesh = new InstancedMesh(geometry, material as RawShaderMaterial, count);
        mesh.frustumCulled = false;
        mesh.layers.set(layer as number);
        scene.add(mesh);
        return mesh;
      });
    };
    this.trestles = both(trestle(), trestles.length);
    const half = (gates[0]?.half ?? 5) - 0.1;
    this.booms = both(boom(half), gates.length * 2);
    this.addPosts(scene, instancedSurface);
  }

  /** Call after the street view, which starts the list of glints afresh. */
  update(focus: Vec3, time: number, fx: FxLayer): void {
    const { police } = this.life, glow = (p: Vec3, color: string, size: number, opacity: number): void => { fx.glints.push({ p, color: hexToRgb(color), size, opacity }); };
    this.lights.length = 0;
    this.views.forEach((view, i) => {
      if (!view.root.visible || !police.beaconOf(view.vehicle)) return;
      const { size, wheels } = view.vehicle.spec, on = Math.floor(time * (this.options.flashes ? FLASH : CALM) + i * 0.5) % 2, top = size.height + (wheels ? 0.2 : 0.35), side = on ? 0.3 : -0.3;
      const p = view.point(side, top, wheels ? -0.05 : -0.9), color = on ? RED : BLUE;
      glow(p, color, 40, 0.85);
      this.lights.push({ position: p, radius: 6, color });
    });
    police.barriers.trestles.forEach((t, i) => this.set(this.trestles, i, t.p, this.q.set(t.q.x, t.q.y, t.q.z, t.q.w)));
    police.barriers.gates.forEach((g, i) => {
      for (const side of [0, 1]) {
        // One arm from each side of the road. The far one is the near one turned round.
        const lift = (1 - g.down) * RAISED, at = { x: g.x, y: g.y + BOOM_HEIGHT, z: g.z + (side ? g.half : -g.half) };
        this.q.setFromAxisAngle(Y, side ? Math.PI : 0).multiply(this.tilt.setFromAxisAngle(X, -lift));
        this.set(this.booms, i * 2 + side, at, this.q);
      }
      if (g.down > 0.02 && Math.hypot(g.x - focus.x, g.z - focus.z) < 42 && Math.floor(time * 2) % 2) {
        for (const z of [-g.half, g.half]) glow({ x: g.x, y: g.y + 1.35, z: g.z + z }, RED, 24, 0.8);
      }
    });
    for (const mesh of [...this.trestles, ...this.booms]) mesh.instanceMatrix.needsUpdate = true;
  }

  private readonly tilt = new Quaternion();

  private set(meshes: readonly InstancedMesh[], i: number, at: Vec3, turn: Quaternion): void {
    this.matrix.compose(this.p.set(at.x, at.y, at.z), turn, ONE);
    for (const mesh of meshes) mesh.setMatrixAt(i, this.matrix);
  }

  private addPosts(scene: Scene, material: RawShaderMaterial): void {
    const m = new MeshBuilder(), { gates } = this.life.police.barriers;
    m.box({ x: 0, y: 0, z: 0 }, 0.34, 1.25, 0.34, { color: '#3b4f7a', id: POST_IDS, outline: true, top: { color: '#d8563a' } });
    const posts = new InstancedMesh(m.build(), material, gates.length * 2);
    posts.frustumCulled = false;
    posts.layers.set(LAYER.sprite);
    gates.forEach((g, i) => [-g.half, g.half].forEach((z, side) => posts.setMatrixAt(i * 2 + side, this.matrix.makeTranslation(g.x, g.y, g.z + z))));
    scene.add(posts);
  }
}

/** A plank on two pairs of legs, centred on its physics body. */
function trestle(): MeshBuilder {
  const m = new MeshBuilder(), { width, height, depth } = TRESTLE, low = -height / 2;
  for (const x of [-width / 2 + 0.2, width / 2 - 0.2]) for (const z of [-depth / 2 + 0.06, depth / 2 - 0.06]) m.box({ x, y: low, z }, 0.1, height - 0.1, 0.1, { color: '#8d5f36', id: TRESTLE_IDS });
  stripes(5, width, (x, wide, color) => m.box({ x, y: height / 2 - 0.36, z: 0 }, wide, 0.34, 0.14, { color, id: TRESTLE_IDS, outline: true }));
  return m;
}

/** Reaches from the post at the origin along +z to the middle of the road. */
function boom(length: number): MeshBuilder {
  const m = new MeshBuilder();
  stripes(6, length, (z, long, color) => m.box({ x: 0, y: -0.09, z: z + length / 2 }, 0.16, 0.2, long, { color, id: BOOM_IDS, outline: true }));
  return m;
}

function stripes(count: number, length: number, put: (middle: number, size: number, color: string) => void): void {
  const size = length / count;
  for (let i = 0; i < count; i++) put(-length / 2 + size * (i + 0.5), size, i % 2 ? '#f3ead0' : '#d8563a');
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
