import type { Vec3 } from '../../core/math';
import type { Rng } from '../../core/Rng';
import type { BoxStyle, FaceStyle } from '../../render/MeshBuilder';
import { quirk, WARM, type Building, type Kit } from '../Kit';
import { pixels, widthOf, writeOn } from './Signs';

const CREAM = '#eee3c8', STONE = '#cfc0a0', DARK = '#2b2d3c', GLASS = '#35586f', STEEL = '#aab4b8', BRICK = '#a8553f', TANK = '#2c2c36', LID = '#3f4050';
const PAINTS = ['#3f8f90', '#b8452f', '#5b63a0', '#3f8f5a', '#d8902a', '#8f3f4f'];
const BOARDS: readonly (readonly [string, string])[] = [['#c9302c', '#ffe08a'], ['#1f5f9f', '#fff2cf'], ['#1f7f4a', '#fff2cf'], ['#e9a52c', '#7a1f1f'], ['#7a2f6f', '#ffd27a'], ['#f4efe0', '#c9302c'], ['#f2c22e', '#2b2d3c']];
const TRADES = ['mithai', 'kapda', 'dawai', 'mobile', 'saree', 'biryani', 'juice', 'kulfi', 'chaat', 'bijli', 'darzi', 'ghadi', 'chashma', 'joota', 'bartan', 'masala', 'patang', 'kitab', 'paratha', 'lassi', 'jalebi', 'samosa', 'phal', 'nai'];
const UPSTAIRS = ['TUITION', 'PG ROOMS', 'DENTIST', 'CYBER CAFE', 'TYPING', 'YOGA', 'VISA', 'LAWYER', 'BEAUTY', 'XEROX', 'COACHING', 'HOTEL'];
const GOODS = ['#e9a52c', '#c9503c', '#3f8fa0', '#e86a8a', '#7fb04a', '#f4efe0', '#8a5fa0'];
const WASHING = ['#c9302c', '#f2c23c', '#f4efe0', '#3f8fa0', '#e86a8a', '#7fb04a'];
/** How far a balcony may hang over the pavement. */
const REACH = 0.65;

export type HomeKind = 'shops' | 'haveli' | 'floors' | 'flats' | 'bungalow';

/** One of the two walls that the camera sees. Distances run from its left end, as seen from outside. */
interface Wall {
  long: number;
  put(from: number, to: number, y: number, h: number, near: number, far: number, style: BoxStyle): void;
  window(at: number, sill: number, h: number): void;
  write(text: string, at: number, y: number, size: number, out: number, style: FaceStyle): void;
}

/** What is being built, with everything its parts need to know. */
interface Site {
  kit: Kit;
  b: Building;
  id: number;
  rng: Rng;
  floors: number;
  floor: number;
  trim: string;
  front: Wall;
  side: Wall;
  part(style: BoxStyle): BoxStyle;
}

/** Anything thinner than this is drawn as its face alone. */
const FLAT = 0.07;

/** Frame, glass and sill. It lights up in the evening like any other window in town. */
function pane(kit: Kit, axis: 'x' | 'z', along: number, face: number, sill: number, h: number, b: Building, id: number): void {
  const from = quirk(along + face, sill * 7 + face) * (b.lit ? 1.2 : 1.9), lit = from < 0.98;
  const put = (half: number, y: number, high: number, out: number, style: FaceStyle): void => {
    const p = (s: number, v: number): Vec3 => (axis === 'z' ? { x: along + s * half, y: v, z: face + out } : { x: face + out, y: v, z: along - s * half });
    kit.m.face([p(-1, y), p(1, y), p(1, y + high), p(-1, y + high)], style);
  };
  put(0.55, sill - 0.12, h + 0.24, 0.05, { color: '#e6d5b8', id });
  put(0.42, sill, h, 0.08, lit ? { color: WARM, surface: 'glass', emissive: 0.5 + from / 2, id } : { color: GLASS, surface: 'glass', id });
  if (axis === 'z' && lit) kit.halos.push({ position: { x: along, y: sill + h / 2, z: face + 0.3 }, size: 26, color: WARM, opacity: 0.22, with: 'windows', from });
}

function walls(kit: Kit, b: Building, id: number): { front: Wall; side: Wall } {
  const [x0, z0] = b.min, [x1, z1] = b.max;
  return {
    front: {
      long: x1 - x0,
      put: (from, to, y, h, near, far, style) => {
        const a = x0 + from, c = x0 + to, z = z1 + far;
        if (far - near <= FLAT) kit.m.face([{ x: a, y, z }, { x: c, y, z }, { x: c, y: y + h, z }, { x: a, y: y + h, z }], style);
        else kit.boxAt(a, z1 + near, c, z, y, h, { ...style, seen: true });
      },
      window: (at, sill, h) => pane(kit, 'z', x0 + at, z1, sill, h, b, id),
      write: (text, at, y, size, out, style) => writeOn(kit, text, 'z', x0 + at, z1 + out, y, size, style),
    },
    side: {
      long: z1 - z0,
      put: (from, to, y, h, near, far, style) => {
        const a = z1 - from, c = z1 - to, x = x1 + far;
        if (far - near <= FLAT) kit.m.face([{ x, y, z: a }, { x, y, z: c }, { x, y: y + h, z: c }, { x, y: y + h, z: a }], style);
        else kit.boxAt(x1 + near, c, x, a, y, h, { ...style, seen: true });
      },
      window: (at, sill, h) => pane(kit, 'x', z1 - at, x1, sill, h, b, id),
      write: (text, at, y, size, out, style) => writeOn(kit, text, 'x', z1 - at, x1 + out, y, size, style),
    },
  };
}

/** Builds one of the houses of Delhi. `room` is how much may still stand on its roof without hiding a road. */
export function buildHome(kit: Kit, b: Building, id: number, room: number, rng: Rng): void {
  const [x0, z0] = b.min, [x1, z1] = b.max, floors = b.storeys ?? 1;
  kit.begin((x0 + x1) / 2, (z0 + z1) / 2);
  const site: Site = { kit, b, id, rng, floors, floor: b.height / floors, trim: rng.pick(PAINTS), ...walls(kit, b, id), part: (style) => ({ id, outline: true, ...style }) };
  KINDS[b.home ?? 'shops'](site);
  roof(site, room);
  kit.solid(x0, z0, x1, z1, 0, b.height + b.rise, id);
}

/** The bare block, from `from` up, with a parapet round its roof. */
function shell({ b, id, kit, part }: Site, from = 0): void {
  const [x0, z0] = b.min, [x1, z1] = b.max, wall: FaceStyle = { color: b.color, surface: b.wall, id, outline: true }, t = 0.22;
  kit.boxAt(x0, z0, x1, z1, from, b.height - from, { ...wall, grounding: from === 0 ? 0.45 : 0, top: { color: b.roofColor, surface: 'paving' } });
  for (const [a, c, d, e] of [[x0, z0, x1, z0 + t], [x0, z1 - t, x1, z1], [x0, z0, x0 + t, z1], [x1 - t, z0, x1, z1]] as const) kit.boxAt(a, c, d, e, b.height, b.rise, { ...wall, top: { color: CREAM, surface: 'kerb' } });
  if (from === 0) kit.boxAt(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, 0, 0.45, part({ color: '#7a7670', surface: 'kerb' }));
}

/** Open ground under the house, on columns, with the family car in it. */
function stilts(site: Site): void {
  const { b, kit, id, floor, part, rng, front, side } = site, [x0, z0] = b.min, [x1, z1] = b.max, back = Math.min(4.4, (z1 - z0) * 0.5), in_ = Math.min(2.6, (x1 - x0) * 0.25);
  kit.boxAt(x0, z0, x1 - in_, z1 - back, 0, floor, part({ color: '#8f8a84', surface: 'plaster' }));
  kit.m.slab(x0, z0, x1, z1, 0.03, { color: '#8a857c', surface: 'paving' });
  const gaps = Math.max(2, Math.round(front.long / 4)), deep = Math.max(2, Math.round(side.long / 4)), column = { color: b.color, id, outline: true };
  for (let i = 0; i <= gaps; i++) { const a = (i / gaps) * (front.long - 0.4); front.put(a, a + 0.4, 0, floor, -0.4, 0, column); }
  for (let i = 1; i <= deep; i++) { const a = (i / deep) * (side.long - 0.4); side.put(a, a + 0.4, 0, floor, -0.4, 0, column); }
  // Cars under their covers, or not.
  for (let x = x0 + 2.3; x + 1.3 < x1 - 0.3; x += rng.range(2.8, 4.4)) {
    if (rng.next() < 0.3) continue;
    const color = rng.pick(['#f4f1e6', '#b8302f', '#3f6f9f', '#c3cacf', '#8f8a70']), car = kit.newId(), z = z1 - 2.5;
    kit.boxAt(x - 0.8, z - 1.7, x + 0.8, z + 1.8, 0.28, 0.55, { color, id: car, outline: true });
    kit.boxAt(x - 0.68, z - 1.3, x + 0.68, z + 0.7, 0.83, 0.5, { color: GLASS, id: car, outline: true, top: { color } });
    for (const dx of [-0.66, 0.5]) for (const dz of [-1.2, 1]) kit.boxAt(x + dx, z + dz - 0.28, x + dx + 0.18, z + dz + 0.28, 0, 0.5, { color: DARK, id: car });
    kit.boxAt(x - 0.7, z + 1.8, x + 0.7, z + 1.83, 0.5, 0.14, { color: '#fff0b8', id: car });
  }
}

/** A window with bars on it and a ledge over it, which is every window in the city. */
function barred(site: Site, wall: Wall, at: number, sill: number, h: number): void {
  const { id, part, trim } = site;
  wall.window(at, sill, h);
  for (const d of [-0.2, 0.06]) wall.put(at + d, at + d + 0.07, sill, h, 0.1, 0.13, { color: '#e6e0cc', id });
  wall.put(at - 0.72, at + 0.72, sill + h + 0.16, 0.1, 0, 0.42, part({ color: trim === '#3f8f90' ? CREAM : STONE }));
}

/** The box of an air conditioner, and the stain below it. */
function cooler(site: Site, wall: Wall, at: number, y: number): void {
  const { id, part } = site;
  wall.put(at, at + 0.85, y, 0.6, 0, 0.42, part({ color: '#e0e2dc' }));
  wall.put(at + 0.12, at + 0.56, y + 0.09, 0.42, 0.42, 0.44, { color: '#6f7f86', id });
  wall.put(at + 0.36, at + 0.48, y - 0.9, 0.9, 0, 0.02, { color: '#8f8272', id });
}

/** A rail, with a little of everything hung on it. */
function balcony(site: Site, from: number, to: number, y: number, solid: string | null, out = REACH): void {
  const { front, id, part, rng, trim } = site, high = 0.85;
  front.put(from, to, y - 0.14, 0.16, 0, out, part({ color: CREAM }));
  if (solid) front.put(from, to, y + 0.02, high, out - 0.1, out, part({ color: solid, top: { color: CREAM } }));
  else {
    for (let a = from; a < to; a += 0.32) front.put(a, a + 0.08, y + 0.02, high - 0.1, out - 0.07, out, { color: trim, id });
    front.put(from, to, y + high - 0.1, 0.09, out - 0.1, out + 0.02, part({ color: trim }));
  }
  front.put(to - 0.08, to, y + 0.02, high, 0, out, part({ color: solid ?? trim }));
  const what = rng.next();
  if (what < 0.35) for (let a = from + 0.25; a + 0.5 < to; a += rng.range(0.55, 0.95)) front.put(a, a + 0.46, y + 0.16, 0.74, out + 0.02, out + 0.06, part({ color: rng.pick(WASHING) }));
  else if (what < 0.65) for (let a = from + 0.2; a + 0.3 < to; a += 0.55) {
    front.put(a, a + 0.28, y + high, 0.2, out - 0.24, out, part({ color: '#b5603e' }));
    front.put(a - 0.04, a + 0.32, y + high + 0.2, 0.26, out - 0.28, out + 0.04, part({ color: rng.pick(['#4f8f4a', '#3f7f4f', '#e0558a']) }));
  }
}

/** Wide glass doors behind a balcony. */
function doors(site: Site, at: number, half: number, y: number, high: number): void {
  const { front, id, rng } = site, lit = rng.next() < 0.4;
  front.put(at - half - 0.1, at + half + 0.1, y, high + 0.1, 0, 0.05, { color: CREAM, id });
  front.put(at - half, at + half, y, high, 0.05, 0.08, lit ? { color: '#ffd27a', surface: 'glass', emissive: 0.7, id } : { color: GLASS, surface: 'glass', id });
  for (const d of half > 0.8 ? [-half / 3, half / 3] : [0]) front.put(at + d - 0.035, at + d + 0.035, y, high, 0.08, 0.1, { color: CREAM, id });
}

/** Painted or hung up, a word on a board. */
function board(site: Site, wall: Wall, text: string, at: number, y: number, size: number, most: number, [color, ink]: readonly [string, string], out = 0.16): void {
  const rows = pixels(text), fit = Math.min(size, (most - 0.3) / widthOf(rows)), half = (widthOf(rows) * fit) / 2 + 0.15, h = rows.length * fit + 0.22;
  wall.put(at - half, at + half, y - h / 2, h, 0, out, { color, id: site.id + 2, outline: true });
  wall.write(text, at, y, fit, out + 0.02, { color: ink, id: site.id + 2 });
}

const KINDS: Record<HomeKind, (site: Site) => void> = {
  /** A row of shops with their shutters up, and everybody else who pays rent above them. */
  shops(site) {
    const { b, front, side, floor, floors, id, kit, part, rng, trim } = site;
    shell(site);
    const bays = Math.max(1, Math.round(front.long / 3.1)), wide = front.long / bays, head = Math.min(2.5, floor * 0.8);
    for (let i = 0; i < bays; i++) {
      const a = i * wide + 0.22, c = (i + 1) * wide - 0.22, mid = (a + c) / 2, colors = rng.pick(BOARDS), closed = rng.next() < 0.22;
      front.put(a, c, 0.12, head - 0.1, 0, 0.05, { color: closed ? '#8f9aa0' : '#4a3b3c', id, ...(closed ? { surface: 'tiles' as const } : {}) });
      if (!closed) {
        front.put(a + 0.05, c - 0.05, head - 0.28, 0.1, 0.05, 0.12, { color: '#fff0c0', emissive: 0.9, id });
        for (const y of [0.62, 1.12, 1.62]) {
          front.put(a + 0.06, c - 0.06, y - 0.07, 0.07, 0.05, 0.24, { color: '#a8804f', id });
          for (let g = a + 0.14; g + 0.24 < c - 0.05; g += 0.33) front.put(g, g + 0.25, y, rng.range(0.16, 0.34), 0.06, 0.22, { color: rng.pick(GOODS), id });
        }
        front.put(a + 0.1, c - 0.1, 0.1, 0.46, 0.05, 0.5, part({ color: rng.pick(['#8d5f36', '#b8452f', '#3f6fa0', '#c9a070']), top: { color: '#d9c9a0' } }));
        // Whoever bought a window seat on the pavement hangs his stock on it.
        if (rng.next() < 0.4) for (let g = a + 0.1; g + 0.14 < c; g += 0.24) front.put(g, g + 0.15, head - 0.75, 0.5, 0.5, 0.54, { color: rng.pick(GOODS), id });
      }
      front.put(i * wide, i * wide + 0.24, 0, floor, 0, 0.14, part({ color: STONE }));
      const text = rng.pick(TRADES), rows = pixels(text);
      front.put(a - 0.1, c + 0.1, head + 0.06, Math.max(0.5, floor - head + 0.3), 0, 0.3, { color: colors[0], id: id + 2, outline: true });
      front.write(text, mid, head + 0.06 + Math.max(0.5, floor - head + 0.3) / 2, Math.min(0.066, (c - a - 0.1) / widthOf(rows)), 0.32, { color: colors[1], id: id + 2 });
    }
    front.put(front.long - 0.24, front.long, 0, floor, 0, 0.14, part({ color: STONE }));
    if (b.awning) kit.awning(b.min[0] + 0.2, b.max[0] - 0.2, b.max[1], head + 0.02, 1.25, [b.awning, '#f0e2bd'], id + 1);
    for (let s = 1; s < floors; s++) {
      const y = s * floor, n = Math.max(2, Math.round(front.long / 2.4));
      front.put(0, front.long + 0.25, y + 0.2, 0.12, 0, 0.28, part({ color: CREAM }));
      side.put(0, side.long, y - 0.1, 0.12, 0, 0.25, part({ color: CREAM }));
      for (let i = 0; i < n; i++) barred(site, front, ((i + 0.5) / n) * front.long, y + 1.05, 1.25);
      if (rng.next() < 0.5) balcony(site, 0.3, front.long * rng.range(0.4, 0.9), y + 0.3, null, 0.5);
      if (rng.next() < 0.75) board(site, front, rng.pick(UPSTAIRS), front.long * rng.range(0.3, 0.7), y + 2.66, 0.085, front.long * 0.7, rng.pick(BOARDS));
    }
    sideOf(site, 0);
    if (floors > 1) pipes(site, trim);
  },

  /** Old Delhi: arches, a bay window with a dome, green shutters, and a door that has outlived four owners. */
  haveli(site) {
    const { b, front, side, floor, floors, id, kit, part, rng } = site, wood = rng.pick(['#3f7f6a', '#2f6f8f', '#7a4a34', '#4f6f3f']), lace = rng.pick([CREAM, '#e0c9a0', '#d99a6a']);
    shell(site);
    /** Three steps make an arch, at this size. */
    const arch = (wall: Wall, at: number, y: number, half: number, high: number, style: FaceStyle): void => {
      wall.put(at - half - 0.14, at + half + 0.14, y - 0.06, high + 0.14, 0, 0.07, { color: lace, id });
      wall.put(at - half * 0.7 - 0.12, at + half * 0.7 + 0.12, y + high, 0.26, 0, 0.07, { color: lace, id });
      wall.put(at - half, at + half, y, high - 0.04, 0.07, 0.11, style);
      wall.put(at - half * 0.72, at + half * 0.72, y + high - 0.04, 0.12, 0.07, 0.11, style);
      wall.put(at - half * 0.36, at + half * 0.36, y + high + 0.08, 0.1, 0.07, 0.11, style);
    };
    const shutters = (wall: Wall, at: number, y: number): void => {
      arch(wall, at, y, 0.44, 1.25, rng.next() < 0.35 ? { color: '#ffd27a', emissive: 0.7, surface: 'glass', id } : { color: DARK, id });
      for (const d of [-0.66, 0.44]) wall.put(at + d, at + d + 0.24, y, 1.2, 0.08, 0.16, part({ color: wood }));
    };
    // A carved door up two steps, between seats where the men of the house used to sit.
    const door = front.long * 0.5;
    arch(front, door, 0.3, 0.62, 1.75, { color: '#6b3f2a', surface: 'planks', id });
    front.put(door - 0.04, door + 0.04, 0.3, 1.7, 0.11, 0.14, { color: '#d9a441', id });
    for (const [y, out] of [[0, 0.5], [0.15, 0.28]] as const) front.put(door - 0.95, door + 0.95, y, 0.16, 0, out, part({ color: '#b8705a' }));
    for (const a of [0.15, door + 1.1]) front.put(a, Math.max(a + 0.6, a === 0.15 ? door - 1.1 : front.long - 0.15), 0, 0.5, 0, 0.42, part({ color: lace, top: { color: '#b8705a' } }));
    for (const at of [door * 0.42, front.long - door * 0.42]) shutters(front, at, 0.95);
    for (let s = 1; s < floors; s++) {
      const y = s * floor, n = Math.max(2, Math.round(front.long / 2));
      for (const [d, h, out] of [[-0.18, 0.1, 0.2], [-0.08, 0.14, 0.34]] as const) { front.put(0, front.long + out, y + d, h, 0, out, part({ color: lace })); side.put(0, side.long, y + d, h, 0, out, part({ color: lace })); }
      // Brackets under the ledge.
      for (let a = 0.3; a < front.long; a += 0.7) front.put(a, a + 0.14, y - 0.4, 0.24, 0, 0.18, { color: lace, id });
      const bay = s === 1 || floors > 3;
      for (let i = 0; i < n; i++) { const at = ((i + 0.5) / n) * front.long; if (!bay || Math.abs(at - door) > 1.25) shutters(front, at, y + 0.85); }
      if (bay) jharokha(site, door, y, lace, wood);
      for (let a = 1.1; a < side.long - 0.6; a += 2.3) shutters(side, a, y + 0.85);
    }
    for (let a = 1.3; a < side.long - 0.6; a += 2.6) shutters(side, a, 0.95);
    // A lacework parapet.
    for (let a = 0.25; a < front.long - 0.2; a += 0.5) front.put(a, a + 0.2, b.height + 0.16, 0.26, -0.01, 0.02, { color: DARK, id });
    front.put(0, front.long + 0.2, b.height - 0.12, 0.16, 0, 0.3, part({ color: lace }));
    side.put(0, side.long, b.height - 0.12, 0.16, 0, 0.3, part({ color: lace }));
    if (rng.next() < 0.5) kit.halos.push({ position: { x: b.min[0] + door, y: 2.5, z: b.max[1] + 0.3 }, size: 24, color: '#ffc46a', opacity: 0.35, with: 'lamps', from: 0.1 });
  },

  /** A builder's house: one family to a floor, one balcony each, and a car for every cousin underneath. */
  floors(site) {
    const { b, front, side, floor, floors, id, part, rng, trim } = site, raised = floors > 2, cladding = rng.pick(['#8f5a44', '#6f7580', BRICK, '#a8875a', '#4f6f70']), solid = rng.next() < 0.45 ? rng.pick([CREAM, trim, cladding]) : null;
    shell(site, raised ? floor : 0);
    if (raised) stilts(site);
    const strip = Math.min(2.3, front.long * 0.24), left = rng.next() < 0.5, from = left ? strip : 0.2, to = left ? front.long - 0.2 : front.long - strip, lane = left ? strip / 2 : front.long - strip / 2;
    // The stairs run up inside a band of stone, which is how you know it was expensive.
    front.put(lane - strip / 2, lane + strip / 2, raised ? floor : 0, b.height - (raised ? floor : 0) + b.rise + 0.25, 0, 0.16, part({ color: cladding, surface: 'brick' }));
    for (let s = raised ? 1 : 0; s < floors; s++) {
      const y = s * floor;
      for (let k = 0; k < 3; k++) front.put(lane - 0.45, lane + 0.45, y + 0.6 + k * 0.62, 0.4, 0.16, 0.19, { color: k % 2 ? '#ffd88a' : GLASS, id, ...(k % 2 ? { emissive: 0.5 } : { surface: 'glass' as const }) });
      const units = to - from > 7 ? 2 : 1, each = (to - from) / units;
      for (let u = 0; u < units; u++) {
        const mid = from + each * (u + 0.5);
        doors(site, mid, Math.min(1.25, each * 0.28), y + 0.06, 2.15);
        if (each > 4.6) barred(site, front, mid - each * 0.36, y + 1, 1.1);
        if (s > 0) balcony(site, from + each * u + 0.06, from + each * (u + 1) - 0.06, y, solid);
      }
      if (s > 0) side.put(0, side.long, y - 0.12, 0.14, 0, 0.16, part({ color: CREAM }));
    }
    front.put(from - 0.2, to + 0.2, b.height - 0.14, 0.18, 0, REACH, part({ color: CREAM }));
    sideOf(site, raised ? 1 : 0);
    if (!raised) return;
    // The number, for the postman, who has given up.
    board(site, front, `${rng.pick(['A', 'B', 'C', 'D', 'E'])}-${rng.int(1, 240)}`, lane, floor - 0.45, 0.1, strip, ['#2b2d3c', '#ffe08a'], 0.1);
  },

  /** Government flats: four of everything on every floor, round a staircase with holes in it. */
  flats(site) {
    const { b, front, side, floor, floors, id, part, rng, trim } = site, raised = rng.next() < 0.4, low = raised ? floor : 0, tower = 2.7, middle = front.long / 2, band = rng.pick([BRICK, trim, '#b8705a', '#6f7f8a']);
    shell(site, low);
    if (raised) stilts(site);
    front.put(middle - tower / 2, middle + tower / 2, 0, b.height + b.rise + 0.5, 0, REACH - 0.15, part({ color: band, top: { color: CREAM } }));
    front.put(middle - 0.6, middle + 0.6, 0, 2.1, REACH - 0.15, REACH - 0.11, { color: DARK, id });
    const half = (front.long - tower) / 2, each = half / Math.max(1, Math.round(half / 3.6));
    for (let s = raised ? 1 : 0; s < floors; s++) {
      const y = s * floor;
      // Concrete blocks with holes, for air, light and pigeons.
      if (s > 0) for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) front.put(middle - 0.98 + c * 0.42, middle - 0.72 + c * 0.42, y + 0.45 + r * 0.44, 0.27, REACH - 0.15, REACH - 0.12, { color: (r + c + s) % 7 === 0 ? '#ffd88a' : DARK, id });
      for (const start of [0, middle + tower / 2]) for (let a = start; a + each < start + half + 0.01; a += each) {
        doors(site, a + each * 0.36, 0.55, y + 0.05, 2.05);
        barred(site, front, a + each * 0.78, y + 1, 1.05);
        if (s > 0) balcony(site, a + 0.1, a + each * 0.62, y, band);
        if (rng.next() < 0.3) cooler(site, front, a + each * 0.66, y + 0.25);
      }
      if (s > 0) {
        front.put(0, middle - tower / 2, y - 0.1, 0.12, 0, 0.12, part({ color: CREAM }));
        front.put(middle + tower / 2, front.long, y - 0.1, 0.12, 0, 0.12, part({ color: CREAM }));
      }
    }
    for (const a of [half * 0.5, middle + tower / 2 + half * 0.5]) front.put(a, a + 0.12, low, b.height - low, 0, 0.14, { color: '#7a5a4a', id });
    sideOf(site, raised ? 1 : 0, true);
    // The block's letter, big enough to see from the other block.
    const name = `${rng.pick(['A', 'B', 'C', 'D', 'E', 'F', 'G'])}-${rng.int(1, 48)}`;
    side.put(side.long / 2 - 1.5, side.long / 2 + 1.5, b.height - 1.95, 1.35, 0, 0.05, { color: CREAM, id });
    side.write(name, side.long / 2, b.height - 1.28, Math.min(0.2, 2.6 / widthOf(pixels(name))), 0.08, { color: band, id });
  },

  /** White, low and very quiet, behind a verandah with columns. */
  bungalow(site) {
    const { b, front, side, floors, floor, id, part } = site, out = 0.9;
    shell(site);
    front.put(0, front.long, 0, 0.45, 0, out + 0.1, part({ color: '#b8705a', surface: 'brick', top: { color: '#c98a6a' } }));
    const n = Math.max(4, Math.round(front.long / 2.2) + 1);
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1)) * (front.long - 0.34);
      front.put(a, a + 0.34, 0.45, 2.5, out - 0.36, out, part({ color: '#fbf6e8' }));
      front.put(a - 0.05, a + 0.39, 2.8, 0.16, out - 0.4, out + 0.04, part({ color: CREAM }));
      if (i < n - 1) doors(site, a + (front.long - 0.34) / (n - 1) / 2 + 0.17, 0.5, 0.46, 2);
    }
    front.put(-0.05, front.long + 0.15, 2.95, 0.34, 0, out + 0.25, part({ color: '#fbf6e8', top: { color: b.roofColor } }));
    for (let s = 1; s < floors; s++) for (let i = 0; i < n - 1; i++) barred(site, front, ((i + 0.5) / (n - 1)) * front.long, s * floor + 1, 1.3);
    side.put(0, side.long, b.height - 0.5, 0.16, 0, 0.5, part({ color: '#fbf6e8' }));
    for (let a = 1.5; a < side.long - 0.8; a += 2.7) barred(site, side, a, 1, 1.5);
    front.put(front.long / 2 - 0.7, front.long / 2 + 0.7, 0, 0.2, out, out + 0.5, part({ color: '#b8705a' }));
    front.put(0, front.long, b.height - 0.04, 0.1, 0, 0.08, { color: '#b8705a', id });
  },
};

/** The bay where somebody's aunt sees everything. */
function jharokha(site: Site, at: number, y: number, lace: string, wood: string): void {
  const { b, front, id, kit, part } = site, half = 0.95, out = REACH;
  front.put(at - half * 0.6, at + half * 0.6, y - 0.1, 0.22, 0, out * 0.6, part({ color: lace }));
  front.put(at - half, at + half, y + 0.12, 0.72, 0, out, part({ color: lace }));
  for (let a = at - half + 0.14; a + 0.2 < at + half; a += 0.34) front.put(a, a + 0.18, y + 0.28, 0.36, out, out + 0.03, { color: wood, id });
  front.put(at - half + 0.1, at + half - 0.1, y + 0.84, 1.12, 0, out - 0.14, { color: DARK, id });
  for (const d of [-half, -half / 3 - 0.06, half / 3 - 0.06, half - 0.12]) front.put(at + d, at + d + 0.12, y + 0.84, 1.12, out - 0.14, out, part({ color: lace }));
  front.put(at - half, at + half, y + 1.78, 0.2, out - 0.12, out - 0.01, { color: lace, id });
  front.put(at - half - 0.14, at + half + 0.14, y + 1.96, 0.13, 0, out + 0.14, part({ color: lace }));
  const x = b.min[0] + at, z = b.max[1] + out * 0.45;
  kit.m.cylinder({ x, y: y + 2.09, z }, 0.62, 0.48, 0.26, 9, part({ color: '#d99a6a' }));
  kit.m.cylinder({ x, y: y + 2.35, z }, 0.48, 0.1, 0.22, 9, part({ color: '#d99a6a' }));
  kit.m.cylinder({ x, y: y + 2.57, z }, 0.05, 0.02, 0.24, 5, { color: '#d9a441', id });
}

/** The wall towards the neighbour: windows, coolers and pipes. */
function sideOf(site: Site, from: number, bare = false): void {
  const { side, floor, floors, b, rng, id } = site, n = Math.max(2, Math.round(side.long / 3.2));
  for (let s = from; s < floors; s++) for (let i = 0; i < n; i++) {
    const at = ((i + 0.5) / n) * side.long;
    if (bare && s === floors - 1 && Math.abs(at - side.long / 2) < 2.2) continue;
    barred(site, side, at, s * floor + 1, 1.15);
    if (rng.next() < 0.35 && i < n - 1) cooler(site, side, at + side.long / n / 2 - 0.42, s * floor + 0.9);
  }
  side.put(side.long - 0.5, side.long - 0.38, from * floor, b.height - from * floor, 0, 0.12, { color: '#7a5a4a', id });
}

function pipes({ front, b, id }: Site, color: string): void {
  front.put(front.long - 0.45, front.long - 0.34, 0.5, b.height - 0.5, 0.14, 0.24, { color, id });
}

/** Where the city keeps its water, its washing, and the room that is not on the plans. */
function roof(site: Site, room: number): void {
  const { b, kit, id, part, rng } = site, [x0, z0] = b.min, [x1, z1] = b.max, w = x1 - x0, d = z1 - z0, top = b.height, at = (u: number, v: number): [number, number] => [x0 + 0.8 + (w - 1.6) * u, z0 + 0.8 + (d - 1.6) * v];
  if (room > 1.9 && w > 5.5 && d > 6) {
    // The head of the stairs, with its own door and a tin roof over it.
    const [x, z] = at(0.02, 0.05), a = Math.min(3, w * 0.36);
    kit.boxAt(x, z, x + a, z + 2.4, top, 2.1, part({ color: b.color, surface: b.wall, top: { color: b.roofColor } }));
    kit.boxAt(x - 0.15, z - 0.1, x + a + 0.25, z + 2.7, top + 2.1, 0.12, part({ color: CREAM }));
    kit.boxAt(x + 0.5, z + 2.4, x + 1.3, z + 2.45, top, 1.75, { color: site.trim, id });
    const [tx, tz] = [x + a * 0.5, z + 1.15];
    if (room > 3.4) tank(site, tx, tz, top + 2.22);
  }
  const tanks = b.home === 'flats' ? Math.max(2, Math.round(w / 4)) : w > 8 ? 2 : 1;
  for (let i = 0; i < tanks; i++) {
    const [x, z] = b.home === 'flats' ? at((i + 0.7) / tanks, 0.45) : at(0.62 + i * 0.3, 0.14);
    kit.boxAt(x - 0.62, z - 0.62, x + 0.62, z + 0.62, top, 0.45, part({ color: BRICK, surface: 'brick' }));
    tank(site, x, z, top + 0.45);
  }
  if (rng.next() < 0.5) {
    const [x, z] = at(0.9, 0.9);
    kit.boxAt(x - 0.05, z - 0.05, x + 0.05, z + 0.05, top, 0.7, { color: STEEL, id });
    kit.m.cylinder({ x, y: top + 0.6, z }, 0.12, 0.44, 0.16, 9, part({ color: '#d9dcda', top: { color: '#b4bcbc' } }));
  }
  if (rng.next() < 0.6 && w > 5) {
    const [a, z] = at(0.08, 0.84), [c] = at(0.66, 0.84);
    for (const x of [a, c]) kit.boxAt(x - 0.04, z - 0.04, x + 0.04, z + 0.04, top, 1.45, { color: '#7a5a44', id });
    kit.boxAt(a, z - 0.015, c, z + 0.015, top + 1.4, 0.04, { color: CREAM, id });
    for (let x = a + 0.15; x + 0.5 < c; x += rng.range(0.55, 0.85)) kit.boxAt(x, z - 0.02, x + 0.45, z + 0.02, top + 0.62, 0.78, part({ color: rng.pick(WASHING) }));
  }
  // A string bed, for the nights when the power goes.
  if (rng.next() < 0.3 && w > 7) {
    const [x, z] = at(0.72, 0.6);
    kit.boxAt(x - 0.9, z - 0.42, x + 0.9, z + 0.42, top + 0.3, 0.1, part({ color: '#7a3f2a', top: { color: '#e6d2a0', surface: 'planks' } }));
  }
}

function tank({ kit, part }: Site, x: number, z: number, y: number): void {
  kit.m.cylinder({ x, y, z }, 0.56, 0.56, 0.95, 9, part({ color: TANK }));
  kit.m.cylinder({ x, y: y + 0.95, z }, 0.5, 0.2, 0.16, 9, part({ color: LID }));
}
