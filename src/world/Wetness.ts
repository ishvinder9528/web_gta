import { DataTexture, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { clamp } from '../core/math';
import { Rng } from '../core/Rng';

const SIZE = 256;
/** How far down the low-ground map water reaches when soaked. The surface shader uses it too. */
export const PUDDLE_COVER = 0.27;

/**
 * Tiling map of how low each spot lies. The shader draws puddles from it and gameplay samples the
 * same data, so a puddle you can see is always the puddle you drive or step through.
 */
export class Wetness {
  readonly span = 48;
  readonly data = new Uint8Array(SIZE * SIZE * 4);
  /** 0 dry, 1 soaked. */
  level = 1;

  constructor(seed: number) {
    const rng = new Rng(seed);
    const octaves = [9, 19, 37].map((cells) => ({ cells, grid: Array.from({ length: cells * cells }, () => rng.next()) }));
    const weights = [0.55, 0.32, 0.13];
    const raw = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      let v = 0;
      octaves.forEach(({ cells, grid }, i) => { v += tileNoise(grid, cells, x / SIZE, y / SIZE) * (weights[i] as number); });
      raw[y * SIZE + x] = v;
    }
    // Rank-normalise, so "36% cover" really means 36% of the ground.
    const order = Float32Array.from(raw).sort();
    raw.forEach((v, i) => {
      let lo = 0, hi = order.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((order[mid] as number) < v) lo = mid + 1; else hi = mid;
      }
      // Stretched so most puddles are shallow patches rather than a flooded map.
      const rank = Math.pow(lo / order.length, 2.2);
      this.data.set([Math.round(rank * 255), 0, 0, 255], i * 4);
    });
  }

  texture(): DataTexture {
    const t = new DataTexture(this.data as Uint8Array<ArrayBuffer>, SIZE, SIZE, RGBAFormat, UnsignedByteType);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = t.magFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  isPuddle(x: number, z: number): boolean {
    return this.sample(x, z) > 1 - this.level * PUDDLE_COVER;
  }

  /** 0 dry, up to 0.5 damp, 1 in a puddle. */
  at(x: number, z: number): number {
    return this.isPuddle(x, z) ? 1 : clamp(this.level * 0.5, 0, 0.5);
  }

  private sample(x: number, z: number): number {
    const u = (x / this.span) * SIZE - 0.5, v = (z / this.span) * SIZE - 0.5;
    const x0 = Math.floor(u), y0 = Math.floor(v);
    const fx = u - x0, fy = v - y0;
    const at = (i: number, j: number): number => {
      const X = ((i % SIZE) + SIZE) % SIZE, Y = ((j % SIZE) + SIZE) % SIZE;
      return this.data[(Y * SIZE + X) * 4] as number;
    };
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
    const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
    return (top * (1 - fy) + bottom * fy) / 255;
  }
}

function tileNoise(grid: number[], cells: number, u: number, v: number): number {
  const x = u * cells, y = v * cells;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const s = (t: number): number => t * t * (3 - 2 * t);
  const fx = s(x - x0), fy = s(y - y0);
  const g = (i: number, j: number): number => grid[(j % cells) * cells + (i % cells)] as number;
  return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
}
