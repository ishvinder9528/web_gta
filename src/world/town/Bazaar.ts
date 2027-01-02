import type { Rng } from '../../core/Rng';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit, Pair } from '../Kit';
import { FILMS, paintPoster } from './Posters';
import { pixels, widthOf } from './Signs';
import { Spot, type Facing } from './Spot';

const WOOD = '#8a6244', DARK = '#3b2f38', STEEL = '#b9c7c9', BRASS = '#d9a441', SAFFRON = '#f08a2c', WHITE = '#f4efe0', GREEN = '#3f8f4f', MARIGOLD = ['#f2a12e', '#e8702a'], TYRE = '#2a2733';
const wood: FaceStyle = { color: WOOD, surface: 'planks', outline: true };

/** Somebody who runs a stall, or has stopped at one. They belong to it and never leave. */
export interface Folk {
  x: number;
  z: number;
  heading: number;
  /** Name of what they wear. */
  outfit: string;
  clip: 'idle' | 'talk';
}

/** Something at the side of the road that life goes on around. */
export interface Stall {
  kind: StallKind;
  at: Pair;
  front: Facing;
  /** Written on it, top line first. */
  words?: readonly [string, string];
}

interface Design {
  /** Along the road, and back from it. */
  size: readonly [number, number];
  /** Its highest point. It is left out where that would hide a road. */
  high: number;
  draw(s: Spot, rng: Rng, folk: (u: number, v: number, outfit: string, turn?: number, clip?: Folk['clip']) => void, words: readonly [string, string]): void;
}

/** Spoked wheels, as on every cart. */
function wheels(s: Spot, at: readonly (readonly [number, number])[], r = 0.36): void {
  for (const [u, v] of at) for (const [half, color, grow] of [[0.04, TYRE, 0], [0.05, STEEL, -0.09]] as const) {
    const k = r + grow;
    s.box(u - k, v - half, u + k, v + half, r - k * 0.55, k * 1.1, { color });
    s.box(u - k * 0.6, v - half - 0.005, u + k * 0.6, v + half + 0.005, r - k, k * 2, { color });
  }
}

/** A flat barrow on four bicycle wheels. Returns the height of its top. */
function barrow(s: Spot, w: number, d: number, color: string): number {
  wheels(s, [[-w / 2 + 0.45, d / 2], [w / 2 - 0.45, d / 2], [-w / 2 + 0.45, -d / 2], [w / 2 - 0.45, -d / 2]]);
  const id = s.kit.newId();
  s.box(-w / 2, -d / 2, w / 2, d / 2, 0.62, 0.22, { color, surface: 'planks', id, outline: true, top: { color: '#c9a070', surface: 'planks' } });
  s.solid(-w / 2, -d / 2, w / 2, d / 2, 0, 0.95);
  return 0.84;
}

function poles(s: Spot, u: number, v: number, from: number, back: number, fore: number): void {
  for (const k of [-1, 1]) {
    s.box(k * u - 0.04, v - 0.04, k * u + 0.04, v + 0.04, from, fore - from, { color: WOOD });
    s.box(k * u - 0.04, -v - 0.04, k * u + 0.04, -v + 0.04, from, back - from, { color: WOOD });
  }
}

/** A bulb on a wire, for the evening. */
function bulb(s: Spot, u: number, v: number, y: number, real = false): void {
  s.drum(u, v, y, 0.06, 0.06, 0.13, { color: '#ffe2a0', emissive: 1, id: s.kit.newId() }, 6);
  const at = s.p(u, v, y);
  s.kit.halos.push({ position: at, size: 30, color: '#ffc46a', opacity: 0.4, with: 'lamps', from: 0.05 });
  if (real) s.kit.lamps.push({ position: { ...at, y: y - 0.2 }, radius: 5, color: '#ffbe6a', from: 0.05 });
}

/** A neat pile, widest at the bottom. */
function heap(s: Spot, u: number, v: number, y: number, r: number, color: string): void {
  const id = s.kit.newId();
  s.drum(u, v, y, r, r * 0.8, r * 0.5, { color, id, outline: true }, 7);
  s.drum(u, v, y + r * 0.5, r * 0.66, r * 0.2, r * 0.5, { color, id, outline: true }, 6);
}

function bench(s: Spot, u0: number, v0: number, u1: number, v1: number): void {
  const id = s.kit.newId();
  s.box(u0, v0, u1, v1, 0.36, 0.1, { ...wood, color: '#a37f5a', id });
  for (const [u, v] of [[u0 + 0.1, v0 + 0.05], [u1 - 0.1, v1 - 0.05]] as const) s.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0, 0.36, { color: DARK, id });
  s.solid(u0, v0, u1, v1, 0, 0.46);
}

/** Four legs, a long back and a hump. */
function cow(s: Spot, u: number, v: number, way: 1 | -1, lying: boolean, color: string, spot: string): void {
  const id = s.kit.newId(), skin: FaceStyle = { color, id, outline: true }, y = lying ? 0.08 : 0.62, f = (a: number): number => u + way * a;
  const part = (a0: number, a1: number, v0: number, v1: number, low: number, h: number, style: FaceStyle): void => s.box(Math.min(f(a0), f(a1)), v + v0, Math.max(f(a0), f(a1)), v + v1, low, h, style);
  part(-0.85, 0.6, -0.3, 0.3, y, 0.62, skin);
  part(-0.4, 0.1, -0.31, 0.31, y + 0.2, 0.43, { color: spot, id });
  part(0.25, 0.6, -0.2, 0.2, y + 0.62, 0.17, skin);
  part(0.6, 0.85, -0.16, 0.16, y + 0.3, 0.46, skin);
  part(0.8, 1.22, -0.17, 0.17, y + 0.42, 0.34, skin);
  part(1.2, 1.3, -0.14, 0.14, y + 0.42, 0.2, { color: '#d9a58c', id });
  for (const k of [-1, 1]) {
    part(0.84, 0.92, k * 0.3 - 0.08, k * 0.3 + 0.08, y + 0.64, 0.09, skin);
    part(0.84, 0.91, k * 0.15 - 0.03, k * 0.15 + 0.03, y + 0.76, 0.22, { color: '#5b5048', id });
    if (!lying) for (const a of [-0.72, 0.42]) part(a - 0.09, a + 0.09, k * 0.2 - 0.08, k * 0.2 + 0.08, 0, y, skin);
  }
  // A garland, because somebody loves her.
  part(0.6, 0.7, -0.19, 0.19, y + 0.26, 0.1, { color: SAFFRON, id });
  part(-0.92, -0.85, -0.03, 0.03, y + 0.05, 0.5, { color: spot, id });
  const c = s.p(u, v, 0);
  s.kit.physics.addBox({ ...c, y: y / 2 + 0.35 }, { x: 0.5, y: y / 2 + 0.35, z: 0.5 });
}

function dog(s: Spot, u: number, v: number, color: string): void {
  const id = s.kit.newId(), fur: FaceStyle = { color, id, outline: true };
  s.box(u - 0.34, v - 0.15, u + 0.28, v + 0.15, 0, 0.24, fur);
  s.box(u + 0.2, v - 0.1, u + 0.48, v + 0.14, 0, 0.2, fur);
  s.box(u + 0.24, v - 0.1, u + 0.32, v - 0.02, 0.2, 0.09, { color: DARK, id });
  s.box(u - 0.46, v, u - 0.3, v + 0.07, 0, 0.08, fur);
}

/** A tree drawn elsewhere stands in the middle of this. */
const PLATFORM = 1.25;

export const STALLS = {
  /** Where the whole street stops for tea. */
  tapri: {
    size: [4.4, 3.2], high: 2.75,
    draw(s, rng, folk) {
      const tarp = rng.pick(['#2f6fb0', '#3f7fc0', '#2f8f7a']), id = s.kit.newId();
      // The box of a shop: counter, back shelf, and a tarpaulin with bricks on it.
      s.box(-1.5, 0.1, 1.5, 0.65, 0, 0.95, { color: rng.pick(['#c9503c', '#2f7f86', '#3f6fa0']), surface: 'planks', id, outline: true, grounding: 0.4, top: { color: '#c9b08a' } });
      s.box(-1.6, -1.5, 1.6, -1.35, 0, 2.1, { color: '#7f9a8a', surface: 'corrugated', id, outline: true });
      for (const y of [0.95, 1.45]) s.box(-1.45, -1.35, 1.45, -1.08, y, 0.06, { color: WOOD, id });
      for (let i = 0; i < 9; i++) for (const y of [1.01, 1.51]) s.box(-1.35 + i * 0.3, -1.3, -1.17 + i * 0.3, -1.14, y, rng.range(0.16, 0.3), { color: rng.pick(['#e9a52c', '#c9503c', '#f4efe0', '#3f8f4f', '#5b63a0']), id });
      s.solid(-1.6, -1.5, 1.6, -1.35, 0, 2.1);
      s.solid(-1.5, 0.1, 1.5, 0.65, 0, 0.95);
      poles(s, 1.62, 1.5, 0, 2.7, 2.3);
      s.sheet(-1.9, -1.6, 1.9, 1.55, 2.72, 2.3, { color: tarp, id: s.kit.newId(), outline: true });
      for (const u of [-1.2, 0.3, 1.3]) s.box(u, -1.4, u + 0.3, -1.25, 2.68, 0.12, { color: '#a9604a' });
      // The stove, the big aluminium pan, and the kettle.
      s.drum(-0.9, 0.38, 0.95, 0.2, 0.2, 0.14, { color: DARK }, 8);
      s.drum(-0.9, 0.38, 1.02, 0.19, 0.19, 0.02, { color: '#ff8a3c', emissive: 1 }, 8);
      s.drum(-0.9, 0.38, 1.09, 0.2, 0.26, 0.2, { color: STEEL, id: s.kit.newId(), outline: true, top: { color: '#a8643c' } }, 8);
      s.drum(-0.3, 0.38, 0.95, 0.17, 0.1, 0.24, { color: BRASS, id: s.kit.newId(), outline: true }, 7);
      s.box(-0.16, 0.34, -0.04, 0.42, 1.06, 0.07, { color: BRASS });
      // Glasses in their wire, and jars of biscuits.
      for (let i = 0; i < 6; i++) s.drum(0.12 + (i % 3) * 0.13, 0.3 + Math.floor(i / 3) * 0.14, 0.95, 0.045, 0.055, 0.12, { color: '#c98a4a' }, 5);
      for (let i = 0; i < 3; i++) s.drum(0.72 + i * 0.28, 0.36, 0.95, 0.11, 0.11, 0.26, { color: ['#e0b070', '#c98a5a', '#e6d2a0'][i] as string, id: s.kit.newId(), outline: true, top: { color: '#c9503c' } }, 7);
      bench(s, -1.9, 1.1, -0.5, 1.42);
      s.drum(1.5, 1.25, 0, 0.18, 0.15, 0.42, { color: '#c9503c', id: s.kit.newId(), outline: true }, 7);
      s.board('chai', 0, 1.6, 1.92, '#c9302c', '#fff2cf', 0.07);
      bulb(s, 0.4, 0.5, 1.9, true);
      folk(-0.1, -0.55, 'Chaiwala', 0, 'talk');
      folk(-1.2, 1.9 - 0.2, rng.pick(['Sardar ji', 'Uncle', 'Kurta']), Math.PI, 'talk');
      if (rng.next() < 0.6) folk(1.95, 0.7, rng.pick(['College girl', 'Delivery rider', 'Turban']), -2.2);
    },
  },

  paan: {
    size: [2.2, 2], high: 2.6,
    draw(s, rng, folk) {
      const id = s.kit.newId(), color = rng.pick(['#c9302c', '#2f8f4a', '#d8702a']);
      s.box(-0.95, -0.8, 0.95, 0.5, 0.3, 0.75, { color, surface: 'planks', id, outline: true, top: { color: '#c9302c' } });
      for (const u of [-0.85, 0.75]) s.box(u, -0.7, u + 0.1, 0.4, 0, 0.3, { color: DARK, id });
      s.box(-0.95, -0.9, 0.95, -0.8, 1.05, 1.25, { color, id, outline: true });
      for (const u of [-0.95, 0.87]) s.box(u, -0.8, u + 0.08, 0.45, 1.05, 1.15, { color, id, outline: true });
      s.sheet(-1.1, -0.95, 1.1, 0.85, 2.5, 2.25, { color: '#8f9a9a', surface: 'corrugated', id: s.kit.newId(), outline: true });
      // Strings of shiny packets, folded leaves, and brass pots.
      for (let i = 0; i < 6; i++) s.box(-0.8 + i * 0.28, 0.42, -0.62 + i * 0.28, 0.45, 1.55, 0.55, { color: MARIGOLD[i % 2] as string, id });
      for (let i = 0; i < 4; i++) s.drum(-0.6 + i * 0.28, 0.15, 1.05, 0.1, 0.1, 0.07, { color: GREEN }, 6);
      for (const u of [0.55, 0.75]) s.drum(u, 0.2, 1.05, 0.08, 0.06, 0.16, { color: BRASS }, 6);
      s.solid(-0.95, -0.9, 0.95, 0.5, 0, 2.2);
      s.board('paan', 0, 0.9, 1.95, '#1f5f3a', '#ffe08a', 0.07);
      bulb(s, 0, 0.3, 1.95);
      folk(0.9, 0.95, rng.pick(['Uncle', 'Kurta', 'Delivery rider']), Math.PI, 'talk');
    },
  },

  golgappe: {
    size: [2.6, 2.4], high: 2.5,
    draw(s, rng, folk) {
      const y = barrow(s, 1.9, 1, '#c9503c'), id = s.kit.newId();
      // A glass case heaped with puris, and the clay pot of sharp green water.
      s.box(-0.85, -0.35, 0.25, 0.35, y, 0.6, { color: '#e6c27a', id, outline: true, surface: 'glass' });
      heap(s, -0.3, 0, y + 0.6, 0.36, '#e3b05a');
      s.drum(0.6, 0.05, y, 0.2, 0.28, 0.2, { color: '#b5603e', id, outline: true }, 9);
      s.drum(0.6, 0.05, y + 0.2, 0.28, 0.17, 0.22, { color: '#c9302c', id, outline: true, top: { color: '#5f8f3a' } }, 9);
      poles(s, 0.9, 0.45, y, 2.35, 2.2);
      s.sheet(-1.2, -0.75, 1.2, 0.8, 2.4, 2.15, { color: rng.pick(['#e9b52c', '#d8702a', '#2f8f90']), id: s.kit.newId(), outline: true });
      s.board('golgappe', 0, 0.84, 1.66, '#1f4f8f', '#ffe08a', 0.055);
      bulb(s, 0, 0, 2);
      folk(-0.2, -0.85, 'Apron', 0, 'talk');
      folk(0.9, 1, rng.pick(['Saree', 'College girl', 'Salwar']), Math.PI + 0.3);
      if (rng.next() < 0.5) folk(-0.9, 1, rng.pick(['Saree red', 'Uncle']), Math.PI - 0.3);
    },
  },

  phal: {
    size: [3, 2.2], high: 2.5,
    draw(s, rng, folk) {
      const y = barrow(s, 2.5, 1.2, rng.pick(['#3f7fa0', '#4f8f5a', '#c98a3a'])), fruit = ['#f0a02c', '#c9302c', '#8fb53a', '#f2d23c', '#e8702a', '#7a3f7a'];
      for (let i = 0; i < 4; i++) for (const v of [-0.3, 0.27]) heap(s, -0.92 + i * 0.6, v, y, 0.27, fruit[rng.int(0, 5)] as string);
      // The scales.
      s.box(1.02, -0.05, 1.08, 0.05, y, 0.55, { color: DARK });
      poles(s, 1.2, 0.55, y, 2.4, 2.2);
      s.sheet(-1.4, -0.8, 1.4, 0.85, 2.42, 2.12, { color: rng.pick(['#d8a03a', '#4f7fb0', '#c96a4a', '#7a9a5a']), id: s.kit.newId(), outline: true });
      if (rng.next() < 0.5) s.board('phal', 0, 0.9, 1.6, '#2f7f3f', '#fff2cf', 0.06);
      folk(0.2, -0.95, rng.pick(['Vendor', 'Turban']), 0, 'talk');
      if (rng.next() < 0.6) folk(-0.8, 1, rng.pick(['Saree', 'Salwar', 'Saree red']), Math.PI);
    },
  },

  juice: {
    size: [2.8, 2.2], high: 2.6,
    draw(s, rng, folk) {
      const y = barrow(s, 2.2, 1.1, '#3f9a5a'), id = s.kit.newId();
      // The cane press with its big iron wheel.
      s.box(-0.75, -0.25, -0.15, 0.25, y, 0.75, { color: '#3f6fa0', id, outline: true });
      s.box(-0.9, 0.26, 0, 0.32, y + 0.05, 0.9, { color: '#c9302c', id, outline: true });
      for (let i = 0; i < 5; i++) s.box(0.1, -0.4 + i * 0.1, 1.05, -0.33 + i * 0.1, y + (i % 2) * 0.08, 0.08, { color: i % 2 ? '#9fb54a' : '#7f9a3a', id });
      for (let i = 0; i < 4; i++) s.drum(0.3 + i * 0.2, 0.35, y, 0.06, 0.07, 0.17, { color: '#cfd86a' }, 6);
      poles(s, 1.05, 0.5, y, 2.45, 2.25);
      s.sheet(-1.3, -0.8, 1.3, 0.8, 2.48, 2.2, { color: '#4f9f4f', id: s.kit.newId(), outline: true });
      s.board('juice', 0, 0.85, 1.72, '#e9a52c', '#7a1f1f', 0.06);
      folk(-0.3, -0.9, 'Vendor', 0);
      folk(0.9, 1, rng.pick(['Delivery rider', 'College girl', 'Sardar ji']), Math.PI, 'talk');
    },
  },

  phool: {
    size: [3, 2.2], high: 2.3,
    draw(s, rng, folk) {
      const id = s.kit.newId();
      for (const [v, y, h] of [[0.35, 0, 0.35], [-0.15, 0, 0.62]] as const) s.box(-1.2, v - 0.25, 1.2, v + 0.25, y, h, { color: WOOD, surface: 'planks', id, outline: true });
      for (let i = 0; i < 5; i++) {
        s.drum(-0.95 + i * 0.47, 0.35, 0.35, 0.16, 0.2, 0.14, { color: '#b08a5a', outline: true, id: s.kit.newId(), top: { color: [...MARIGOLD, '#c9304a', WHITE, '#e86a8a'][i] as string } }, 7);
        heap(s, -0.95 + i * 0.47, -0.15, 0.62, 0.2, [...MARIGOLD, WHITE, '#c9304a', '#f2d23c'][(i * 2) % 5] as string);
      }
      // Garlands by the metre.
      for (const u of [-1.3, 1.3]) s.box(u - 0.04, -0.5, u + 0.04, -0.42, 0, 2.1, { color: WOOD });
      s.box(-1.3, -0.49, 1.3, -0.43, 2.05, 0.06, { color: WOOD });
      for (let i = 0; i < 11; i++) s.box(-1.2 + i * 0.23, -0.5, -1.06 + i * 0.23, -0.4, 2.05 - 0.7 - (i % 3) * 0.16, 0.7 + (i % 3) * 0.16, { color: i % 4 === 3 ? WHITE : (MARIGOLD[i % 2] as string), id });
      s.solid(-1.2, -0.5, 1.2, 0.6, 0, 0.7);
      if (rng.next() < 0.7) s.board('phool', 0, 0.66, 0.02, '#8f2f5f', '#ffe08a', 0.032);
      folk(0.4, -0.85, 'Saree', 0, 'talk');
    },
  },

  bhutta: {
    size: [1.9, 1.9], high: 2.5,
    draw(s, rng, folk) {
      const id = s.kit.newId();
      s.box(-0.6, -0.1, 0.6, 0.5, 0, 0.5, { color: '#7a5a44', surface: 'planks', id, outline: true });
      s.drum(-0.25, 0.2, 0.5, 0.25, 0.3, 0.12, { color: DARK, id, outline: true, top: { color: '#ff7a2c', emissive: 0.9 } }, 9);
      for (let i = 0; i < 4; i++) s.box(-0.5 + i * 0.13, 0.05, -0.42 + i * 0.13, 0.35, 0.64, 0.08, { color: i % 2 ? '#e9c23c' : '#c98a2c' });
      for (let i = 0; i < 4; i++) s.box(0.15, 0 + i * 0.11, 0.52, 0.08 + i * 0.11, 0.5, 0.1, { color: i % 2 ? '#7fa04a' : '#e9c23c' });
      // One very large umbrella.
      s.box(0.66, -0.3, 0.72, -0.24, 0, 2.2, { color: STEEL });
      const c = rng.pick(['#c9302c', '#2f6fb0', '#e9a52c']);
      s.drum(0.35, -0.1, 2, 1.1, 0.08, 0.42, { color: c, id: s.kit.newId(), outline: true }, 8);
      s.solid(-0.6, -0.1, 0.6, 0.5, 0, 0.6);
      folk(-0.1, -0.5, 'Turban');
    },
  },

  akhbar: {
    size: [2.4, 1.6], high: 1.2,
    draw(s, rng, folk) {
      const id = s.kit.newId();
      s.box(-1, -0.4, 1, 0.45, 0, 0.4, { color: WOOD, surface: 'planks', id, outline: true });
      for (let i = 0; i < 6; i++) for (const v of [-0.2, 0.22]) s.box(-0.95 + i * 0.32, v - 0.17, -0.69 + i * 0.32, v + 0.17, 0.4, rng.range(0.05, 0.18), { color: rng.pick([WHITE, '#d9d2bd', '#c9503c', '#e9b52c', '#5b7fb0']), id, outline: true });
      s.solid(-1, -0.4, 1, 0.45, 0, 0.5);
      s.board('akhbar', 0, -0.5, 0.42, '#2f4f7f', WHITE, 0.055);
      folk(1.05, -0.1, 'Uncle', -0.5);
    },
  },

  /** A chair, a mirror on a wall that is not his, and a queue. */
  nai: {
    size: [2.8, 2.2], high: 2.3,
    draw(s, rng, folk) {
      const id = s.kit.newId();
      s.box(-1.2, -0.95, 1.2, -0.85, 0, 2, { color: '#6fa0a8', id, outline: true });
      s.box(-0.9, -0.85, -0.1, -0.82, 0.9, 0.8, { color: '#cfe4e6', surface: 'glass', id, outline: true });
      s.box(-1.1, -0.85, 0.1, -0.6, 0.72, 0.07, { color: WOOD, id });
      for (let i = 0; i < 4; i++) s.drum(-0.95 + i * 0.22, -0.7, 0.79, 0.04, 0.04, 0.15, { color: rng.pick(['#3f8fc0', '#c9302c', '#f4efe0', '#3f9a5a']) }, 5);
      s.box(-0.75, -0.25, -0.2, 0.25, 0.42, 0.12, { color: '#c9302c', id, outline: true });
      s.box(-0.75, 0.2, -0.2, 0.3, 0.54, 0.55, { color: '#c9302c', id, outline: true });
      s.box(-0.55, -0.08, -0.4, 0.08, 0, 0.42, { color: STEEL, id });
      s.sheet(-1.35, -1, 1.35, 0.7, 2.3, 2.08, { color: '#c9b48a', id: s.kit.newId(), outline: true });
      s.solid(-1.2, -0.95, 1.2, -0.85, 0, 2);
      s.solid(-0.75, -0.25, -0.2, 0.3, 0, 1);
      s.board('nai', 0.65, -0.78, 1.15, '#c9302c', WHITE, 0.06);
      folk(0.25, 0.1, 'Vendor', -1.6, 'talk');
      bench(s, 0.6, 0.55, 1.35, 0.85);
    },
  },

  /** String beds, a clay oven, and dal that has been on since yesterday. */
  dhaba: {
    size: [6, 3.8], high: 2.9,
    draw(s, rng, folk) {
      const id = s.kit.newId();
      s.box(-2.8, -1.8, 1, -1.65, 0, 2.3, { color: '#3f9a8a', id, outline: true });
      s.box(-2.8, -0.9, -0.2, -0.4, 0, 0.9, { color: '#d8702a', id, outline: true, top: { color: '#c9c0a8' } });
      for (let i = 0; i < 4; i++) s.drum(-2.5 + i * 0.55, -0.65, 0.9, 0.18, 0.24, 0.22, { color: STEEL, id: s.kit.newId(), outline: true, top: { color: ['#d9902c', '#8f3f2a', '#e6d2a0', '#5f7f3a'][i] as string } }, 8);
      s.drum(0.5, -0.8, 0, 0.46, 0.34, 0.85, { color: '#b5704a', id: s.kit.newId(), outline: true, top: { color: '#ff8a3c', emissive: 0.8 } }, 9);
      poles(s, 2.7, 1.7, 0, 2.8, 2.45);
      s.sheet(-3, -1.9, 3, 0.4, 2.85, 2.5, { color: '#c98a4a', surface: 'tiles', id: s.kit.newId(), outline: true });
      for (const u of [-1.9, 1.5]) {
        const bed = s.kit.newId();
        s.box(u - 0.95, 0.75, u + 0.95, 1.6, 0.36, 0.1, { color: WOOD, id: bed, outline: true, top: { color: '#e6d2a0', surface: 'planks' } });
        for (const a of [-0.88, 0.88]) for (const v of [0.82, 1.53]) s.box(u + a - 0.05, v - 0.05, u + a + 0.05, v + 0.05, 0, 0.5, { color: '#7a3f2a', id: bed });
        s.solid(u - 0.95, 0.75, u + 0.95, 1.6, 0, 0.46);
      }
      s.solid(-2.8, -1.8, 1, -1.65, 0, 2.3);
      s.solid(-2.8, -0.9, -0.2, -0.4, 0, 0.9);
      s.kit.physics.addCylinder(s.p(0.5, -0.8, 0.42), 0.42, 0.46);
      s.board('dhaba', -0.4, 0.45, 2.05, '#c9302c', '#ffe08a', 0.085);
      bulb(s, 0, -0.2, 2.2, true);
      folk(-1.4, -1.25, 'Apron', 0, 'talk');
      folk(1.3, -0.9, 'Sardar ji', -1.2);
      folk(0, 1.3, rng.pick(['Uncle', 'Turban']), 1.4, 'talk');
    },
  },

  cycle: {
    size: [2.9, 1.7], high: 1.9,
    draw(s, rng, folk) {
      // A cycle rickshaw, resting. The seat is for passengers and, at two in the afternoon, for its owner.
      const id = s.kit.newId(), c = rng.pick(['#c9302c', '#2f8f4a', '#3f5fa0', '#d8902a']);
      wheels(s, [[-0.75, 0.42], [-0.75, -0.42], [1, 0]], 0.4);
      s.box(-1.15, -0.38, -0.25, 0.38, 0.55, 0.3, { color: c, id, outline: true });
      s.box(-1.2, -0.38, -1.08, 0.38, 0.85, 0.5, { color: c, id, outline: true });
      s.box(-1.25, -0.44, -0.35, 0.44, 1.55, 0.12, { color: '#2f4f5f', id, outline: true, top: { color: rng.pick(['#e9b52c', '#3f8fc0', '#d8702a']) } });
      for (const v of [-0.4, 0.36]) for (const u of [-1.2, -0.42]) s.box(u, v, u + 0.04, v + 0.04, 0.85, 0.7, { color: STEEL, id });
      s.box(-0.3, -0.03, 0.95, 0.03, 0.5, 0.07, { color: c, id });
      s.box(0.3, -0.03, 0.36, 0.03, 0.5, 0.42, { color: c, id });
      s.box(0.2, -0.1, 0.48, 0.1, 0.92, 0.07, { color: DARK, id });
      s.box(0.88, -0.03, 0.94, 0.03, 0.5, 0.55, { color: c, id });
      s.box(0.86, -0.27, 0.92, 0.27, 1.02, 0.05, { color: STEEL, id });
      s.solid(-1.2, -0.45, 1.3, 0.45, 0, 1);
      folk(0.45, 0.72, 'Turban', 0.4);
    },
  },

  cow: {
    size: [3, 1.6], high: 1.7,
    draw(s, rng) {
      const white = rng.next() < 0.6;
      cow(s, 0, 0, rng.next() < 0.5 ? 1 : -1, rng.next() < 0.45, white ? '#efe6d4' : '#b0764a', white ? '#dcc9ac' : '#8f5a38');
    },
  },

  cows: {
    size: [5.4, 3], high: 1.7,
    draw(s) {
      cow(s, -1.2, -0.6, 1, true, '#efe6d4', '#c98a5a');
      cow(s, 1.3, 0.5, -1, false, '#b0764a', '#efe6d4');
      s.drum(0.2, -1, 0, 0.55, 0.6, 0.3, { color: '#8f8a84', id: s.kit.newId(), outline: true, top: { color: '#8fae5a' } }, 9);
    },
  },

  dogs: {
    size: [2, 1.4], high: 0.6,
    draw(s, rng) {
      dog(s, -0.4, 0.1, rng.pick(['#c9985a', '#e0c69a', '#5b4a44']));
      if (rng.next() < 0.6) dog(s, 0.45, -0.35, rng.pick(['#8f6a44', '#efe6d4', '#3b3440']));
    },
  },

  /** Cold water for anybody, in clay, under a red cloth. */
  matka: {
    size: [1.9, 1.3], high: 1.2,
    draw(s) {
      const id = s.kit.newId();
      s.box(-0.8, -0.3, 0.8, 0.3, 0, 0.5, { color: '#d9cfb8', surface: 'plaster', id, outline: true });
      for (const u of [-0.5, 0.02, 0.54]) {
        const pot = s.kit.newId();
        s.drum(u, 0, 0.5, 0.15, 0.25, 0.18, { color: '#b5603e', id: pot, outline: true }, 9);
        s.drum(u, 0, 0.68, 0.25, 0.12, 0.2, { color: '#c9302c', id: pot, outline: true }, 9);
      }
      s.solid(-0.8, -0.3, 0.8, 0.3, 0, 0.9);
    },
  },

  /** A sacred fig on a painted platform, tied round with red thread. */
  peepal: {
    size: [3.4, 3.4], high: 1.2,
    draw(s, rng) {
      const id = s.kit.newId();
      s.drum(0, 0, 0, PLATFORM + 0.15, PLATFORM + 0.15, 0.22, { color: '#c9302c', id, outline: true }, 10);
      s.drum(0, 0, 0.22, PLATFORM, PLATFORM, 0.32, { color: WHITE, id, outline: true, top: { color: '#d9a070' } }, 10);
      s.drum(0, 0, 0.54, 0.4, 0.36, 0.5, { color: '#7a5a48', id, outline: true }, 8);
      for (const y of [0.66, 0.8, 0.92]) s.drum(0, 0, y, 0.43, 0.43, 0.06, { color: y === 0.8 ? '#f2c23c' : '#c9302c', id }, 8);
      for (const [u, v] of [[0.75, 0.55], [-0.7, 0.6], [0.1, 0.95]] as const) {
        s.drum(u, v, 0.54, 0.08, 0.1, 0.06, { color: '#b5603e' }, 6);
        s.drum(u, v, 0.6, 0.04, 0.01, 0.1, { color: '#ffb04a', emissive: 1 }, 5);
        s.kit.halos.push({ position: s.p(u, v, 0.66), size: 15, color: '#ffb45c', opacity: 0.5 });
      }
      for (let i = 0; i < 5; i++) s.drum(rng.range(-0.8, 0.8), rng.range(0.5, 0.9), 0.54, 0.07, 0.04, 0.05, { color: MARIGOLD[i % 2] as string }, 5);
      s.kit.physics.addCylinder(s.p(0, 0, 0.27), 0.27, PLATFORM + 0.15);
    },
  },

  /** Yellow barriers, put out for a reason that everyone has forgotten. */
  barricade: {
    size: [3.4, 1.1], high: 1.3,
    draw(s) {
      for (const u of [-0.85, 0.85]) {
        const id = s.kit.newId();
        for (const y of [0.3, 1.05]) s.box(u - 0.75, -0.04, u + 0.75, 0.04, y, 0.1, { color: '#e9b52c', id, outline: true });
        for (const a of [-0.72, 0.66]) {
          s.box(u + a, -0.04, u + a + 0.06, 0.04, 0, 1.15, { color: '#e9b52c', id });
          s.box(u + a, -0.35, u + a + 0.06, 0.35, 0, 0.07, { color: DARK, id });
        }
        s.board('POLICE', u, 0, 0.45, '#2f4f9f', WHITE, 0.045);
        s.solid(u - 0.75, -0.1, u + 0.75, 0.1, 0, 1.15);
      }
    },
  },

  /** The red letter box and the yellow-topped milestone. */
  post: {
    size: [2, 1.2], high: 1.5,
    draw(s, rng) {
      const id = s.kit.newId(), stone = s.kit.newId();
      s.drum(-0.5, 0, 0, 0.27, 0.27, 1.05, { color: '#c9302c', id, outline: true }, 9);
      s.drum(-0.5, 0, 1.05, 0.32, 0.12, 0.2, { color: '#a82420', id, outline: true }, 9);
      s.box(-0.62, 0.24, -0.38, 0.29, 0.75, 0.07, { color: DARK, id });
      s.kit.physics.addCylinder(s.p(-0.5, 0, 0.6), 0.6, 0.28);
      s.box(0.2, -0.13, 0.85, 0.13, 0, 0.6, { color: WHITE, id: stone, outline: true });
      s.box(0.2, -0.13, 0.85, 0.13, 0.6, 0.24, { color: '#f2c23c', id: stone, outline: true });
      s.board(`${rng.int(2, 28)}`, 0.525, 0.12, 0.08, WHITE, DARK, 0.05);
      s.solid(0.2, -0.13, 0.85, 0.13, 0, 0.84);
    },
  },

  /** What this place is called, in both languages, as on every road in the city. */
  name: {
    size: [5.2, 0.8], high: 3.35,
    draw(s, _, __, [hindi, english]) {
      const id = s.kit.newId(), lines = english.length > 11 && english.includes(' ') ? english.split(/ (?=\S+$)/) : [english], letter = Math.min(0.1, 4.4 / Math.max(...lines.map((l) => widthOf(pixels(l)))));
      const wide = Math.max(widthOf(pixels(hindi)) * 0.075, ...lines.map((l) => widthOf(pixels(l)) * letter)) / 2 + 0.25, low = 2.2 - lines.length * 0.68, way = s.seen ? 0.13 : -0.13;
      for (const u of [-wide + 0.2, wide - 0.2]) {
        s.box(u - 0.06, -0.06, u + 0.06, 0.06, 0, 3.2, { color: STEEL, id });
        s.solid(u - 0.06, -0.06, u + 0.06, 0.06, 0, 3.2);
      }
      for (const v of [-0.12, 0.06]) s.box(-wide, v, wide, v + 0.06, low - 0.1, 3.4 - low, { color: '#1f6f4a', id, outline: true });
      s.board(hindi, 0, way, 2.1, '#1f6f4a', '#ffffff', 0.075, { outline: false });
      lines.forEach((l, i) => s.board(l, 0, way, 1.5 - i * 0.68, '#1f6f4a', '#ffffff', letter, { outline: false }));
    },
  },

  /** The way down to the trains. */
  metro: {
    size: [6, 4], high: 2.9,
    draw(s, _, folk) {
      const id = s.kit.newId(), wall: FaceStyle = { color: '#c9cfd2', id, outline: true };
      for (const u of [-2.6, 1.45]) {
        s.box(u, -1.8, u + 0.25, 1.2, 0, 1.1, { ...wall, top: { color: '#8f9aa0' } });
        s.solid(u, -1.8, u + 0.25, 1.2, 0, 2.4);
      }
      s.box(-2.35, -1.8, 1.45, -1.55, 0, 2.3, wall);
      for (let i = 0; i < 6; i++) s.box(-2.35, 0.9 - i * 0.4, 1.45, 1.3 - i * 0.4, 0.01, 0.02 + (5 - i) * 0.025, { color: i % 2 ? '#5b6470' : '#3b4450', id });
      s.solid(-2.35, -1.8, 1.45, 1.1, 0, 2.3);
      s.box(-2.8, -1.95, 1.9, 1.35, 2.35, 0.25, { color: '#3f6fb0', id, outline: true, top: { color: '#a8c4d4' } });
      for (const u of [-2.5, 1.55]) s.box(u, 1, u + 0.12, 1.12, 1.1, 1.25, { color: STEEL, id });
      s.board('metro', -0.45, 1.4, 1.95, '#2f4fa0', WHITE, 0.085);
      const sign = s.kit.newId();
      s.box(2.35, 1, 2.47, 1.12, 0, 2.2, { color: STEEL, id: sign });
      s.board('M', 2.41, 1.06, 2, '#c9302c', WHITE, 0.1);
      folk(2.5, 0.2, 'College girl', 0.4);
    },
  },

  /** A wall that says no bills may be stuck on it. */
  posters: {
    size: [6, 0.8], high: 2.9,
    draw(s, rng) {
      const id = s.kit.newId(), way = s.seen ? 1 : -1, first = rng.int(0, FILMS.length - 1), a = s.p(0, 0, 0), b = s.p(way, 0, 0), right = { x: Math.round(b.x - a.x), y: 0, z: Math.round(b.z - a.z) };
      s.box(-2.9, -0.14, 2.9, 0.14, 0, 2.65, { color: rng.pick(['#c9b48a', '#a8c0b0', '#c99a7a']), surface: 'brick', id, outline: true, grounding: 0.5 });
      s.box(-3, -0.2, 3, 0.2, 2.65, 0.16, { color: '#e6dcc0', id, outline: true });
      s.solid(-2.9, -0.14, 2.9, 0.14, 0, 2.8);
      for (let i = 0; i < 3; i++) {
        const film = FILMS[(first + i) % FILMS.length];
        if (film) paintPoster(s.kit, film, { middle: s.p((i - 1) * 1.85 * way, way * 0.16, 1.36 + rng.range(-0.05, 0.05)), right }, 2.2, { id });
      }
    },
  },

  /** Steamers in a tower, and a red sauce that has ended careers. */
  momo: {
    size: [2.6, 2], high: 2.6,
    draw(s, _, folk) {
      const top = barrow(s, 1.9, 0.9, '#c9302c');
      for (const u of [-0.5, 0.1]) for (let i = 0; i < 3; i++) s.drum(u, 0, top + i * 0.2, 0.26, 0.26, 0.17, { color: i % 2 ? '#dfe5e4' : STEEL, id: s.kit.newId(), outline: true }, 10);
      for (const u of [0.55, 0.78]) s.drum(u, 0.15, top, 0.09, 0.08, 0.24, { color: u > 0.6 ? '#f4efe0' : '#c9302c', id: s.kit.newId(), outline: true }, 7);
      poles(s, 0.9, 0.4, top, 2.5, 2.3);
      s.sheet(-1.1, -0.6, 1.1, 0.7, 2.55, 2.3, { color: '#f2c22e', id: s.kit.newId(), outline: true });
      s.board('MOMO', 0, 0.72, 1.85, '#c9302c', WHITE, 0.07);
      bulb(s, 0, 0.3, 2.05);
      folk(0, -0.8, 'Vendor', 0);
      folk(0.5, 0.95, 'College girl', Math.PI, 'talk');
    },
  },

  /** Kulfi out of an earthen pot, tied up in red cloth. */
  kulfi: {
    size: [2.2, 1.8], high: 2.3,
    draw(s, _, folk) {
      const top = barrow(s, 1.5, 0.8, '#3f8fa0'), id = s.kit.newId();
      s.drum(-0.15, 0, top, 0.3, 0.42, 0.34, { color: '#b5603e', id, outline: true }, 10);
      s.drum(-0.15, 0, top + 0.34, 0.42, 0.28, 0.26, { color: '#c9302c', id, outline: true }, 10);
      for (let i = 0; i < 4; i++) s.box(0.32 + i * 0.11, 0.1, 0.38 + i * 0.11, 0.16, top, 0.26, { color: i % 2 ? '#f2dca0' : '#cfe0a8', id: s.kit.newId() });
      s.board('kulfi', 0, 0.46, 0.2, '#f4efe0', '#c9302c', 0.05);
      s.box(0.68, -0.03, 0.74, 0.03, top, 1.3, { color: WOOD });
      s.drum(0.3, 0, top + 1.3, 1, 0.05, 0.35, { color: '#e86a8a', id: s.kit.newId(), outline: true }, 9);
      folk(-0.1, -0.75, 'Dhoti', 0);
    },
  },

  /** The press wala: a coal iron, a blanket, and everybody's shirts. */
  press: {
    size: [3, 2], high: 2.4,
    draw(s, rng, folk) {
      const id = s.kit.newId();
      s.box(-1.1, -0.4, 1.1, 0.4, 0, 0.82, { ...wood, id });
      s.box(-1.15, -0.45, 1.15, 0.45, 0.82, 0.08, { color: '#7a8fb0', id, outline: true });
      s.solid(-1.15, -0.45, 1.15, 0.45, 0, 0.9);
      const iron = s.kit.newId();
      s.box(-0.1, -0.12, 0.26, 0.12, 0.9, 0.16, { color: DARK, id: iron, outline: true });
      s.box(-0.04, -0.03, 0.2, 0.03, 1.1, 0.06, { color: WOOD, id: iron });
      for (let i = 0; i < 5; i++) s.box(0.5, -0.3, 1, 0.28, 0.9 + i * 0.07, 0.065, { color: rng.pick(['#f4efe0', '#8fb0d0', '#e8a0a8', '#f2dca0']), id: s.kit.newId(), outline: true });
      poles(s, 1.25, 0.6, 0, 2.3, 2);
      s.sheet(-1.4, -0.75, 1.4, 0.8, 2.35, 2.05, { color: '#5f7fa8', id: s.kit.newId(), outline: true });
      for (let u = -1; u < 0.6; u += 0.45) s.box(u, -0.62, u + 0.36, -0.58, 1.25, 0.75, { color: rng.pick(['#f4efe0', '#c9302c', '#3f8fa0', '#f2c23c']), id: s.kit.newId(), outline: true });
      folk(0, -0.75, 'Uncle', 0);
    },
  },

  /** A cobbler under a black umbrella. He can mend anything but the road. */
  mochi: {
    size: [2, 1.6], high: 2.1,
    draw(s, _, folk) {
      s.box(-0.9, -0.5, 0.9, 0.5, 0.01, 0.05, { color: '#8f6f4a', id: s.kit.newId(), outline: true });
      const box = s.kit.newId();
      s.box(-0.8, 0.05, -0.25, 0.42, 0.06, 0.34, { ...wood, id: box });
      for (let i = 0; i < 4; i++) s.box(0 + i * 0.22, 0.14, 0.13 + i * 0.22, 0.42, 0.06, 0.12, { color: [DARK, '#7a4a30', '#c9302c', '#4f4a5a'][i] as string, id: s.kit.newId(), outline: true });
      s.box(-0.03, -0.42, 0.03, -0.36, 0, 1.75, { color: DARK });
      s.drum(0, -0.39, 1.7, 1.05, 0.05, 0.34, { color: '#2c2c36', id: s.kit.newId(), outline: true }, 8);
      folk(0.3, -0.15, 'Dhoti', 0);
    },
  },

  /** One of the last yellow telephone booths. It sells recharges now. */
  std: {
    size: [1.8, 1.8], high: 2.8,
    draw(s, _, folk) {
      const id = s.kit.newId(), y: FaceStyle = { color: '#f2c22e', id, outline: true };
      s.box(-0.7, -0.7, 0.7, 0.5, 0, 0.95, { ...y, grounding: 0.4 });
      s.box(-0.7, -0.7, 0.7, 0.5, 0.95, 1.1, { color: '#4f7f8f', surface: 'glass', id, outline: true });
      for (const [u, v] of [[-0.66, 0.46], [0.66, 0.46], [-0.66, -0.66], [0.66, -0.66]] as const) s.box(u - 0.05, v - 0.05, u + 0.05, v + 0.05, 0.95, 1.1, y);
      s.box(-0.8, -0.8, 0.8, 0.6, 2.05, 0.14, { ...y, top: { color: '#d8a820' } });
      s.solid(-0.7, -0.7, 0.7, 0.5, 0, 2.2);
      s.board('STD PCO', 0, 0.62, 2.18, '#c9302c', WHITE, 0.045);
      s.box(-0.2, 0.5, 0.2, 0.62, 1, 0.4, { color: '#c9302c', id: s.kit.newId(), outline: true });
      folk(0.2, 0.8, 'Student', Math.PI, 'talk');
    },
  },

  /** The milk booth, open before anybody and shut before you get there. */
  doodh: {
    size: [3, 2.4], high: 3.1,
    draw(s, _, folk) {
      const id = s.kit.newId(), blue: FaceStyle = { color: '#2f6fb0', id, outline: true };
      s.box(-1.3, -1, 1.3, 0.5, 0, 2.3, { color: WHITE, id, outline: true, grounding: 0.4, top: { color: '#d5d0c2' } });
      s.solid(-1.3, -1, 1.3, 0.5, 0, 2.3);
      s.box(-1.32, -1.02, 1.32, 0.52, 0.55, 0.22, blue);
      s.box(-0.9, 0.5, 0.9, 0.56, 1, 0.9, { color: '#3b3450', id });
      s.box(-1, 0.5, 1, 0.85, 0.9, 0.09, { ...wood, id });
      s.sheet(-1.4, 0.4, 1.4, 1.25, 2.25, 1.95, { color: '#2f6fb0', id: s.kit.newId(), outline: true });
      s.board('DOODH', 0, 0.3, 2.35, '#2f6fb0', WHITE, 0.085);
      for (const u of [-1, -0.62]) s.box(u, 0.75, u + 0.34, 1.05, 0, 0.3, { color: '#c9302c', id: s.kit.newId(), outline: true });
      bulb(s, 0.5, 0.7, 1.75, true);
      folk(0.3, 1.1, 'Saree', Math.PI);
    },
  },
} satisfies Record<string, Design>;

export type StallKind = keyof typeof STALLS;
export const stallDesign = (kind: StallKind): Design => STALLS[kind];

/** Draws one stall, and returns whoever is at it. */
export function drawStall(kit: Kit, { kind, at, front, words = ['', ''] }: Stall, rng: Rng): Folk[] {
  const spot = new Spot(kit, at, front), folk: Folk[] = [];
  kit.begin(...at);
  stallDesign(kind).draw(spot, rng, (u, v, outfit, turn = 0, clip = 'idle') => {
    const { x, z } = spot.p(u, v, 0);
    folk.push({ x, z, heading: spot.heading(turn), outfit, clip });
    kit.physics.addCylinder({ x, y: 0.85, z }, 0.85, 0.25);
  }, words);
  return folk;
}
