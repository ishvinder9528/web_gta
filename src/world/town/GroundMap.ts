import { SURFACES, type Surface } from '../../render/shaders/common';
import type { Rect } from '../Kit';

/** What a square metre is used for. Higher numbers win when uses overlap. */
export const USE = { water: 0, open: 1, built: 2, reserved: 3, pavement: 4, lane: 5, road: 6 } as const;

const NAMES = Object.keys(SURFACES) as Surface[];

/** One-metre map of the town: what each spot is used for and made of. Lookups cost the same anywhere. */
export class GroundMap {
  readonly width: number;
  readonly depth: number;
  readonly use: Uint8Array;
  private readonly land: Uint8Array;
  private readonly surface: Uint8Array;

  /** Places people come to look at. Nothing tall is built where it would hide them. */
  readonly sights: Rect[] = [];

  constructor(readonly bounds: Rect) {
    this.width = bounds.max[0] - bounds.min[0];
    this.depth = bounds.max[1] - bounds.min[1];
    this.use = new Uint8Array(this.width * this.depth);
    this.land = new Uint8Array(this.width * this.depth);
    this.surface = new Uint8Array(this.width * this.depth);
  }

  private index(x: number, z: number): number {
    const i = Math.floor(x) - this.bounds.min[0], j = Math.floor(z) - this.bounds.min[1];
    return i < 0 || j < 0 || i >= this.width || j >= this.depth ? -1 : j * this.width + i;
  }

  useAt(x: number, z: number): number {
    return this.use[this.index(x, z)] ?? USE.water;
  }

  isLand(x: number, z: number): boolean {
    return this.land[this.index(x, z)] === 1;
  }

  surfaceAt(x: number, z: number): Surface {
    return NAMES[this.surface[this.index(x, z)] ?? 0] ?? 'plain';
  }

  addLand(r: Rect, surface: Surface): void {
    this.each(r.min[0], r.min[1], r.max[0], r.max[1], (i) => {
      this.land[i] = 1;
      this.use[i] = USE.open;
      this.surface[i] = SURFACES[surface];
    });
  }

  /** Claims every square metre a rectangle touches. */
  mark(r: Rect, use: number, surface?: Surface): void {
    this.each(r.min[0], r.min[1], Math.ceil(r.max[0]), Math.ceil(r.max[1]), (i) => this.claim(i, use, surface));
  }

  /** Everything within `reach` of a line. */
  markLine(ax: number, az: number, bx: number, bz: number, reach: number, use: number, surface?: Surface): void {
    const dx = bx - ax, dz = bz - az, d2 = dx * dx + dz * dz || 1;
    this.each(Math.min(ax, bx) - reach, Math.min(az, bz) - reach, Math.max(ax, bx) + reach, Math.max(az, bz) + reach, (i, x, z) => {
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / d2));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < reach - 0.01) this.claim(i, use, surface);
    });
  }

  /** True when every square metre in a rectangle passes. */
  every(r: Rect, margin: number, test: (use: number) => boolean): boolean {
    for (let z = Math.floor(r.min[1] - margin); z < r.max[1] + margin; z++) {
      for (let x = Math.floor(r.min[0] - margin); x < r.max[0] + margin; x++) if (!test(this.useAt(x + 0.5, z + 0.5))) return false;
    }
    return true;
  }

  private claim(i: number, use: number, surface?: Surface): void {
    if (use < (this.use[i] as number)) return;
    this.use[i] = use;
    if (surface) this.surface[i] = SURFACES[surface];
  }

  private each(x0: number, z0: number, x1: number, z1: number, visit: (i: number, x: number, z: number) => void): void {
    for (let z = Math.floor(z0) + 0.5; z < z1; z++) for (let x = Math.floor(x0) + 0.5; x < x1; x++) {
      const i = this.index(x, z);
      if (i >= 0) visit(i, x, z);
    }
  }
}
