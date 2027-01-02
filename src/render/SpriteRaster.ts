import type { Vec3 } from '../core/math';
import { COS_PITCH, PPM, SIN_PITCH } from './PixelGrid';

/**
 * Turns small sculpted figures into pixel sprites. Each texel stores a palette region, a view-space
 * normal and a coverage flag instead of a colour, so one drawing can be relit and recoloured freely.
 */
export interface Blob {
  c: Vec3;
  /** Radii along the figure's own axes. */
  r: Vec3;
  region: number;
  /** Pulls the blob towards the viewer when resolving overlaps. */
  lift?: number;
  /** 0..1 noise on the surface normal, for foliage. */
  rough?: number;
  /** Lights the whole blob much alike, as if it all faced the viewer. For faces, which are only a few pixels wide. */
  even?: boolean;
}

export interface Figure {
  blobs: Blob[];
  /** Whole-body tilt about the figure's x axis, and the height it turns around. */
  pitch?: number;
  pivotY?: number;
  offset?: Vec3;
}

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
}

export const ball = (x: number, y: number, z: number, r: number, region: number, lift = 0): Blob =>
  ({ c: { x, y, z }, r: { x: r, y: r, z: r }, region, lift });

/** Rounded limb between two points. */
export const limb = (a: Vec3, b: Vec3, ra: number, rb: number, region: number, lift = 0): Blob[] => {
  const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const steps = Math.max(1, Math.ceil(length / (Math.min(ra, rb) * 0.7)));
  const out: Blob[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push(ball(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, ra + (rb - ra) * t, region, lift));
  }
  return out;
};

const SUB = 3;
const CREASE_DEPTH = 0.13;

export class SpriteAtlasData {
  readonly pixels: Uint8Array;
  constructor(readonly width: number, readonly height: number) {
    this.pixels = new Uint8Array(width * height * 4);
  }

  /**
   * Draws `figure`, turned by `yaw` (0 faces the viewer, rising towards screen right). Returns its depth, which
   * can be given as `behind` to draw something worn by it: parts the wearer hides are left out.
   */
  draw(figure: Figure, yaw: number, frame: Frame, behind?: Float32Array): Float32Array {
    const w = frame.width * SUB, h = frame.height * SUB;
    const depth = behind ? behind.slice() : new Float32Array(w * h).fill(Infinity);
    const region = new Uint8Array(w * h);
    const nx = new Float32Array(w * h), ny = new Float32Array(w * h);

    // Basis in (screen right, up, into the screen along the ground).
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(figure.pitch ?? 0), sp = Math.sin(figure.pitch ?? 0);
    const ax: V = [cy, 0, sy];
    const fwd: V = [sy, 0, -cy];
    const ay: V = [fwd[0] * sp, cp, fwd[2] * sp];
    const az: V = [fwd[0] * cp, -sp, fwd[2] * cp];
    const pivot = figure.pivotY ?? 0;
    const off = figure.offset ?? { x: 0, y: 0, z: 0 };
    const scale = PPM * SUB;

    let left = w, right = -1, low = h, high = -1;
    for (const b of figure.blobs) {
      const lx = b.c.x, ly = b.c.y - pivot, lz = b.c.z;
      const c: V = [
        ax[0] * (lx + off.x) + ay[0] * ly + az[0] * lz + fwd[0] * off.z,
        ay[1] * ly + az[1] * lz + pivot + off.y,
        ax[2] * (lx + off.x) + ay[2] * ly + az[2] * lz + fwd[2] * off.z,
      ];
      const px = c[0] * scale + frame.anchorX * SUB;
      const py = (c[1] * COS_PITCH + c[2] * SIN_PITCH) * scale + frame.anchorY * SUB;
      // How far the blob reaches on screen each way. Nothing outside that needs a look.
      const wide = Math.hypot(b.r.x * ax[0], b.r.y * ay[0], b.r.z * az[0]) * scale + 1;
      const tall = Math.hypot(b.r.x * (ax[1] * COS_PITCH + ax[2] * SIN_PITCH), b.r.y * (ay[1] * COS_PITCH + ay[2] * SIN_PITCH), b.r.z * (az[1] * COS_PITCH + az[2] * SIN_PITCH)) * scale + 1;
      const x0 = Math.max(0, Math.floor(px - wide)), x1 = Math.min(w - 1, Math.ceil(px + wide));
      const y0 = Math.max(0, Math.floor(py - tall)), y1 = Math.min(h - 1, Math.ceil(py + tall));
      left = Math.min(left, x0); right = Math.max(right, x1); low = Math.min(low, y0); high = Math.max(high, y1);
      // Along the view, the ray crosses each axis at the same rate everywhere.
      const { x: rx, y: ry, z: rz } = b.r;
      const dx = (-SIN_PITCH * ax[1] + COS_PITCH * ax[2]) / rx, dy = (-SIN_PITCH * ay[1] + COS_PITCH * ay[2]) / ry, dz = (-SIN_PITCH * az[1] + COS_PITCH * az[2]) / rz;
      const A = dx * dx + dy * dy + dz * dz;
      const centreDepth = -c[1] * SIN_PITCH + c[2] * COS_PITCH;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const u = (x + 0.5 - px) / scale, v = (y + 0.5 - py) / scale;
          // Ray from the blob centre plane along the view, measured in unit-sphere space.
          const o1 = v * COS_PITCH, o2 = v * SIN_PITCH;
          const ox = (u * ax[0] + o1 * ax[1] + o2 * ax[2]) / rx, oy = (u * ay[0] + o1 * ay[1] + o2 * ay[2]) / ry, oz = (u * az[0] + o1 * az[1] + o2 * az[2]) / rz;
          const B = ox * dx + oy * dy + oz * dz, C = -1 + ox * ox + oy * oy + oz * oz;
          const disc = B * B - A * C;
          if (disc < 0) continue;
          const t = (-B - Math.sqrt(disc)) / A;
          const d = centreDepth + t - (b.lift ?? 0);
          const at = y * w + x;
          if (d >= (depth[at] as number)) continue;
          const h1 = o1 - SIN_PITCH * t, h2 = o2 + COS_PITCH * t;
          const kx = (u * ax[0] + h1 * ax[1] + h2 * ax[2]) / (rx * rx), ky = (u * ay[0] + h1 * ay[1] + h2 * ay[2]) / (ry * ry), kz = (u * az[0] + h1 * az[1] + h2 * az[2]) / (rz * rz);
          const n0 = ax[0] * kx + ay[0] * ky + az[0] * kz, n1 = ax[1] * kx + ay[1] * ky + az[1] * kz, n2 = ax[2] * kx + ay[2] * ky + az[2] * kz;
          const size = Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2);
          let vx = n0 / size, vy = (n1 * COS_PITCH + n2 * SIN_PITCH) / size;
          if (b.rough) {
            const tx = Math.floor(x / SUB / 2) + frame.x, ty = Math.floor(y / SUB / 1.5) + frame.y;
            vx += (cellNoise(tx, ty) - 0.5) * 2 * b.rough;
            vy += (cellNoise(ty + 71, tx) - 0.5) * 2 * b.rough;
            const over = Math.hypot(vx, vy);
            if (over > 0.98) { vx *= 0.98 / over; vy *= 0.98 / over; }
          }
          if (b.even) { vx *= 0.3; vy = vy * 0.3 + 0.42; }
          depth[at] = d; region[at] = b.region; nx[at] = vx; ny[at] = vy;
        }
      }
    }
    this.reduce(frame, w, depth, region, nx, ny, [Math.floor(left / SUB), Math.floor(right / SUB), Math.floor(low / SUB), Math.floor(high / SUB)]);
    return depth;
  }

  /** Copies a frame left to right, for the directions that mirror one already drawn. */
  mirror(from: Frame, to: Frame): void {
    for (let y = 0; y < from.height; y++) for (let x = 0; x < from.width; x++) {
      const a = ((from.y + y) * this.width + from.x + x) * 4, b = ((to.y + y) * this.width + to.x + to.width - 1 - x) * 4;
      if (this.pixels[a + 3] === 0) continue;
      this.pixels.copyWithin(b, a, a + 4);
      this.pixels[b + 1] = 255 - (this.pixels[a + 1] as number);
    }
  }

  /** Majority vote per texel keeps edges hard, where averaging would smear regions together. */
  private reduce(frame: Frame, w: number, depth: Float32Array, region: Uint8Array, nx: Float32Array, ny: Float32Array, [left, right, low, high]: readonly [number, number, number, number]): void {
    const texelDepth = new Float32Array(frame.width * frame.height).fill(Infinity);
    const votes = new Uint8Array(16);
    for (let y = low; y <= high; y++) {
      for (let x = left; x <= right; x++) {
        votes.fill(0);
        let covered = 0, best = 0;
        for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
          const r = region[(y * SUB + j) * w + x * SUB + i] as number;
          if (r === 0) continue;
          covered++;
          votes[r] = (votes[r] as number) + 1;
          if ((votes[r] as number) > (votes[best] as number) || best === 0) best = r;
        }
        if (covered * 2 < SUB * SUB) continue;
        let sx = 0, sy = 0, sd = 0, n = 0;
        for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
          const at = (y * SUB + j) * w + x * SUB + i;
          if (region[at] !== best) continue;
          sx += nx[at] as number; sy += ny[at] as number; sd += depth[at] as number; n++;
        }
        texelDepth[y * frame.width + x] = sd / n;
        const o = ((frame.y + y) * this.width + frame.x + x) * 4;
        this.pixels[o] = best;
        this.pixels[o + 1] = Math.round((sx / n * 0.5 + 0.5) * 255);
        this.pixels[o + 2] = Math.round((sy / n * 0.5 + 0.5) * 255);
        this.pixels[o + 3] = 255;
      }
    }
    // Mark texels that sit well behind a neighbour, so limbs separate from the body.
    for (let y = low; y <= high; y++) for (let x = left; x <= right; x++) {
      const here = texelDepth[y * frame.width + x] as number;
      if (here === Infinity) continue;
      const step = (dx: number, dy: number): boolean => {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= frame.width || Y >= frame.height) return false;
        return here - (texelDepth[Y * frame.width + X] as number) > CREASE_DEPTH;
      };
      if (step(1, 0) || step(-1, 0) || step(0, 1)) this.pixels[((frame.y + y) * this.width + frame.x + x) * 4 + 3] = 128;
    }
  }
}

type V = [number, number, number];
const cellNoise = (x: number, y: number): number => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
