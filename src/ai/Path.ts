import { clamp } from '../core/math';

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
}

const FIELDS = 5;

/** A line you can follow by distance. Points are evenly spaced, so finding one never needs a search. */
export class Path {
  readonly length: number;
  private readonly step: number;
  private readonly last: number;
  private readonly data: Float32Array;

  constructor(raw: readonly { x: number; y: number; z: number }[], spacing = 1) {
    const reach = [0];
    for (let i = 1; i < raw.length; i++) {
      const a = raw[i - 1], b = raw[i];
      if (a && b) reach.push((reach[i - 1] as number) + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = reach[reach.length - 1] as number;
    this.last = Math.max(1, Math.round(this.length / spacing));
    this.step = this.length / this.last;
    this.data = new Float32Array((this.last + 1) * FIELDS);
    for (let k = 0, i = 1; k <= this.last; k++) {
      const s = k * this.step;
      while (i < raw.length - 1 && (reach[i] as number) < s) i++;
      const a = raw[i - 1], b = raw[i];
      if (!a || !b) throw new Error('A path needs two points');
      const from = reach[i - 1] as number, t = clamp((s - from) / ((reach[i] as number) - from || 1), 0, 1);
      this.data.set([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t], k * FIELDS);
    }
    for (let k = 0; k <= this.last; k++) {
      const a = Math.max(0, k - 1) * FIELDS, b = Math.min(this.last, k + 1) * FIELDS, d = this.data;
      const dx = (d[b] as number) - (d[a] as number), dz = (d[b + 2] as number) - (d[a + 2] as number), n = Math.hypot(dx, dz) || 1;
      d[k * FIELDS + 3] = dx / n;
      d[k * FIELDS + 4] = dz / n;
    }
  }

  at(s: number, out: Spot): Spot {
    const u = clamp(s / this.step, 0, this.last), i = Math.min(this.last - 1, Math.floor(u)), t = u - i, d = this.data, a = i * FIELDS, b = a + FIELDS;
    const mix = (k: number): number => (d[a + k] as number) + ((d[b + k] as number) - (d[a + k] as number)) * t;
    out.x = mix(0);
    out.y = mix(1);
    out.z = mix(2);
    const tx = mix(3), tz = mix(4), n = Math.hypot(tx, tz) || 1;
    out.tx = tx / n;
    out.tz = tz / n;
    return out;
  }

  /** Distance along the path of the point on it nearest to a place, looking only between two distances. */
  nearest(x: number, z: number, from = 0, to = this.length): number {
    const d = this.data, first = clamp(Math.floor(from / this.step), 0, this.last), end = clamp(Math.ceil(to / this.step), 0, this.last);
    let best = first, least = Infinity;
    for (let i = first; i <= end; i++) {
      const dx = (d[i * FIELDS] as number) - x, dz = (d[i * FIELDS + 2] as number) - z, q = dx * dx + dz * dz;
      if (q < least) [least, best] = [q, i];
    }
    const o = best * FIELDS;
    return clamp(best * this.step + (x - (d[o] as number)) * (d[o + 3] as number) + (z - (d[o + 2] as number)) * (d[o + 4] as number), 0, this.length);
  }

  /** Curve per metre around a distance, positive to the left. */
  bend(s: number): number {
    const i = clamp(Math.round(s / this.step), 0, this.last), a = Math.max(0, i - 2) * FIELDS, b = Math.min(this.last, i + 2) * FIELDS, d = this.data;
    const turn = Math.asin(clamp((d[a + 4] as number) * (d[b + 3] as number) - (d[a + 3] as number) * (d[b + 4] as number), -1, 1));
    return turn / Math.max(this.step, ((b - a) / FIELDS) * this.step);
  }
}

/** How far a place is to the left of a spot, looking along it. */
export const leftOf = (p: Spot, x: number, z: number): number => (x - p.x) * p.tz - (z - p.z) * p.tx;
