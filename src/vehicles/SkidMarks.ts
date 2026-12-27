import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type RawShaderMaterial } from 'three';
import type { Vec3 } from '../core/math';
import { SURFACES } from '../render/shaders/common';
import type { Vehicle } from './Vehicle';

const CAPACITY = 900;
const SPACING = 0.32;
const HALF_WIDTH = 0.1;

/** Ring buffer of short dark strips laid behind sliding tyres. The oldest strips are reused first. */
export class SkidMarks {
  readonly mesh: Mesh;
  private readonly position: BufferAttribute;
  private readonly meta: BufferAttribute;
  private next = 0;
  private readonly trails = new WeakMap<Vehicle, (Vec3 | null)[]>();

  constructor(material: RawShaderMaterial) {
    const g = new BufferGeometry(), n = CAPACITY * 4;
    this.position = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    this.meta = new BufferAttribute(new Uint8Array(n * 4), 4, false).setUsage(DynamicDrawUsage);
    const normals = new Float32Array(n * 3), colors = new Uint8Array(n * 4), index: number[] = [];
    for (let i = 0; i < n; i++) {
      normals[i * 3 + 1] = 1;
      colors.set([38, 40, 58, 0], i * 4);
      this.meta.setXYZW(i, SURFACES.skid, 0, 0, 0);
    }
    for (let i = 0; i < CAPACITY; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    g.setAttribute('position', this.position);
    g.setAttribute('normal', new BufferAttribute(normals, 3));
    g.setAttribute('aColor', new BufferAttribute(colors, 4, true));
    g.setAttribute('aMeta', this.meta);
    g.setIndex(index);
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  update(vehicle: Vehicle): void {
    let trail = this.trails.get(vehicle);
    if (!trail) this.trails.set(vehicle, (trail = vehicle.wheels.map(() => null)));
    vehicle.wheels.forEach((wheel, i) => {
      const last = (trail as (Vec3 | null)[])[i] ?? null;
      if (!wheel.grounded || wheel.slide < 0.25) {
        (trail as (Vec3 | null)[])[i] = null;
        return;
      }
      const now = { ...wheel.contact };
      if (!last) {
        (trail as (Vec3 | null)[])[i] = now;
        return;
      }
      const dx = now.x - last.x, dz = now.z - last.z, d = Math.hypot(dx, dz);
      if (d < SPACING) return;
      (trail as (Vec3 | null)[])[i] = now;
      // Standing water leaves no mark, and a big jump means the car was moved.
      if (d < 3 && !wheel.puddle) this.lay(last, now, (dz / d) * HALF_WIDTH, (-dx / d) * HALF_WIDTH, 0.35 + wheel.slide * 0.45);
    });
  }

  /** Burnt patch: strips crossing at one point. */
  scorch(at: Vec3, radius: number): void {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI, x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      this.lay({ x: at.x - x, y: at.y, z: at.z - z }, { x: at.x + x, y: at.y, z: at.z + z }, Math.sin(a) * radius * 0.4, -Math.cos(a) * radius * 0.4, 0.88);
    }
  }

  private lay(a: Vec3, b: Vec3, sx: number, sz: number, strength: number): void {
    const v = this.next * 4;
    this.next = (this.next + 1) % CAPACITY;
    const y = Math.max(a.y, b.y) + 0.045;
    this.position.setXYZ(v, a.x - sx, y, a.z - sz);
    this.position.setXYZ(v + 1, b.x - sx, y, b.z - sz);
    this.position.setXYZ(v + 2, b.x + sx, y, b.z + sz);
    this.position.setXYZ(v + 3, a.x + sx, y, a.z + sz);
    for (let i = 0; i < 4; i++) this.meta.setW(v + i, Math.round(strength * 255));
    this.position.needsUpdate = this.meta.needsUpdate = true;
  }
}
