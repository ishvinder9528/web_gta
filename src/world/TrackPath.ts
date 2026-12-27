import { clamp, type Vec3 } from '../core/math';
import type { MeshBuilder } from '../render/MeshBuilder';

type Pair = [number, number];

export interface TrackData {
  width: number;
  color: string;
  /** Closed loop of control points, in driving order. The first is the start line. */
  points: Pair[];
}

export interface TrackPoint {
  x: number;
  z: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
  /** Distance from the start line. */
  s: number;
  /** Signed 1/radius. Positive turns left for the driver. */
  bend: number;
}

const SPACING = 2;
const FINE = 40;

/** Closed road loop through control points. Draws itself and answers "where am I on it". */
export class TrackPath {
  readonly points: TrackPoint[] = [];
  readonly length: number;
  readonly width: number;

  constructor(private readonly data: TrackData) {
    this.width = data.width;
    const n = data.points.length;
    const control = (i: number): Pair => data.points[(i + n) % n] as Pair;
    const fine: Pair[] = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < FINE; k++) {
      const [a, b, c, d] = [control(i - 1), control(i), control(i + 1), control(i + 2)];
      fine.push([spline(a[0], b[0], c[0], d[0], k / FINE), spline(a[1], b[1], c[1], d[1], k / FINE)]);
    }
    const steps = fine.map((p, i) => {
      const q = fine[(i + 1) % fine.length] as Pair;
      return Math.hypot(q[0] - p[0], q[1] - p[1]);
    });
    this.length = steps.reduce((a, b) => a + b, 0);

    // Walk the fine curve and drop points at even spacing.
    const count = Math.round(this.length / SPACING), gap = this.length / count;
    let walked = 0;
    fine.forEach((p, i) => {
      const q = fine[(i + 1) % fine.length] as Pair, step = steps[i] as number;
      while (this.points.length < count && this.points.length * gap < walked + step) {
        const s = this.points.length * gap, t = (s - walked) / step;
        this.points.push({ x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t, tx: 0, tz: 1, s, bend: 0 });
      }
      walked += step;
    });
    this.points.forEach((p, i) => {
      const a = this.at(i - 1), b = this.at(i + 1), d = Math.hypot(b.x - a.x, b.z - a.z);
      p.tx = (b.x - a.x) / d;
      p.tz = (b.z - a.z) / d;
    });
    this.points.forEach((p, i) => {
      const a = this.at(i - 1), b = this.at(i + 1);
      p.bend = Math.asin(clamp(a.tz * b.tx - a.tx * b.tz, -1, 1)) / (2 * gap);
    });
  }

  at(i: number): TrackPoint {
    const n = this.points.length;
    return this.points[((i % n) + n) % n] as TrackPoint;
  }

  /** Point a given distance past the start line. */
  along(s: number): TrackPoint {
    return this.at(Math.round((s / this.length) * this.points.length));
  }

  /** Closest place on the centre line: distance round the lap, and offset to the driver's left. */
  locate(x: number, z: number): { s: number; offset: number } {
    let best = this.at(0), least = Infinity;
    for (const p of this.points) {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < least) {
        least = d;
        best = p;
      }
    }
    const dx = x - best.x, dz = z - best.z;
    const s = best.s + dx * best.tx + dz * best.tz;
    return { s: ((s % this.length) + this.length) % this.length, offset: dx * best.tz - dz * best.tx };
  }

  covers(x: number, z: number): boolean {
    return this.points.some((p) => {
      const dx = x - p.x, dz = z - p.z;
      return Math.abs(dx * p.tx + dz * p.tz) <= SPACING && Math.abs(dx * p.tz - dz * p.tx) <= this.width / 2;
    });
  }

  paint(m: MeshBuilder): void {
    const half = this.width / 2;
    const place = (p: TrackPoint, left: number, ahead: number, y: number): Vec3 =>
      ({ x: p.x + p.tz * left + p.tx * ahead, y, z: p.z - p.tx * left + p.tz * ahead });
    const strip = (i: number, right: number, left: number, y: number, color: string, surface: 'asphalt' | 'paint'): void => {
      const a = this.at(i), b = this.at(i + 1);
      m.face([place(a, right, 0, y), place(b, right, 0, y), place(b, left, 0, y), place(a, left, 0, y)], { color, surface });
    };
    this.points.forEach(({ bend }, i) => {
      strip(i, -half, half, 0.02, this.data.color, 'asphalt');
      strip(i, half - 0.46, half - 0.3, 0.03, '#d9d6bb', 'paint');
      strip(i, 0.3 - half, 0.46 - half, 0.03, '#d9d6bb', 'paint');
      if (i % 3 === 0) strip(i, -0.08, 0.08, 0.03, '#e9c56a', 'paint');
      // Striped edging on the inside of real corners.
      if (Math.abs(bend) > 1 / 38) {
        const color = i % 2 === 0 ? '#c9503c' : '#e8e0c4';
        if (bend > 0) strip(i, half - 0.05, half + 0.75, 0.034, color, 'paint');
        else strip(i, -half - 0.75, 0.05 - half, 0.034, color, 'paint');
      }
    });
    // Chequered start line.
    const start = this.at(0), size = 0.8, squares = Math.floor((this.width - 1.2) / size);
    for (let row = 0; row < 2; row++) for (let k = 0; k < squares; k++) {
      const w = (k - squares / 2) * size, f = row * size;
      m.face(
        [place(start, w, f, 0.036), place(start, w, f + size, 0.036), place(start, w + size, f + size, 0.036), place(start, w + size, f, 0.036)],
        { color: (row + k) % 2 ? '#e8e0c4' : '#2c3350', surface: 'paint' },
      );
    }
  }
}

/** Uniform Catmull-Rom. Good enough while control points are fairly evenly spaced. */
function spline(a: number, b: number, c: number, d: number, t: number): number {
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}
