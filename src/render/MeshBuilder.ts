import { BufferAttribute, BufferGeometry } from 'three';
import { hexToRgb, lerp, type Vec3 } from '../core/math';
import { SURFACES, type Surface } from './shaders/common';

export interface FaceStyle {
  color: string;
  surface?: Surface;
  /** Object id for outlines and fading. 0 means "scenery without an identity". */
  id?: number;
  outline?: boolean;
  /** 0 lit normally, 1 fully self-lit. */
  emissive?: number;
}

export interface BoxStyle extends FaceStyle {
  top?: Partial<FaceStyle>;
  /** Darkening at the foot of the walls, 0..1. */
  grounding?: number;
  rotY?: number;
  /** Leaves out the two sides that the camera never sees. For small things fixed to a wall. */
  seen?: boolean;
}

const MAX_EDGE = 12;
const GROUNDING_HEIGHT = 1.7;
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });

/** Few colours paint a whole city, so each is worked out once: three numbers up to 255. */
const known = new Map<string, readonly [number, number, number]>();
function rgbOf(color: string): readonly [number, number, number] {
  let rgb = known.get(color);
  if (!rgb) known.set(color, (rgb = hexToRgb(color).map((v) => Math.round(v * 255)) as [number, number, number]));
  return rgb;
}

/** Bakes many simple shapes into one mesh with colour, surface kind and object id per vertex. */
export class MeshBuilder {
  /** Room for this many corners. It doubles when they run out. */
  private room = 256;
  private corners = 0;
  private positions = new Float32Array(this.room * 3);
  private normals = new Float32Array(this.room * 3);
  private colors = new Uint8Array(this.room * 4);
  private meta = new Uint8Array(this.room * 4);
  private readonly indices: number[] = [];

  /**
   * Convex polygon, counter-clockwise seen from outside. Long quads are split: the GPU clips anything
   * that runs far off screen, and each clip moves the edge by a hair, which shows up as crawling.
   */
  face(points: readonly Vec3[], style: FaceStyle, occlusion: readonly number[] = []): void {
    if (points.length === 4) {
      const [a, b, c, d] = points as [Vec3, Vec3, Vec3, Vec3];
      const across = Math.ceil(Math.max(distance(a, b), distance(d, c)) / MAX_EDGE);
      const along = Math.ceil(Math.max(distance(b, c), distance(a, d)) / MAX_EDGE);
      if (across > 1 || along > 1) {
        const [oa = 0, ob = 0, oc = 0, od = 0] = occlusion;
        const at = (u: number, v: number): Vec3 => mix(mix(a, b, u), mix(d, c, u), v);
        const shade = (u: number, v: number): number => lerp(lerp(oa, ob, u), lerp(od, oc, u), v);
        for (let j = 0; j < along; j++) for (let i = 0; i < across; i++) {
          const u0 = i / across, u1 = (i + 1) / across, v0 = j / along, v1 = (j + 1) / along;
          this.polygon(
            [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], style,
            [shade(u0, v0), shade(u1, v0), shade(u1, v1), shade(u0, v1)],
          );
        }
        return;
      }
    }
    this.polygon(points, style, occlusion);
  }

  private polygon(points: readonly Vec3[], style: FaceStyle, occlusion: readonly number[]): void {
    const [a, b, c] = points as [Vec3, Vec3, Vec3];
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const size = Math.hypot(nx, ny, nz) || 1;
    nx /= size; ny /= size; nz /= size;
    const [r, g, bl] = rgbOf(style.color);
    const id = style.id ?? 0, glow = Math.round((style.emissive ?? 0) * 255);
    const flags = SURFACES[style.surface ?? 'plain'] + (style.outline ? 128 : 0);
    const first = this.corners;
    if (first + points.length > this.room) this.grow();
    const { positions, normals, colors, meta } = this;
    for (let i = 0, v = first * 3, c = first * 4; i < points.length; i++, v += 3, c += 4) {
      const p = points[i] as Vec3;
      positions[v] = p.x; positions[v + 1] = p.y; positions[v + 2] = p.z;
      normals[v] = nx; normals[v + 1] = ny; normals[v + 2] = nz;
      colors[c] = r; colors[c + 1] = g; colors[c + 2] = bl; colors[c + 3] = glow;
      meta[c] = flags; meta[c + 1] = id & 255; meta[c + 2] = id >> 8; meta[c + 3] = Math.round((occlusion[i] ?? 0) * 255);
    }
    this.corners += points.length;
    for (let i = 2; i < points.length; i++) this.indices.push(first, first + i - 1, first + i);
  }

  private grow(): void {
    this.room *= 2;
    const wider = <T extends Float32Array | Uint8Array>(old: T, fresh: T): T => {
      fresh.set(old);
      return fresh;
    };
    this.positions = wider(this.positions, new Float32Array(this.room * 3));
    this.normals = wider(this.normals, new Float32Array(this.room * 3));
    this.colors = wider(this.colors, new Uint8Array(this.room * 4));
    this.meta = wider(this.meta, new Uint8Array(this.room * 4));
  }

  /** Flat rectangle facing up. */
  slab(x0: number, z0: number, x1: number, z1: number, y: number, style: FaceStyle, occlusion: readonly number[] = []): void {
    this.face([{ x: x0, y, z: z0 }, { x: x0, y, z: z1 }, { x: x1, y, z: z1 }, { x: x1, y, z: z0 }], style, occlusion);
  }

  /** Box given by its base centre. The underside is never seen, so it is left out. */
  box(base: Vec3, sx: number, sy: number, sz: number, style: BoxStyle): void {
    const c = Math.cos(style.rotY ?? 0), s = Math.sin(style.rotY ?? 0);
    const at = (x: number, y: number, z: number): Vec3 => ({
      x: base.x + x * c + z * s, y: base.y + y, z: base.z + (z * c - x * s),
    });
    const hx = sx / 2, hz = sz / 2;
    const g = style.grounding ?? 0;
    // On tall walls the darkening stays near the ground, instead of dithering the whole face.
    const foot = g > 0 && sy > GROUNDING_HEIGHT * 1.5 ? GROUNDING_HEIGHT : sy;
    const wall = (ax: number, az: number, bx: number, bz: number): void => {
      this.face([at(ax, 0, az), at(bx, 0, bz), at(bx, foot, bz), at(ax, foot, az)], style, [g, g, 0, 0]);
      if (foot < sy) this.face([at(ax, foot, az), at(bx, foot, bz), at(bx, sy, bz), at(ax, sy, az)], style);
    };
    wall(-hx, hz, hx, hz);
    if (!style.seen) wall(hx, -hz, -hx, -hz);
    wall(hx, hz, hx, -hz);
    if (!style.seen) wall(-hx, -hz, -hx, hz);
    this.face([at(-hx, sy, hz), at(hx, sy, hz), at(hx, sy, -hz), at(-hx, sy, -hz)], { ...style, ...style.top });
  }

  cylinder(base: Vec3, r0: number, r1: number, height: number, sides: number, style: BoxStyle): void {
    const ring = (r: number, y: number, i: number): Vec3 => {
      const a = (i / sides) * Math.PI * 2;
      return { x: base.x + Math.sin(a) * r, y: base.y + y, z: base.z + Math.cos(a) * r };
    };
    const g = style.grounding ?? 0;
    const cap: Vec3[] = [];
    for (let i = 0; i < sides; i++) {
      this.face([ring(r0, 0, i), ring(r0, 0, i + 1), ring(r1, height, i + 1), ring(r1, height, i)], style, [g, g, 0, 0]);
      cap.push(ring(r1, height, i));
    }
    if (r1 > 0.01) this.face(cap, { ...style, ...style.top });
  }

  /** Pitched roof with its ridge along the longer side, plus gable ends in the wall style. */
  gable(x0: number, z0: number, x1: number, z1: number, y: number, rise: number, eave: number, roof: FaceStyle, wall: FaceStyle): void {
    const alongX = x1 - x0 >= z1 - z0;
    // Work in (u along ridge, w across) and map back.
    const [u0, u1, w0, w1] = alongX ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
    const at = (u: number, h: number, w: number): Vec3 => (alongX ? { x: u, y: h, z: w } : { x: w, y: h, z: u });
    const mid = (w0 + w1) / 2;
    const slope = rise / (mid - w0);
    const low = y - slope * eave;
    const put = (pts: Vec3[], style: FaceStyle): void => this.face(alongX ? pts : pts.reverse(), style);
    const ue0 = u0 - eave * 0.6, ue1 = u1 + eave * 0.6;
    put([at(ue0, low, w1 + eave), at(ue1, low, w1 + eave), at(ue1, y + rise, mid), at(ue0, y + rise, mid)], roof);
    put([at(ue1, low, w0 - eave), at(ue0, low, w0 - eave), at(ue0, y + rise, mid), at(ue1, y + rise, mid)], roof);
    put([at(u1, y, w1), at(u1, y, w0), at(u1, y + rise, mid)], wall);
    put([at(u0, y, w0), at(u0, y, w1), at(u0, y + rise, mid)], wall);
    // Thin fascia so the roof has an edge.
    const t = 0.18;
    put([at(ue0, low - t, w1 + eave), at(ue1, low - t, w1 + eave), at(ue1, low, w1 + eave), at(ue0, low, w1 + eave)], wall);
    put([at(ue1, low - t, w1 + eave), at(ue1, y + rise - t, mid), at(ue1, y + rise, mid), at(ue1, low, w1 + eave)], wall);
    put([at(ue1, y + rise - t, mid), at(ue1, low - t, w0 - eave), at(ue1, low, w0 - eave), at(ue1, y + rise, mid)], wall);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.positions.slice(0, this.corners * 3), 3));
    g.setAttribute('normal', new BufferAttribute(this.normals.slice(0, this.corners * 3), 3));
    g.setAttribute('aColor', new BufferAttribute(this.colors.slice(0, this.corners * 4), 4, true));
    g.setAttribute('aMeta', new BufferAttribute(this.meta.slice(0, this.corners * 4), 4, false));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}
