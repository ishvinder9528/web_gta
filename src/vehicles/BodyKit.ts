import type { BufferGeometry } from 'three';
import { hexToRgb, type Vec3 } from '../core/math';
import { MeshBuilder, type FaceStyle } from '../render/MeshBuilder';
import { pixels, widthOf, write } from '../world/town/Signs';
import type { VehicleSpec, WheelLayout } from './VehicleData';

/** One slice across the vehicle: position along it, height range, and half-width at the bottom and top. */
export interface Slice {
  z: number;
  low: number;
  high: number;
  wide: number;
  narrow: number;
}

/** A piece that can break off. Drawn in the vehicle's own space until then. */
export interface LoosePart {
  geometry: BufferGeometry;
  mass: number;
  centre: Vec3;
  half: Vec3;
  /** Rolls when it lands. */
  round?: boolean;
}

export interface VehicleGeometry {
  body: BufferGeometry;
  brakeLights: BufferGeometry;
  wheel: LoosePart | null;
  parts: LoosePart[];
  /** Whoever can be seen inside when it is being driven: somebody from the street, or Zoya. */
  crew: { street: BufferGeometry; zoya: BufferGeometry } | null;
}

export interface CabinShape {
  /** Ends of the glasshouse at its foot, and of the roof. */
  rear: number;
  front: number;
  roofRear: number;
  roofFront: number;
  base: number;
  top: number;
  /** Half-width at the foot and at the roof. */
  belt: number;
  roof: number;
  /** Side windows, as shares of the length. */
  windows: readonly (readonly [number, number])[];
  roofStyle?: FaceStyle;
  /** Leaves the rear window out. */
  solidRear?: boolean;
}

export const GLASS = '#35586f', CHROME = '#d9ded0', DARK = '#2c3044', RUBBER = '#30303f';
const GLINT = '#6f9fb4';
/** What shows of somebody through a window. */
export interface Look {
  shirt: string;
  skin: string;
  hair: string;
}
const ZOYA: Look = { shirt: '#eeb02e', skin: '#c98657', hair: '#2a2136' };
const LOOKS: readonly Look[] = [
  { shirt: '#f4efe0', skin: '#a96a42', hair: '#1f1a2b' }, { shirt: '#8fb4c8', skin: '#c98f62', hair: '#2f4f9f' }, { shirt: '#b89a62', skin: '#8a5434', hair: '#1f1a2b' },
  { shirt: '#e0558a', skin: '#c98f62', hair: '#1f1a2b' }, { shirt: '#5b8fc8', skin: '#b87a4c', hair: '#e8702a' }, { shirt: '#c9503c', skin: '#a96a42', hair: '#8a8488' }, { shirt: '#3f8f6a', skin: '#d8a27a', hair: '#2e1d1c' },
];
const AXLE: Vec3 = { x: 0, y: 0, z: 0 };
/** Longest face edge, so that dents have corners to move. */
const PATCH = 0.7;

export const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const between = (a: Vec3, b: Vec3, t: number): Vec3 => v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function blend(a: string, b: string, t: number): string {
  const p = hexToRgb(a), q = hexToRgb(b);
  return `#${p.map((c, i) => Math.round((c + ((q[i] as number) - c) * t) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** Drawing tools for one vehicle: painted shells, glasshouses, trim, lamps and parts that come off. */
export class BodyKit {
  readonly L: number;
  readonly W: number;
  readonly H: number;
  readonly paint: FaceStyle;
  readonly shade: FaceStyle;
  /** The same paint where it lies flat and catches the sky, and where it turns under. */
  readonly bright: FaceStyle;
  readonly dull: FaceStyle;
  readonly glass: FaceStyle;
  private m = new MeshBuilder();
  private readonly body = this.m;
  private readonly lights = new MeshBuilder();
  private readonly inside = { street: new MeshBuilder(), zoya: new MeshBuilder() };
  private peopled = false;
  private readonly parts: LoosePart[] = [];
  /** A point inside whatever is being drawn. Faces turn away from it. */
  private middle: Vec3;

  constructor(readonly spec: VehicleSpec, readonly color: string, readonly id: number) {
    this.L = spec.size.length / 2;
    this.W = spec.size.width / 2;
    this.H = spec.size.height;
    this.paint = { color, id, outline: true };
    this.shade = { color: DARK, id, outline: true };
    this.bright = { color: blend(color, '#fff6e0', 0.24), id, outline: true };
    this.dull = { color: blend(color, '#2a2440', 0.26), id };
    this.glass = { color: GLASS, surface: 'glass', id };
    this.middle = v(0, this.H * 0.45, 0);
  }

  /** Everything drawn inside `draw` becomes one piece that can break off. */
  loose(mass: number, draw: () => void): void {
    this.m = new MeshBuilder();
    draw();
    this.parts.push(measure(this.m.build(), mass));
    this.m = this.body;
  }

  /** Four-cornered panel facing outwards, cut into patches small enough to dent. */
  panel(a: Vec3, b: Vec3, c: Vec3, d: Vec3, style: FaceStyle, middle = this.middle): void {
    const nu = Math.max(1, Math.ceil(Math.max(apart(a, b), apart(d, c)) / PATCH)), nv = Math.max(1, Math.ceil(Math.max(apart(b, c), apart(a, d)) / PATCH));
    const at = (i: number, j: number): Vec3 => between(between(a, b, i / nu), between(d, c, i / nu), j / nv);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) outward(this.m, [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], style, middle);
  }

  /** Draws people inside, once as anybody and once with Zoya at the wheel. `n` tells one seat from the next. */
  crew(draw: (look: (n: number) => Look) => void): void {
    const main = this.m;
    this.peopled = true;
    for (const who of ['street', 'zoya'] as const) {
      this.m = this.inside[who];
      draw((n) => (n === 0 && who === 'zoya' ? ZOYA : LOOKS[(this.id * 3 + n * 5) % LOOKS.length] as Look));
    }
    this.m = main;
  }

  /** Joins slices into a closed shell with rounded shoulders, with its own colour on top if wanted. */
  loft(slices: Slice[], style: FaceStyle, top = style): void {
    const low = (s: Slice, side: number): Vec3 => v(side * s.wide, s.low, s.z);
    // Big shells are rounded off along the top edge. Small ones would only lose their shape.
    const round = (s: Slice): number => (s.narrow > 0.45 ? Math.min(0.1, (s.high - s.low) * 0.3) : 0);
    const shoulder = (s: Slice, side: number): Vec3 => v(side * (s.wide + (s.narrow - s.wide) * (1 - round(s) / (s.high - s.low))), s.high - round(s), s.z);
    const high = (s: Slice, side: number): Vec3 => v(side * (s.narrow - round(s) * 1.1), s.high, s.z);
    const first = slices[0] as Slice, last = slices[slices.length - 1] as Slice;
    const mid = v(0, (first.low + first.high + last.low + last.high) / 4, (first.z + last.z) / 2);
    for (let i = 1; i < slices.length; i++) {
      const a = slices[i - 1] as Slice, b = slices[i] as Slice;
      for (const side of [1, -1]) {
        this.panel(low(a, side), low(b, side), shoulder(b, side), shoulder(a, side), style, mid);
        if (round(a) > 0 || round(b) > 0) this.panel(shoulder(a, side), shoulder(b, side), high(b, side), high(a, side), top === style && style === this.paint ? this.bright : top, v(0, (a.low + b.low) / 2, mid.z));
      }
      this.panel(high(a, 1), high(b, 1), high(b, -1), high(a, -1), top, v(0, -9, a.z));
      this.panel(low(a, 1), low(b, 1), low(b, -1), low(a, -1), this.shade, v(0, 9, a.z));
    }
    for (const s of [first, last]) {
      this.panel(low(s, 1), low(s, -1), shoulder(s, -1), shoulder(s, 1), style, mid);
      if (round(s) > 0) this.panel(shoulder(s, 1), shoulder(s, -1), high(s, -1), high(s, 1), style, mid);
    }
  }

  /** Box with an underside, given by its middle. `lean` tips it back from the vertical. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, style: FaceStyle, lean = 0): void {
    const c = Math.cos(lean), s = Math.sin(lean);
    const at = (i: number, j: number, k: number): Vec3 => {
      const py = (j * sy) / 2, pz = (k * sz) / 2;
      return v(x + (i * sx) / 2, y + py * c + pz * s, z + pz * c - py * s);
    };
    const mid = v(x, y, z);
    for (const i of [1, -1]) this.panel(at(i, -1, -1), at(i, -1, 1), at(i, 1, 1), at(i, 1, -1), style, mid);
    for (const j of [1, -1]) this.panel(at(-1, j, -1), at(1, j, -1), at(1, j, 1), at(-1, j, 1), style, mid);
    for (const k of [1, -1]) this.panel(at(-1, -1, k), at(1, -1, k), at(1, 1, k), at(-1, 1, k), style, mid);
  }

  /** The same box on both sides. */
  pair(x: number, y: number, z: number, sx: number, sy: number, sz: number, style: FaceStyle): void {
    for (const side of [1, -1]) this.box(side * x, y, z, sx, sy, sz, style);
  }

  /** Dark arches over the wheels, and a sill below the doors. Both sit just proud of the flanks. */
  arches(x: number, sill: number, color = DARK): void {
    const w = this.spec.wheels;
    if (!w) return;
    const ends = [w.front, w.rear], r = w.radius * 1.28, steps = 7;
    for (const side of [1, -1]) {
      for (const z of ends) for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI, b = ((i + 1) / steps) * Math.PI, rim = (t: number, k: number): Vec3 => v(side * (x + 0.012), w.radius + Math.sin(t) * r * k, z + Math.cos(t) * r * k);
        outward(this.m, [rim(a, 0.55), rim(a, 1), rim(b, 1), rim(b, 0.55)], { color, id: this.id }, v(0, w.radius, z));
      }
      this.panel(v(side * (x + 0.01), sill, w.rear + r), v(side * (x + 0.01), sill, w.front - r), v(side * (x + 0.01), sill + 0.11, w.front - r), v(side * (x + 0.01), sill + 0.11, w.rear + r), this.dull);
    }
  }

  /** A word across the front or the back, read from outside. */
  word(text: string, y: number, z: number, size: number, color: string, glow = 0): void {
    const way = z > 0 ? 1 : -1;
    write({ m: this.m }, text, v(0, y, z), v(way, 0, 0), v(0, 1, 0), size, { color, id: this.id, emissive: glow });
  }

  /** How wide a word comes out. */
  wide(text: string, size: number): number {
    return widthOf(pixels(text)) * size;
  }

  brake(x: number, y: number, z: number, sx: number, sy: number): void {
    this.pair(x, y, z, sx, sy, 0.1, { color: '#8d2f2c', id: this.id });
    const main = this.m;
    this.m = this.lights;
    this.pair(x, y, z - 0.02, sx + 0.03, sy + 0.02, 0.12, { color: '#ff5a48', id: this.id, emissive: 1 });
    this.m = main;
  }

  headlamps(x: number, y: number, z: number, sx = 0.26, sy = 0.16): void {
    this.pair(x, y, z, sx, sy, 0.1, { color: '#fff0b8', id: this.id, emissive: 0.9 });
  }

  /** Painted frame and roof with glass set just proud of it. */
  cabin(c: CabinShape): void {
    const at = (u: number, h: number, side: number, out = 0): Vec3 => {
      // u runs from the rear window to the windscreen, h from the foot to the roof.
      const low = c.rear + (c.front - c.rear) * u, high = c.roofRear + (c.roofFront - c.roofRear) * u;
      return v(side * (c.belt + (c.roof - c.belt) * h + out), c.base + (c.top - c.base) * h, low + (high - low) * h);
    };
    const mid = v(0, (c.base + c.top) / 2, (c.rear + c.front) / 2);
    for (const side of [1, -1]) {
      this.panel(at(0, 0, side), at(1, 0, side), at(1, 1, side), at(0, 1, side), this.paint, mid);
      for (const [a, b] of c.windows) this.panel(at(a, 0.12, side, 0.012), at(b, 0.12, side, 0.012), at(b, 0.84, side, 0.012), at(a, 0.84, side, 0.012), this.glass, mid);
    }
    this.panel(at(0, 1, 1), at(1, 1, 1), at(1, 1, -1), at(0, 1, -1), c.roofStyle ?? this.bright, mid);
    // Gutters along the roof, and a pillar at each end.
    for (const side of [1, -1]) this.panel(at(0, 0.93, side, 0.02), at(1, 0.93, side, 0.02), at(1, 1, side, 0.02), at(0, 1, side, 0.02), c.roofStyle ?? this.dull, mid);
    const pane = (u: number, out: number, style: FaceStyle, lo: number, hi: number, inset: number): void => {
      const p = [at(u, lo, 1, -inset), at(u, lo, -1, -inset), at(u, hi, -1, -inset), at(u, hi, 1, -inset)] as [Vec3, Vec3, Vec3, Vec3];
      for (const q of p) q.z += out;
      this.panel(...p, style, mid);
    };
    pane(1, 0, this.paint, 0, 1, 0);
    pane(0, 0, this.paint, 0, 1, 0);
    pane(1, 0.02, this.glass, 0.1, 0.9, 0.07);
    if (!c.solidRear) pane(0, -0.02, this.glass, 0.14, 0.86, 0.09);
    // Light lying across the glass, and the wipers at rest.
    const screen = (x: number, h: number, out: number): Vec3 => { const p = at(1, h, 1); return v(x, p.y, p.z + out); };
    const on = (x0: number, x1: number, h0: number, h1: number, out: number, style: FaceStyle, slant = 0): void => this.panel(screen(x0, h0, out), screen(x1, h0, out), screen(x1 + slant, h1, out), screen(x0 + slant, h1, out), style, mid);
    const glint: FaceStyle = { color: GLINT, surface: 'glass', id: this.id };
    on(c.belt * 0.3, c.belt * 0.46, 0.14, 0.86, 0.03, glint, -c.belt * 0.3);
    for (const x of [0.08, -c.belt * 0.62]) on(x, x + c.belt * 0.5, 0.1, 0.16, 0.035, { color: DARK, id: this.id });
    for (const side of [1, -1]) for (const [a, b] of c.windows) {
      const w = (b - a) * 0.16, u = a + (b - a) * 0.3;
      this.panel(at(u, 0.14, side, 0.018), at(u + w, 0.14, side, 0.018), at(u + w * 2, 0.82, side, 0.018), at(u + w, 0.82, side, 0.018), glint, mid);
    }
    // Whoever is inside shows through the glass. The wheel is on the right, as it should be.
    this.crew((look) => {
      const tall = (c.top - c.base) * 0.8, head = Math.min(0.5, 0.3 / tall), sit = 0.34, seat = -c.belt * 0.46;
      const paint = (color: string): FaceStyle => ({ color: blend(color, GLASS, 0.22), id: this.id });
      const d = look(0);
      on(seat - 0.25, seat + 0.25, 0.12, sit + 0.02, 0.045, paint(d.shirt));
      on(seat - 0.12, seat + 0.12, sit, sit + head * 0.72, 0.05, paint(d.skin));
      on(seat - 0.14, seat + 0.14, sit + head * 0.62, sit + head, 0.055, paint(d.hair));
      const last = c.windows.length - 1;
      c.windows.forEach(([a, b], i) => {
        const n = i === last ? 0 : i + 1, long = c.front - c.rear, u = a + (b - a) * (i === last ? 0.62 : 0.5);
        // Cars carry only the driver. Anything with a row of windows has passengers, though not in every seat.
        if (n > 0 && (last < 3 || (this.id + i * 3) % 4 === 0)) return;
        const p = look(n), low = c.solidRear ? 0.3 : 0.14, half = Math.min(0.13 / long, (b - a) * 0.34);
        for (const side of [1, -1]) {
          const patch = (w: number, h0: number, h1: number, out: number, color: string): void => this.panel(at(u - w, h0, side, out), at(u + w, h0, side, out), at(u + w, h1, side, out), at(u - w, h1, side, out), paint(color), mid);
          patch(Math.min(half * 1.5, (b - a) * 0.45), low, sit, 0.03, p.shirt);
          patch(half, sit - 0.02, sit + head * 0.7, 0.034, p.skin);
          patch(half * 1.1, sit + head * 0.6, sit + head, 0.038, p.hair);
        }
      });
    });
  }

  build(): VehicleGeometry {
    const w = this.spec.wheels;
    return { body: this.body.build(), brakeLights: this.lights.build(), wheel: w && buildWheel(w, this.id + 1), parts: this.parts, crew: this.peopled ? { street: this.inside.street.build(), zoya: this.inside.zoya.build() } : null };
  }
}

function measure(geometry: BufferGeometry, mass: number): LoosePart {
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  if (!b) throw new Error('Empty vehicle part');
  const half = (lo: number, hi: number): number => Math.max(0.05, (hi - lo) / 2);
  return {
    geometry, mass,
    centre: v((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2),
    half: v(half(b.min.x, b.max.x), half(b.min.y, b.max.y), half(b.min.z, b.max.z)),
  };
}

/** Wheel about its own axle along x, with five spokes on the hub so that spin is visible. */
function buildWheel({ radius: r, width }: WheelLayout, id: number): LoosePart {
  const m = new MeshBuilder(), half = width / 2, sides = 15;
  const rim = (radius: number, i: number, x: number): Vec3 => {
    const a = (i / sides) * Math.PI * 2;
    return v(x, Math.cos(a) * radius, Math.sin(a) * radius);
  };
  const tyre: FaceStyle = { color: RUBBER, id, outline: true };
  for (let i = 0; i < sides; i++) {
    outward(m, [rim(r, i, -half), rim(r, i, half), rim(r, i + 1, half), rim(r, i + 1, -half)], tyre, AXLE);
    for (const side of [1, -1]) {
      const x = side * half, hub: FaceStyle = { color: i % 3 === 0 ? '#4a5060' : CHROME, id };
      outward(m, [rim(r, i, x), rim(r, i + 1, x), rim(r * 0.62, i + 1, x), rim(r * 0.62, i, x)], tyre, AXLE);
      outward(m, [v(x, 0, 0), rim(r * 0.62, i, x), rim(r * 0.62, i + 1, x)], hub, AXLE);
    }
  }
  return { ...measure(m.build(), 14), round: true };
}

/** Adds a face turned outwards, away from `middle`. */
function outward(m: MeshBuilder, points: Vec3[], style: FaceStyle, middle: Vec3): void {
  const [a, b, c] = points as [Vec3, Vec3, Vec3];
  const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
  const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
  const nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const out = (a.x - middle.x) * nx + (a.y - middle.y) * ny + (a.z - middle.z) * nz;
  m.face(out >= 0 ? points : [...points].reverse(), style);
}
