import type { Vec3 } from '../../core/math';
import type { Rng } from '../../core/Rng';
import type { Look, StreetLook } from '../../data/look';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit } from '../Kit';
import { USE, type GroundMap } from './GroundMap';
import { offset, pointAt, type PathPoint, type RoadEdge, type RoadGraph } from './RoadGraph';

const SPAN = 24, POLE = 6.4, BUNTING = 48;
const CONCRETE = '#a39c92', CABLE: FaceStyle = { color: '#2a2733' };
const FLAGS = ['#f08a2c', '#f4efe0', '#3f8f4f', '#e9b52c', '#e0558a', '#3f8fc0'];

/** A hanging strand, as a ribbon turned to the camera. */
function strand(kit: Kit, a: Vec3, b: Vec3, sag: number, style: FaceStyle = CABLE, thick = 0.07): void {
  // Ribbons are drawn towards +x, or else towards -z, so that they face the way the camera looks from.
  const [from, to] = b.x - a.x - (b.z - a.z) > 0 ? [a, b] : [b, a], steps = 5;
  const at = (i: number): Vec3 => {
    const t = i / steps;
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - sag * 4 * t * (1 - t), z: from.z + (to.z - from.z) * t };
  };
  for (let i = 0; i < steps; i++) {
    const p = at(i), q = at(i + 1), up = (v: Vec3): Vec3 => ({ ...v, y: v.y + thick });
    kit.m.face([p, q, up(q), up(p)], style);
  }
}

const straight = (edge: RoadEdge, s: number, reach: number): boolean => {
  const p = pointAt(edge.points, s);
  return p.y === 0 && Math.max(Math.abs(p.tx), Math.abs(p.tz)) > 0.9999 && [-reach, reach].every((d) => pointAt(edge.points, s + d).tx === p.tx);
};

/** Poles and everything that has ever been tied to them, and bunting left from the last three festivals. */
export function hangWires(kit: Kit, roads: RoadGraph, map: GroundMap, styleAt: (x: number, z: number) => string, look: Look, rng: Rng): void {
  const streetAt = (p: Vec3): StreetLook | undefined => look.streets[styleAt(p.x, p.z)];
  for (const edge of roads.edges) {
    const { kind } = edge;
    if (kind.pavement === 0 || edge.data.kind === 'causeway') continue;
    const back = kind.width / 2 + kind.pavement - 0.4, side = rng.next() < 0.5 ? -1 : 1;
    const foot = (p: PathPoint, k: number): Vec3 | null => {
      const at = offset(p, k * back), use = map.useAt(at.x, at.z);
      // The pavement shares its last metre with whatever stands behind it.
      return use === USE.pavement || use === USE.open || use === USE.built ? at : null;
    };
    let before: Vec3 | null = null;
    for (let s = edge.start + 9; s < edge.end - 9; s += SPAN) {
      const p = pointAt(edge.points, s), at = straight(edge, s, 8) ? foot(p, side) : null;
      if (!at || !streetAt(at)?.wires) {
        before = null;
        continue;
      }
      pole(kit, at, p, rng);
      if (before) for (const [k, y] of [[-0.45, POLE - 0.3], [0, POLE - 0.24], [0.45, POLE - 0.3], [0.05, POLE - 1.1], [0.1, POLE - 1.35]] as const) {
        kit.begin((before.x + at.x) / 2, (before.z + at.z) / 2);
        strand(kit, { x: before.x + p.tz * k, y, z: before.z - p.tx * k }, { x: at.x + p.tz * k, y, z: at.z - p.tx * k }, rng.range(0.35, 1.1));
      }
      before = at;
      // One more household, connected by a cousin.
      if (rng.next() < 0.6) {
        const q = offset(pointAt(edge.points, s + rng.range(-6, 6)), side * (back + 1.5));
        if (map.useAt(q.x, q.z) !== USE.reserved) strand(kit, { ...at, y: POLE - 0.9 }, { ...q, y: rng.range(4, 5) }, 0.4);
      }
    }
    for (let s = edge.start + 20; s < edge.end - 14; s += BUNTING) {
      const p = pointAt(edge.points, s), a = foot(p, 1), b = foot(p, -1);
      if (a && b && straight(edge, s, 8) && streetAt(a)?.bunting) bunting(kit, a, b, rng);
    }
  }
}

function pole(kit: Kit, { x, z }: Vec3, p: PathPoint, rng: Rng): void {
  const id = kit.newId(), style: FaceStyle = { color: CONCRETE, id, outline: true };
  kit.begin(x, z);
  kit.m.cylinder({ x, y: 0.1, z }, 0.13, 0.08, POLE, 6, style);
  const wide = (k: number, half: number): readonly [number, number] => (Math.abs(p.tz) > 0.5 ? [k, half] : [half, k]);
  const [w, d] = wide(0.62, 0.05);
  kit.boxAt(x - w, z - d, x + w, z + d, POLE - 0.4, 0.1, style);
  // The junction box, and the coil that somebody will come back for.
  kit.boxAt(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 1.6, 0.55, { color: '#7f8f94', id, outline: true });
  for (const y of [POLE - 1.5, POLE - 1.15]) kit.m.cylinder({ x, y, z }, rng.range(0.24, 0.34), 0.26, 0.2, 7, { color: '#2a2733', id, outline: true });
  if (rng.next() < 0.22) {
    const [a, b] = wide(0.45, 0.3);
    kit.boxAt(x - a, z - b, x + a, z + b, 3.6, 0.95, { color: '#6f8f7a', id, outline: true, top: { color: '#8fae9a' } });
    for (const k of [-0.28, 0, 0.28]) {
      const [u, v] = wide(k, 0);
      kit.m.cylinder({ x: x + u, y: 4.55, z: z + v }, 0.07, 0.05, 0.24, 5, { color: '#a9604a', id });
    }
  }
  kit.physics.addCylinder({ x, y: POLE / 2, z }, POLE / 2, 0.12);
}

function bunting(kit: Kit, a: Vec3, b: Vec3, rng: Rng): void {
  const high = 5.3, sag = 0.6, flowers = rng.next() < 0.45, length = Math.hypot(b.x - a.x, b.z - a.z), along = Math.abs(b.x - a.x) > 1;
  kit.begin((a.x + b.x) / 2, (a.z + b.z) / 2);
  for (const e of [a, b]) {
    kit.m.cylinder({ ...e, y: 0.1 }, 0.06, 0.05, high, 5, { color: '#8a6244', id: kit.newId(), outline: true });
    kit.physics.addCylinder({ ...e, y: high / 2 }, high / 2, 0.08);
  }
  strand(kit, { ...a, y: high }, { ...b, y: high }, sag);
  const id = kit.newId(), n = Math.floor(length / 0.5);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = high - sag * 4 * t * (1 - t);
    if (flowers) {
      const h = 0.3 + (i % 3) * 0.14;
      kit.boxAt(x - 0.07, z - 0.07, x + 0.07, z + 0.07, y - h, h, { color: i % 2 ? '#f2a12e' : '#e8602a', id, outline: true });
      continue;
    }
    // Paper triangles, hung point down.
    const u = along ? 0.19 : 0, v = along ? 0 : -0.19;
    kit.m.face([{ x, y: y - 0.45, z }, { x: x + u, y, z: z + v }, { x: x - u, y, z: z - v }], { color: FLAGS[i % FLAGS.length] as string, id });
  }
}
