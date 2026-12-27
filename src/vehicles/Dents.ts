import type { BufferAttribute, BufferGeometry } from 'three';
import type { Vec3 } from '../core/math';
import { DAMAGE } from './VehicleData';

/** Same number for the same point, so faces that share a corner stay joined. */
const grain = (x: number, y: number, z: number): number => {
  const s = Math.sin(Math.round(x * 97) * 12.99 + Math.round(y * 89) * 78.23 + Math.round(z * 83) * 37.72) * 43758.55;
  return s - Math.floor(s);
};

/** Bends and scorches one mesh, and can put it back as it was. */
export class Dents {
  private readonly position: BufferAttribute;
  private readonly normal: BufferAttribute;
  private readonly color: BufferAttribute;
  private readonly original: { position: Float32Array; normal: Float32Array; color: Uint8Array };
  private changed = false;

  constructor(private readonly geometry: BufferGeometry) {
    this.position = geometry.getAttribute('position') as BufferAttribute;
    this.normal = geometry.getAttribute('normal') as BufferAttribute;
    this.color = geometry.getAttribute('aColor') as BufferAttribute;
    this.original = {
      position: (this.position.array as Float32Array).slice(), normal: (this.normal.array as Float32Array).slice(), color: (this.color.array as Uint8Array).slice(),
    };
  }

  /** Pushes everything near `at` along `way`. Both are in the mesh's own space. */
  press(at: Vec3, way: Vec3, depth: number, radius: number): void {
    const p = this.position.array as Float32Array, o = this.original.position;
    let moved = false;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] as number, y = p[i + 1] as number, z = p[i + 2] as number;
      const d = Math.hypot(x - at.x, (y - at.y) * 0.7, z - at.z);
      if (d >= radius) continue;
      const k = depth * (1 - d / radius) * (0.45 + 1.1 * grain(x, y, z));
      const next = [x + way.x * k, y + way.y * k - k * 0.25, z + way.z * k];
      // Metal only gives so far, however many times it is hit.
      const off = next.map((v, a) => v - (o[i + a] as number)), size = Math.hypot(...off), most = Math.min(1, DAMAGE.dentMax / Math.max(size, 1e-6));
      for (let a = 0; a < 3; a++) p[i + a] = (o[i + a] as number) + (off[a] as number) * most;
      moved = true;
    }
    if (moved) this.finish();
  }

  /** Changes one colour for another, for good. */
  repaint(from: readonly number[], to: readonly number[]): void {
    for (const c of [this.original.color, this.color.array as Uint8Array]) for (let i = 0; i < c.length; i += 4) {
      if (from.every((v, k) => c[i + k] === v)) for (let k = 0; k < 3; k++) c[i + k] = to[k] as number;
    }
    this.color.needsUpdate = true;
  }

  /** Crumples all of it and burns off the paint. */
  scorch(): void {
    const p = this.position.array as Float32Array, c = this.color.array as Uint8Array;
    for (let i = 0; i < p.length; i += 3) {
      const g = grain(p[i] as number, p[i + 1] as number, p[i + 2] as number);
      p[i] = (p[i] as number) * (0.97 - g * 0.07);
      p[i + 1] = (p[i + 1] as number) * (0.95 - g * 0.14);
    }
    for (let i = 0; i < c.length; i += 4) {
      const grey = ((c[i] as number) + (c[i + 1] as number) + (c[i + 2] as number)) / 3;
      c[i] = 28 + grey * 0.3;
      c[i + 1] = 28 + grey * 0.26;
      c[i + 2] = 40 + grey * 0.24;
      c[i + 3] = 0;
    }
    this.color.needsUpdate = true;
    this.finish();
  }

  restore(): void {
    if (!this.changed) return;
    this.changed = false;
    (this.position.array as Float32Array).set(this.original.position);
    (this.normal.array as Float32Array).set(this.original.normal);
    (this.color.array as Uint8Array).set(this.original.color);
    this.position.needsUpdate = this.normal.needsUpdate = this.color.needsUpdate = true;
  }

  /** Flat shading reads the normal from the last corner of each triangle, so each can have its own. */
  private finish(): void {
    this.changed = true;
    const p = this.position, index = this.geometry.index as BufferAttribute;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a);
      const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a);
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, n = Math.hypot(nx, ny, nz);
      if (n > 1e-7) this.normal.setXYZ(c, nx / n, ny / n, nz / n);
    }
    this.position.needsUpdate = this.normal.needsUpdate = true;
  }
}
