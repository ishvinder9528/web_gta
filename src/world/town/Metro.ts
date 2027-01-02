import data from '../../data/delhi/metro.json';
import type { MeshBuilder } from '../../render/MeshBuilder';
import type { Kit, Pair, Rect } from '../Kit';
import { USE, type GroundMap } from './GroundMap';
import { heightLimit } from './PlotPlanner';
import { at, type Style } from './Shapes';

/** Somewhere to get on a train. `at` is the spot before the doors. */
export interface Station {
  name: string;
  line: string;
  color: string;
  at: Pair;
  /** On the raised tracks, where the trains can be seen. */
  raised: boolean;
}

interface Line {
  id: string;
  name: string;
  color: string;
  from: Pair;
  to: Pair;
  stops: { name: string; at: number }[];
}

export const METRO = { ...data, lines: data.lines as unknown as Line[], under: data.under as { name: string; line: string; near: Pair }[] };
const DECK = METRO.deck, HALF = 2.3, SPAN = 15, CONCRETE = '#b9b4a8', PALE = '#d5d0c2', STEEL = '#8d98a0';
export const lineOf = (id: string): Line => METRO.lines.find((l) => l.id === id) as Line;

const square = (x: number, z: number, w: number, d: number): Rect => ({ min: [x - w / 2, z - d / 2], max: [x + w / 2, z + d / 2] });
const open = (use: number): boolean => use === USE.open;

/** The nearest free ground to a place that hides no road. Looks in wider and wider squares. */
export function roomNear(map: GroundMap, [x, z]: Pair, w: number, d: number, high: number, reach = 40): Pair | null {
  for (let r = 0; r <= reach; r += 2) for (let i = -r; i <= r; i += 2) for (let j = -r; j <= r; j += 2) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const area = square(x + i, z + j, w, d);
    if (map.every(area, 0.6, open) && heightLimit(map, area) >= high) return [x + i, z + j];
  }
  return null;
}

/** The big M everybody looks for, on a post. */
function totem(kit: Kit, x: number, z: number, color: string): void {
  const id = kit.newId();
  kit.boxAt(x - 0.1, z - 0.1, x + 0.1, z + 0.1, 0, 2.9, { color: STEEL, id, outline: true });
  kit.boxAt(x - 0.55, z - 0.14, x + 0.55, z + 0.14, 2.2, 1, { color: '#c9302c', id, outline: true, emissive: 0.5 });
  for (const u of [-0.3, 0.2]) kit.boxAt(x + u, z + 0.14, x + u + 0.12, z + 0.18, 2.4, 0.6, { color: '#fff6e8', id, emissive: 0.8 });
  kit.boxAt(x - 0.18, z + 0.14, x + 0.2, z + 0.18, 2.72, 0.14, { color: '#fff6e8', id, emissive: 0.8 });
  kit.boxAt(x - 0.55, z - 0.15, x + 0.55, z + 0.15, 2.02, 0.16, { color, id, emissive: 0.4 });
  kit.physics.addCylinder(at(x, 1.4, z), 1.4, 0.16);
  kit.halos.push({ position: at(x, 2.7, z + 0.3), size: 44, color: '#ff8a7a', opacity: 0.35, with: 'lamps' });
}

/** A glass pavilion over the stairs down. */
function entrance(kit: Kit, [x, z]: Pair, color: string): void {
  kit.begin(x, z);
  const id = kit.occluderId(), steel: Style = { color: STEEL, id, outline: true }, glass: Style = { color: '#4f8a9a', surface: 'glass', id };
  kit.boxAt(x - 2.6, z - 1.9, x + 2.6, z + 1.5, 0, 0.25, { color: PALE, surface: 'kerb', id });
  kit.boxAt(x - 2.4, z - 1.7, x + 2.4, z - 1.5, 0.25, 2.4, glass);
  kit.boxAt(x - 2.4, z - 1.7, x - 2.2, z + 1.2, 0.25, 2.4, glass);
  kit.boxAt(x + 2.2, z - 1.7, x + 2.4, z + 1.2, 0.25, 2.4, glass);
  // The stairs go down into the dark.
  kit.boxAt(x - 1.5, z - 1.2, x + 1.5, z + 1.1, 0.25, 0.03, { color: '#23202c', id });
  for (let i = 0; i < 5; i++) kit.boxAt(x - 1.5, z + 0.7 - i * 0.42, x + 1.5, z + 0.86 - i * 0.42, 0.28, 0.02, { color: ['#a8a396', '#8d8a80', '#716e6a', '#55535a', '#3f3d48'][i] as string, id });
  for (const u of [-2.3, 2.3]) kit.boxAt(x + u - 0.1, z + 1.1, x + u + 0.1, z + 1.3, 0.25, 2.5, steel);
  kit.boxAt(x - 2.8, z - 2, x + 2.8, z + 1.8, 2.7, 0.22, { ...steel, color: PALE, top: { color: '#e9e5d8' } });
  kit.boxAt(x - 2.82, z + 1.7, x + 2.82, z + 1.84, 2.68, 0.3, { color, id, emissive: 0.3 });
  kit.solid(x - 2.5, z - 1.8, x + 2.5, z + 0.9, 0, 2.9, id);
  totem(kit, x + 3.4, z + 1.2, color);
  kit.lamps.push({ position: at(x, 2.3, z + 1), radius: 6, color: '#dff0ff', from: 0 });
}

/** A piece of raised track between two columns, with its parapets. */
function deck(kit: Kit, x0: number, x1: number, z: number, color: string, wide = HALF): void {
  kit.begin((x0 + x1) / 2, z);
  const id = kit.occluderId(), c: Style = { color: CONCRETE, surface: 'plaster', id, outline: true };
  kit.boxAt(x0, z - wide * 0.55, x1, z + wide * 0.55, DECK - 1, 0.6, c);
  kit.boxAt(x0, z - wide, x1, z + wide, DECK - 0.4, 0.4, { ...c, color: PALE, top: { color: '#8f8a80', surface: 'paving' } });
  for (const s of [-1, 1]) kit.boxAt(x0, z + s * wide - 0.12, x1, z + s * wide + 0.12, DECK, 0.75, { ...c, color: PALE });
  kit.boxAt(x0, z + wide + 0.1, x1, z + wide + 0.16, DECK + 0.1, 0.22, { color, id });
  for (const dz of [-0.75, 0.75]) kit.boxAt(x0, z + dz - 0.06, x1, z + dz + 0.06, DECK, 0.12, { color: '#5b5f6a', id });
  kit.solid(x0, z - wide, x1, z + wide, DECK - 1, DECK + 0.7, id);
}

function column(kit: Kit, x: number, z: number): void {
  kit.begin(x, z);
  const id = kit.newId(), c: Style = { color: CONCRETE, surface: 'plaster', id, outline: true };
  kit.m.cylinder(at(x, 0, z), 0.85, 0.85, 0.5, 10, { ...c, color: '#f2c22e', grounding: 0.4 });
  kit.m.cylinder(at(x, 0.5, z), 0.72, 0.72, DECK - 2.1, 10, c);
  kit.m.cylinder(at(x, DECK - 1.7, z), 0.72, 1.5, 0.7, 10, c);
  kit.physics.addCylinder(at(x, DECK / 2 - 0.5, z), DECK / 2 - 0.5, 0.82);
}

/** Platforms either side of the track, under a curved roof that leaves the trains in view. */
function platform(kit: Kit, x: number, z: number, color: string): void {
  kit.begin(x, z);
  const id = kit.occluderId(), c: Style = { color: PALE, surface: 'plaster', id, outline: true }, half = 15;
  for (const s of [-1, 1]) {
    const a = s < 0 ? z - 5 : z + HALF, b = s < 0 ? z - HALF : z + 5;
    kit.boxAt(x - half, a, x + half, b, DECK - 0.5, 1.3, { ...c, top: { color: '#a9a294', surface: 'paving' } });
    kit.boxAt(x - half, s < 0 ? b - 0.25 : a, x + half, s < 0 ? b : a + 0.25, DECK + 0.8, 0.03, { color: '#f2c22e', id });
    kit.solid(x - half, a, x + half, b, DECK - 0.5, DECK + 0.8, id);
  }
  kit.boxAt(x - half, z + 4.9, x + half, z + 5.05, DECK - 0.3, 0.6, { color, id, emissive: 0.2 });
  // Only the far roof: a near one would hide the trains.
  for (let i = -2; i <= 2; i++) kit.boxAt(x + i * 6.6 - 0.14, z - 4.6, x + i * 6.6 + 0.14, z - 4.3, DECK + 0.8, 3.4, { color: STEEL, id, outline: true });
  for (let i = 0; i < 4; i++) kit.boxAt(x - half, z - 5.6 + i * 0.9, x + half, z - 4.7 + i * 0.9, DECK + 4 + Math.sin((i + 1) * 0.55) * 0.6, 0.16, { color: i % 2 ? '#dfe5e4' : '#c9d2d4', id, outline: true });
  for (const px of [x - 12, x + 12]) for (const pz of [z - 3.8, z + 3.8]) {
    kit.boxAt(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5, 0, DECK - 0.5, { color: CONCRETE, surface: 'plaster', id: kit.newId(), outline: true, grounding: 0.4 });
    kit.solid(px - 0.5, pz - 0.5, px + 0.5, pz + 0.5, 0, DECK - 0.5);
  }
  kit.lamps.push({ position: at(x, DECK + 3.4, z), radius: 12, color: '#e6f0ff', from: 0 });
}

/** Keeps the ground free, before anything else is planned on it, and draws the tracks. Returns where to get on. */
export function buildMetro(kit: Kit, map: GroundMap): Station[] {
  const stations: Station[] = [];
  for (const line of METRO.lines) {
    const [x0, z] = line.from, x1 = line.to[0], n = Math.round((x1 - x0) / SPAN), step = (x1 - x0) / n;
    for (let i = 0; i <= n; i++) {
      // A column stands beside a road, never in it, and not in the river where a boat would meet it.
      const spot = [0, 1.5, -1.5, 3, -3, 4.5, -4.5].map((d) => x0 + i * step + d).find((x) => map.every(square(x, z, 2, 2), 0.4, open));
      if (spot !== undefined && !line.stops.some((s) => Math.abs(Math.abs(s.at - spot) - 12) < 2)) column(kit, spot, z);
      if (i < n) deck(kit, x0 + i * step, x0 + (i + 1) * step, z, line.color);
    }
    for (const s of line.stops) {
      platform(kit, s.at, z, line.color);
      const way = roomNear(map, [s.at, z + 9], 7.4, 5, 3, 24);
      if (!way) continue;
      entrance(kit, way, line.color);
      map.mark(square(...way, 7.4, 5), USE.reserved);
      stations.push({ name: s.name, line: line.id, color: line.color, at: [way[0], way[1] + 2.3], raised: true });
    }
    // A little past each end as well, where the last column stands.
    map.mark({ min: [x0 - 6, z - 4.5], max: [x1 + 6, z + 4.5] }, USE.reserved);
    for (const s of line.stops) map.mark(square(s.at, z, 32, 12), USE.reserved);
  }
  for (const u of METRO.under) {
    const way = roomNear(map, u.near, 7.4, 5, 3, 76);
    if (!way) continue;
    const { color } = lineOf(u.line);
    entrance(kit, way, color);
    map.mark(square(...way, 7.4, 5), USE.reserved);
    stations.push({ name: u.name, line: u.line, color, at: [way[0], way[1] + 2.3], raised: false });
  }
  return stations;
}

export const CARS = 4, CAR = 8.2;

/** One coach, in the middle of its own space, running along x. */
export function coach(m: MeshBuilder, color: string, id: number): void {
  const body: Style = { color: '#d3d9dc', id, outline: true }, half = CAR / 2 - 0.15;
  m.box(at(0, 0.25, 0), half * 2, 0.5, 2, { color: '#3b3f4c', id, outline: true });
  m.box(at(0, 0.6, 0), half * 2, 2.1, 2.5, { ...body, top: { color: '#eef1f0' } });
  m.box(at(0, 2.7, 0), half * 1.9, 0.22, 1.9, { ...body, color: '#b4bcc2' });
  m.box(at(0, 1.3, 1.26), half * 1.94, 0.85, 0.04, { color: '#2f4f66', surface: 'glass', id });
  for (const x of [-2.4, 0, 2.4]) m.box(at(x, 0.66, 1.28), 1, 1.85, 0.05, { color: '#eef1f0', id, outline: true });
  for (const x of [-2.4, 0, 2.4]) m.box(at(x, 1.4, 1.31), 0.7, 0.7, 0.04, { color: '#ffe2a0', id, emissive: 0.5 });
  m.box(at(0, 0.86, 1.27), half * 2, 0.24, 0.05, { color, id });
  m.box(at(half, 1.3, 0), 0.05, 0.9, 1.8, { color: '#2f4f66', surface: 'glass', id });
  for (const z of [-0.85, 0.85]) m.box(at(half + 0.02, 0.8, z), 0.05, 0.26, 0.4, { color: '#fff0c0', id, emissive: 0.9 });
  m.box(at(1, 2.92, 0), 1.4, 0.3, 1.1, { color: '#8f989f', id, outline: true });
}

/** More of them on a longer line, but never so many that two meet at a platform. */
export const trainsOn = (line: number): number => {
  const stops = METRO.lines[line]?.stops ?? [], first = stops[0]?.at ?? 0, last = stops.at(-1)?.at ?? 0;
  return Math.max(2, Math.min(stops.length + 1, Math.round(((last - first) * 2) / METRO.apart)));
};

/** Where the front of each train is, and which way it is going. Both follow from the time alone. */
export function trainsAt(time: number): { line: number; x: number; z: number; way: number; stopped: string | null }[] {
  return METRO.lines.flatMap((l, line) => {
    const stops = l.stops.map((s) => s.at), legs = [...stops, ...stops.slice(1, -1).reverse()], spans = legs.map((a, i) => Math.abs((legs[(i + 1) % legs.length] as number) - a) / METRO.speed + 2), round = spans.reduce((a, b) => a + b, 0) + METRO.wait * legs.length;
    return Array.from({ length: trainsOn(line) }, (_, n) => n / trainsOn(line)).map((share) => {
      let t = (((time + line * 17) / round + share) % 1) * round;
      for (let i = 0; i < legs.length; i++) {
        const a = legs[i] as number, b = legs[(i + 1) % legs.length] as number, way = Math.sign(b - a), span = spans[i] as number;
        // Trains pass on their own tracks, one each way.
        const z = l.from[1] + (way > 0 ? -1 : 1) * 1.05;
        if (t < METRO.wait) return { line, x: a, z, way, stopped: l.stops.find((s) => s.at === a)?.name ?? null };
        t -= METRO.wait;
        if (t < span) {
          const k = t / span;
          return { line, x: a + (b - a) * k * k * (3 - 2 * k), z, way, stopped: null };
        }
        t -= span;
      }
      return { line, x: legs[0] as number, z: l.from[1], way: 1, stopped: null };
    });
  });
}
