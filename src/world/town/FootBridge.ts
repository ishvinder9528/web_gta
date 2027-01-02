import type { Vec3 } from '../../core/math';
import type { Kit, Pair } from '../Kit';
import { USE, type GroundMap } from './GroundMap';
import { heightLimit } from './PlotPlanner';
import { offset, pointAt, type RoadGraph } from './RoadGraph';
import { FILMS } from './Posters';
import { Spot, type Facing } from './Spot';
import type { Style } from './Shapes';
import { pixels, widthOf, write } from './Signs';

/** Height of the walkway. Everything on wheels goes under it. */
export const DECK = 4.9;
const HALF = 1.15, RUN = 7.6, STEPS = 17, STEEL = '#3f7fb0', PLATE = '#8d98a0', YELLOW = '#f2c22e';

/** A foot over bridge. `u` runs along the road and `v` across it, both 0 in the middle. */
export class FootBridge {
  constructor(readonly at: Pair, readonly front: Facing, /** From the middle of the road to the middle of the stairs. */ readonly reach: number) {}

  /** From a place to along and across. */
  private local(x: number, z: number): [number, number] {
    const [fx, fz] = this.front, dx = x - this.at[0], dz = z - this.at[1];
    return [dx * fz - dz * fx, dx * fx + dz * fz];
  }

  place(u: number, v: number): Pair {
    const [fx, fz] = this.front;
    return [this.at[0] + fz * u + fx * v, this.at[1] - fx * u + fz * v];
  }

  /** How high the stairs or the walkway are there. Null where there are neither. */
  heightAt(x: number, z: number, up: boolean): number | null {
    const [u, v] = this.local(x, z), across = Math.abs(v), onStairs = Math.abs(across - this.reach) < HALF;
    if (onStairs && u > HALF && u < HALF + RUN) return DECK * (1 - (u - HALF) / RUN);
    return Math.abs(u) <= HALF && across < this.reach + HALF && (up || onStairs) ? (up ? DECK : 0) : null;
  }

  /** Foot of one stair, its top, the top of the other and its foot. */
  get way(): { x: number; y: number; z: number }[] {
    const point = (u: number, v: number, y: number): Vec3 => ({ x: this.place(u, v)[0], y, z: this.place(u, v)[1] });
    return [point(HALF + RUN - 0.3, -this.reach, 0.2), point(0, -this.reach, DECK), point(0, this.reach, DECK), point(HALF + RUN - 0.3, this.reach, 0.2)];
  }
}

/** One over each of the busier roads, wherever the ground on both sides has room for stairs. */
export function buildFootBridges(kit: Kit, roads: RoadGraph, map: GroundMap): FootBridge[] {
  const bridges: FootBridge[] = [];
  for (const edge of roads.edges) {
    const { kind, data } = edge, long = edge.end - edge.start;
    if (kind.pavement < 2.4 || data.bridge || long < (data.kind === 'ring' ? 84 : 145)) continue;
    const reach = kind.width / 2 + kind.pavement + HALF + 0.3;
    for (const share of [0.3, 0.36, 0.42, 0.25, 0.64, 0.7, 0.76, 0.55]) {
      const s = edge.start + long * share, p = pointAt(edge.points, s), side = offset({ ...p, x: 0, z: 0 }, 1);
      if (Math.max(Math.abs(p.tx), Math.abs(p.tz)) < 0.9999 || p.y > 0) continue;
      const bridge = new FootBridge([p.x, p.z], [Math.round(side.x) + 0, Math.round(side.z) + 0], reach);
      if (bridges.some((b) => Math.hypot(b.at[0] - p.x, b.at[1] - p.z) < 90)) continue;
      const areas = [-1, 1].map((v) => {
        const a = bridge.place(-HALF - 0.2, v * reach - HALF), b = bridge.place(HALF + RUN + 1, v * reach + HALF);
        return { min: [Math.min(a[0], b[0]), Math.min(a[1], b[1])] as Pair, max: [Math.max(a[0], b[0]), Math.max(a[1], b[1])] as Pair };
      });
      // The verge next to a straight pavement may already be counted as part of it.
      if (!areas.every((a) => map.every(a, 0, (use) => use === USE.open) && heightLimit(map, a) > 0)) continue;
      for (const a of areas) map.mark(a, USE.reserved);
      draw(kit, bridge, bridges.length);
      bridges.push(bridge);
      break;
    }
  }
  return bridges;
}

function draw(kit: Kit, b: FootBridge, n: number): void {
  const s = new Spot(kit, b.at, b.front), r = b.reach;
  kit.begin(...b.at);
  const id = kit.occluderId(), steel: Style = { color: STEEL, id, outline: true }, plate: Style = { color: PLATE, id, outline: true };
  s.box(-HALF, -r - HALF, HALF, r + HALF, DECK - 0.35, 0.35, { ...plate, top: { color: '#a9a59a', surface: 'paving' } });
  solid(kit, s, -HALF, -r - HALF, HALF, r + HALF, DECK - 0.35, DECK, id);
  // The sides that nobody may fall off: all round, except where the stairs arrive.
  const rail = (u: number, v0: number, v1: number): void => {
    for (let v = v0; v <= v1 + 0.01; v += (v1 - v0) / Math.max(1, Math.round((v1 - v0) / 0.9))) s.box(u - 0.04, v - 0.04, u + 0.04, v + 0.04, DECK, 1.05, { color: STEEL, id });
    for (const y of [0.5, 1]) s.box(u - 0.05, v0, u + 0.05, v1, DECK + y, 0.09, steel);
    solid(kit, s, u - 0.06, v0, u + 0.06, v1, DECK, DECK + 1.1, id);
  };
  rail(-HALF, -r - HALF, r + HALF);
  rail(HALF, -r + HALF, r - HALF);
  for (const side of [-1, 1]) {
    const v = side * r, end = v + side * HALF;
    s.box(-HALF, end - 0.05, HALF, end + 0.05, DECK + 0.5, 0.09, steel);
    s.box(-HALF, end - 0.05, HALF, end + 0.05, DECK + 1, 0.09, steel);
    solid(kit, s, -HALF, end - 0.06, HALF, end + 0.06, DECK, DECK + 1.1, id);
    for (const [u, w] of [[-HALF + 0.15, end - side * 0.2], [-HALF + 0.15, end - side * (HALF * 2 - 0.2)], [HALF - 0.15, end - side * 0.2], [HALF - 0.15, end - side * (HALF * 2 - 0.2)]] as const) {
      s.box(u - 0.14, w - 0.14, u + 0.14, w + 0.14, 0, DECK - 0.35, steel);
      s.box(u - 0.17, w - 0.17, u + 0.17, w + 0.17, 0, 0.7, { ...steel, color: YELLOW });
      solid(kit, s, u - 0.14, w - 0.14, u + 0.14, w + 0.14, 0, DECK - 0.35);
    }
    stairs(kit, s, v, id);
  }
  // Somebody has sold the side of it.
  const film = FILMS[n % FILMS.length], words = n % 2 ? 'SADAK NAHI PUL SE JAO' : film?.title.join(' ') ?? '', size = Math.min(0.1, (r * 2 - 4) / widthOf(pixels(words))), [back, , ink] = film?.colors ?? ['#c9302c', '', '#fff2cf'];
  banner(kit, b, words, size, n % 2 ? '#1f5f9f' : back ?? '#c9302c', n % 2 ? '#fff2cf' : ink ?? '#fff2cf', id);
  kit.lamps.push({ position: { ...s.p(0, -r * 0.5, DECK + 2) }, radius: 7, color: '#dfeaff', from: 0.1 }, { position: { ...s.p(0, r * 0.5, DECK + 2) }, radius: 7, color: '#dfeaff', from: 0.15 });
}

function solid(kit: Kit, s: Spot, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, id?: number): void {
  const a = s.p(u0, v0, 0), b = s.p(u1, v1, 0);
  kit.solid(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z), y0, y1, id);
}

/** Steps to look at, and a slope to walk on, so that nobody trips at a run. */
function stairs(kit: Kit, s: Spot, v: number, id: number): void {
  const steel: Style = { color: STEEL, id, outline: true }, height = (u: number): number => DECK * (1 - (u - HALF) / RUN), tag = { occluderId: id };
  for (let i = 0; i < STEPS; i++) {
    const u = HALF + (RUN * i) / STEPS, y = DECK * (1 - (i + 1) / STEPS) + DECK / STEPS * 0.5;
    s.box(u, v - HALF + 0.08, u + RUN / STEPS + 0.05, v + HALF - 0.08, Math.max(0, y - 0.16), 0.16, { color: i % 2 ? '#a9a59a' : '#98948a', id });
    s.box(u + RUN / STEPS - 0.04, v - HALF + 0.08, u + RUN / STEPS + 0.055, v + HALF - 0.08, Math.max(0.01, y - 0.05), 0.06, { color: YELLOW, id });
  }
  const end = HALF + RUN, slab = (v0: number, v1: number, low: number, high: number): void => kit.physics.addHull([v0, v1].flatMap((w) => [
    s.p(HALF, w, DECK + low), s.p(HALF, w, DECK + high), s.p(end, w, low), s.p(end, w, high),
  ]), tag);
  slab(v - HALF, v + HALF, -0.3, 0);
  for (const side of [-1, 1]) {
    const w = v + side * HALF;
    slab(w - 0.06, w + 0.06, 0, 1.1);
    for (let k = 0; k <= 6; k++) {
      const u = HALF + (RUN * k) / 6, y = height(u);
      s.box(u - 0.04, w - 0.04, u + 0.04, w + 0.04, Math.max(0, y - 0.2), 1.25, { color: STEEL, id });
    }
    for (const up of [0.5, 1]) {
      const wide = 0.05, p = (u: number, dv: number, y: number): Vec3 => s.p(u, w + dv, y), a = DECK + up, z = up;
      const quad = (q: Vec3[]): void => { kit.m.face(q, steel); kit.m.face([...q].reverse(), steel); };
      quad([p(HALF, 0, a), p(end, 0, z), p(end, 0, z + 0.1), p(HALF, 0, a + 0.1)]);
      quad([p(HALF, -wide, a + 0.1), p(HALF, wide, a + 0.1), p(end, wide, z + 0.1), p(end, -wide, z + 0.1)]);
    }
  }
}

/** A long board on whichever side of the walkway the camera sees. */
function banner(kit: Kit, b: FootBridge, words: string, size: number, color: string, ink: string, id: number): void {
  const [x, z] = b.at, h = 0.95, half = Math.min(b.reach - 1.4, (widthOf(pixels(words)) * size) / 2 + 0.4), y = DECK + 0.02, alongX = b.front[0] !== 0;
  const up = { x: 0, y: 1, z: 0 }, style: Style = { color, id, outline: true };
  if (alongX) kit.boxAt(x - half, z + HALF + 0.05, x + half, z + HALF + 0.13, y, h, style);
  else kit.boxAt(x + HALF + 0.05, z - half, x + HALF + 0.13, z + half, y, h, style);
  const panel = alongX ? { middle: { x, y: y + h / 2, z: z + HALF + 0.15 }, right: { x: 1, y: 0, z: 0 } } : { middle: { x: x + HALF + 0.15, y: y + h / 2, z }, right: { x: 0, y: 0, z: -1 } };
  write(kit, words, panel.middle, panel.right, up, size, { color: ink, id });
}
