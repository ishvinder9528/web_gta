import type { Vec3 } from '../../core/math';
import type { BoxStyle, FaceStyle } from '../../render/MeshBuilder';
import type { Kit, Pair } from '../Kit';
import { pixels, widthOf, write } from './Signs';

/** One of the four ways something can face. */
export type Facing = readonly [number, number];

/**
 * Draws things for the side of a road as if they always faced the same way. `u` runs to the right as seen
 * from the front, `v` towards the front, and both are 0 in the middle of the plot.
 */
export class Spot {
  constructor(readonly kit: Kit, private readonly at: Pair, private readonly front: Facing) {}

  /** Whether the camera sees the front. If not, it sees the back. */
  get seen(): boolean {
    return this.front[0] + this.front[1] > 0;
  }

  p(u: number, v: number, y: number): Vec3 {
    const [fx, fz] = this.front;
    return { x: this.at[0] + fz * u + fx * v, y, z: this.at[1] - fx * u + fz * v };
  }

  private rect(u0: number, v0: number, u1: number, v1: number): [number, number, number, number] {
    const a = this.p(u0, v0, 0), b = this.p(u1, v1, 0);
    return [Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z)];
  }

  box(u0: number, v0: number, u1: number, v1: number, y: number, h: number, style: BoxStyle): void {
    this.kit.boxAt(...this.rect(u0, v0, u1, v1), y, h, style);
  }

  solid(u0: number, v0: number, u1: number, v1: number, y: number, h: number): void {
    this.kit.solid(...this.rect(u0, v0, u1, v1), y, y + h);
  }

  drum(u: number, v: number, y: number, low: number, high: number, h: number, style: FaceStyle & { top?: Partial<FaceStyle> }, sides = 8): void {
    this.kit.m.cylinder(this.p(u, v, y), low, high, h, sides, style);
  }

  /** A sheet of cloth, tin or tarpaulin from a high edge at the back to a low one in front. */
  sheet(u0: number, v0: number, u1: number, v1: number, back: number, fore: number, style: FaceStyle): void {
    const { m } = this.kit, hem = 0.16;
    m.face([this.p(u0, v1, fore), this.p(u1, v1, fore), this.p(u1, v0, back), this.p(u0, v0, back)], style);
    m.face([this.p(u0, v1, fore - hem), this.p(u1, v1, fore - hem), this.p(u1, v1, fore), this.p(u0, v1, fore)], style);
    m.face([this.p(u1, v0, back - hem), this.p(u0, v0, back - hem), this.p(u0, v0, back), this.p(u1, v0, back)], style);
    m.face([this.p(u1, v1, fore - hem), this.p(u1, v0, back - hem), this.p(u1, v0, back), this.p(u1, v1, fore)], style);
    m.face([this.p(u0, v0, back - hem), this.p(u0, v1, fore - hem), this.p(u0, v1, fore), this.p(u0, v0, back)], style);
  }

  /** A painted board across the front at `v`, written on whichever side the camera sees. */
  board(text: string, u: number, v: number, y: number, color: string, ink = '#fff2cf', size = 0.075, style: Partial<FaceStyle> = {}): void {
    const rows = pixels(text), w = widthOf(rows) * size + 0.3, h = rows.length * size + 0.24, id = this.kit.newId(), { front: [fx, fz] } = this, way = this.seen ? 1 : -1;
    this.box(u - w / 2, v - 0.05, u + w / 2, v + 0.05, y, h, { color, id, outline: true, ...style });
    write(this.kit, text, this.p(u, v + way * 0.07, y + h / 2), { x: fz * way, y: 0, z: -fx * way }, { x: 0, y: 1, z: 0 }, size, { color: ink, id, ...style });
  }

  heading(turn = 0): number {
    return Math.atan2(this.front[0], this.front[1]) + turn;
  }
}
