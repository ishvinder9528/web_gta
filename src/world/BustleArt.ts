import type { BoxStyle, MeshBuilder } from '../render/MeshBuilder';
import type { Design } from '../render/Stock';

const COWS = [['#efe6d4', '#c98a5a'], ['#b0764a', '#efe6d4'], ['#4a4048', '#d8cfc0']] as const;
const DOGS = [['#c9965a', '#f0e2c4'], ['#3b3440', '#b98a5a'], ['#e9dfc8', '#b0764a']] as const;
const SAFFRON = '#f08a2a', WHITE = '#f6f3e8', GREEN = '#2f8f4a';

type Put = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, more?: Partial<BoxStyle>) => void;
/** Boxes given by the middle of their foot. Everything faces +z. */
const boxes = (m: MeshBuilder, id: number): Put => (x, y, z, w, h, d, color, more) => m.box({ x, y, z }, w, h, d, { color, id, outline: true, ...more });

/** `leg` is -1, 0 or 1: one stride, standing, and the other stride. */
function cow(m: MeshBuilder, id: number, [hide, patch]: readonly [string, string], leg: number, lying: boolean): void {
  const b = boxes(m, id), up = lying ? -0.5 : 0;
  if (lying) b(0, 0, 0.1, 0.72, 0.16, 1.1, patch);
  else for (const [i, [x, z]] of ([[-0.2, 0.48], [0.2, 0.48], [-0.2, -0.5], [0.2, -0.5]] as const).entries()) b(x, 0, z + (i % 3 === 0 ? 1 : -1) * leg * 0.15, 0.13, 0.62, 0.14, hide);
  b(0, 0.55 + up, 0, 0.62, 0.55, 1.45, hide);
  b(0, 1.08 + up, 0.42, 0.34, 0.14, 0.4, hide);
  b(0.02, 0.72 + up, -0.25, 0.64, 0.34, 0.5, patch, { outline: false });
  b(0, 0.9 + up, 0.84, 0.28, 0.34, 0.34, hide);
  b(0, 0.92 + up, 1.1, 0.26, 0.28, 0.42, hide);
  b(0, 0.9 + up, 1.3, 0.2, 0.16, 0.12, patch);
  for (const s of [-1, 1]) {
    b(s * 0.19, 1.1 + up, 0.98, 0.14, 0.07, 0.08, patch);
    b(s * 0.11, 1.18 + up, 1, 0.05, 0.2, 0.05, '#3b3440');
  }
  b(0, 0.6 + up, -0.76, 0.06, 0.44, 0.06, patch);
  // Somebody loves this one enough to have hung a bell on it.
  b(0, 0.82 + up, 0.94, 0.32, 0.07, 0.1, '#f2a12e', { outline: false });
}

function dog(m: MeshBuilder, id: number, [coat, light]: readonly [string, string], leg: number, lying: boolean): void {
  const b = boxes(m, id), up = lying ? -0.24 : 0;
  if (!lying) for (const [i, [x, z]] of ([[-0.08, 0.2], [0.08, 0.2], [-0.08, -0.2], [0.08, -0.2]] as const).entries()) b(x, 0, z + (i % 3 === 0 ? 1 : -1) * leg * 0.1, 0.07, 0.3, 0.07, light);
  b(0, 0.27 + up, 0, 0.23, 0.22, 0.6, coat);
  b(0, 0.42 + up, 0.34, 0.2, 0.2, 0.2, coat);
  b(0, 0.42 + up, 0.47, 0.11, 0.1, 0.14, light);
  for (const s of [-1, 1]) b(s * 0.07, 0.61 + up, 0.31, 0.05, 0.08, 0.04, coat);
  b(0, 0.42 + up, -0.35, 0.06, 0.2, 0.06, light);
}

function monkey(m: MeshBuilder, id: number, leg: number, sitting: boolean): void {
  const b = boxes(m, id), fur = '#a8875c', face = '#e0876a';
  if (sitting) {
    b(0, 0, 0.1, 0.3, 0.1, 0.34, fur);
    b(0, 0.08, 0, 0.24, 0.36, 0.22, fur);
    b(0, 0.42, 0.05, 0.22, 0.2, 0.2, fur);
    b(0, 0.44, 0.15, 0.14, 0.13, 0.05, face);
    b(0, 0, -0.24, 0.05, 0.06, 0.4, fur);
    return;
  }
  for (const [i, [x, z]] of ([[-0.08, 0.17], [0.08, 0.17], [-0.08, -0.17], [0.08, -0.17]] as const).entries()) b(x, 0, z + (i % 3 === 0 ? 1 : -1) * leg * 0.1, 0.07, 0.26, 0.07, fur);
  b(0, 0.23, 0, 0.2, 0.18, 0.5, fur);
  b(0, 0.36, 0.28, 0.2, 0.19, 0.18, fur);
  b(0, 0.38, 0.37, 0.13, 0.12, 0.05, face);
  b(0, 0.34, -0.3, 0.05, 0.36, 0.05, fur);
}

function horse(m: MeshBuilder, id: number): void {
  const b = boxes(m, id), coat = '#f4efe4', gold = '#f2c22e', red = '#c9302c';
  for (const [x, z] of [[-0.17, 0.45], [0.17, 0.52], [-0.17, -0.5], [0.17, -0.44]] as const) b(x, 0, z, 0.11, 0.72, 0.12, coat);
  b(0, 0.68, 0, 0.48, 0.5, 1.35, coat);
  b(0, 1, 0.66, 0.24, 0.62, 0.3, coat);
  b(0, 1.44, 0.84, 0.2, 0.24, 0.5, coat);
  b(0, 1.16, 0.5, 0.1, 0.5, 0.12, '#d8cbb4');
  b(0, 0.62, -0.72, 0.1, 0.5, 0.1, '#d8cbb4');
  // Dressed better than the guests.
  b(0, 0.72, -0.05, 0.54, 0.5, 0.7, red);
  b(0, 0.7, -0.05, 0.56, 0.07, 0.74, gold, { emissive: 0.25 });
  b(0, 1.12, 0.82, 0.24, 0.07, 0.07, gold);
  b(0, 1.68, 0.72, 0.09, 0.26, 0.09, red);
  b(0, 0.8, 0.7, 0.5, 0.08, 0.1, '#f2a12e');
}

/** The national colours, flat in the wind, with a small wheel of navy in the middle. */
function flag(m: MeshBuilder, id: number, tall: number, wide: number): void {
  const b = boxes(m, id), h = wide * 0.22;
  b(0, 0, 0, 0.07, tall, 0.07, '#d9ded0');
  const cloth = (y: number, color: string): void => b(wide / 2 + 0.04, tall - h * y, 0, wide, h, 0.05, color, { outline: false });
  cloth(1, SAFFRON);
  cloth(2, WHITE);
  cloth(3, GREEN);
  b(wide / 2 + 0.04, tall - h * 1.8, 0.03, h * 0.6, h * 0.6, 0.03, '#26348f', { outline: false });
}

/** A lorry nobody can see for flowers. */
function float(m: MeshBuilder, id: number, kind: number): void {
  const b = boxes(m, id), skirt = ['#c9302c', '#2f6fb0', '#2f8f5a'][kind] as string;
  b(0, 0.15, 0, 2.3, 0.75, 5.2, skirt);
  b(0, 0.9, 0, 2.4, 0.12, 5.3, '#f2c22e');
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) b(s * 1.18, 0.55, -2.4 + i * 0.6, 0.1, 0.16, 0.3, i % 2 ? '#f2a12e' : '#e8602a', { outline: false });
  for (let i = 0; i < 5; i++) b(-0.9 + i * 0.45, 0.55, 2.62, 0.26, 0.16, 0.1, i % 2 ? '#f2a12e' : '#e8602a', { outline: false });
  if (kind === 0) {
    // A fort from somewhere with more sun.
    b(0, 1, -0.4, 1.9, 1.1, 2.6, '#d8a070');
    for (const z of [-1.5, 0.7]) for (const x of [-0.75, 0.75]) {
      b(x, 1, z, 0.5, 1.7, 0.5, '#c98a5a');
      m.cylinder({ x, y: 2.7, z }, 0.34, 0.06, 0.4, 8, { color: '#e9c48a', id, outline: true });
    }
    b(0, 1, 0.94, 0.7, 0.8, 0.1, '#5b3a38');
  } else if (kind === 1) {
    // Hills, with a good deal of snow for the time of year.
    for (const [x, z, r, h] of [[0, -1, 1, 1.9], [-0.4, 0.5, 0.8, 1.3], [0.5, 1.2, 0.6, 0.9]] as const) {
      m.cylinder({ x, y: 1, z }, r, r * 0.35, h * 0.65, 7, { color: '#5f8a6a', id, outline: true });
      m.cylinder({ x, y: 1 + h * 0.65, z }, r * 0.35, 0.02, h * 0.35, 7, { color: '#f4f6f4', id, outline: true });
    }
  } else {
    // A boat with more oars than river.
    b(0, 1, 0, 1.1, 0.55, 3.8, '#8d5f36');
    b(0, 1.3, 2, 0.5, 0.9, 0.5, '#a9794a');
    b(0, 1.55, -0.4, 1, 0.85, 1.7, '#e9c48a');
    b(0, 2.4, -0.4, 1.2, 0.14, 1.9, '#c9302c');
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b(s * 0.95, 1.2, -1.2 + i * 0.75, 0.8, 0.06, 0.07, '#d8b06a');
  }
}

const KITES = ['#e0343c', '#f2c22e', '#2f8f4a', '#8a4fb8'];
const POWDER = ['#e0408a', '#f2c22e', '#38a85a', '#3f7fd8', '#e8702a'];
export const BULBS = ['#ffd27a', '#ff6a5a', '#6ae08a', '#6ab8ff'];

/** Hangs off one corner, as a kite does. */
function kite(m: MeshBuilder, id: number, color: string): void {
  const s = 0.62, p = (x: number, z: number): { x: number; y: number; z: number } => ({ x, y: 0, z });
  m.face([p(0, s), p(s, 0), p(0, -s), p(-s, 0)], { color, id, outline: true, emissive: 0.15 });
  m.face([{ x: -0.05, y: 0.02, z: s }, { x: 0.05, y: 0.02, z: s }, { x: 0.05, y: 0.02, z: -s }, { x: -0.05, y: 0.02, z: -s }], { color: WHITE, id });
  m.face([p(0, -s + 0.1), p(0.2, -s - 0.24), p(-0.2, -s - 0.24)], { color: WHITE, id, outline: true });
}

function design(most: number, draw: Design['draw']): Design {
  return { most, draw };
}

/** Everything the street shows that is not a building, a vehicle or a person. */
export const BUSTLE_DESIGNS = {
  ...Object.fromEntries([0, 1, 2].flatMap((c) => ([['stand', 0], ['a', -1], ['b', 1], ['lie', 0]] as const).flatMap(([pose, leg]) => [
    [`cow${c}${pose}`, design(6, (m, id) => cow(m, id, COWS[c] as (typeof COWS)[number], leg, pose === 'lie'))],
    [`dog${c}${pose}`, design(6, (m, id) => dog(m, id, DOGS[c] as (typeof DOGS)[number], leg, pose === 'lie'))],
  ]))),
  monkeystand: design(6, (m, id) => monkey(m, id, 0, true)),
  monkeya: design(6, (m, id) => monkey(m, id, -1, false)),
  monkeyb: design(6, (m, id) => monkey(m, id, 1, false)),
  horse: design(2, horse),
  dhol: design(6, (m, id) => {
    const b = boxes(m, id);
    b(0, 0.66, 0.3, 0.62, 0.34, 0.34, '#c98a3a');
    for (const s of [-1, 1]) b(s * 0.33, 0.64, 0.3, 0.06, 0.38, 0.38, '#f0e2c4');
  }),
  trumpet: design(6, (m, id) => {
    const b = boxes(m, id);
    b(-0.06, 1.3, 0.5, 0.07, 0.07, 0.6, '#f2c22e', { emissive: 0.2 });
    b(-0.06, 1.24, 0.84, 0.22, 0.2, 0.12, '#f2c22e', { emissive: 0.2 });
  }),
  lampPole: design(8, (m, id) => {
    const b = boxes(m, id);
    b(-0.26, 0.9, 0.2, 0.06, 1.3, 0.06, '#8f9aa2');
    b(-0.26, 2.1, 0.2, 0.5, 0.16, 0.5, '#f2c22e');
    for (const [x, z] of [[-0.46, 0.2], [-0.06, 0.2], [-0.26, 0.4], [-0.26, 0]] as const) b(x, 2.26, z, 0.13, 0.22, 0.13, '#fff2c0', { emissive: 1 });
  }),
  rifle: design(80, (m, id) => {
    const b = boxes(m, id);
    b(-0.2, 0.85, 0.08, 0.06, 0.95, 0.08, '#6b4a3c');
    b(-0.2, 1.7, 0.08, 0.04, 0.3, 0.04, '#b9c4cc');
  }),
  flag: design(6, (m, id) => flag(m, id, 2.7, 1.1)),
  pennon: design(60, (m, id) => flag(m, id, 4.6, 1.6)),
  bat: design(8, (m, id) => {
    const b = boxes(m, id);
    b(-0.28, 0.42, 0.3, 0.13, 0.55, 0.06, '#e0c08a');
    b(-0.28, 0.95, 0.3, 0.05, 0.22, 0.05, '#3b3440');
  }),
  ball: design(8, (m, id) => boxes(m, id)(0, 0, 0, 0.16, 0.16, 0.16, '#f2f05a', { emissive: 0.3 })),
  float0: design(2, (m, id) => float(m, id, 0)),
  float1: design(2, (m, id) => float(m, id, 1)),
  float2: design(2, (m, id) => float(m, id, 2)),
  ...Object.fromEntries(KITES.map((color, i) => [`kite${i}`, design(6, (m, id) => kite(m, id, color))])),
  ...Object.fromEntries(BULBS.map((color, i) => [`bulb${i}`, design(700, (m) => m.box({ x: 0, y: 0, z: 0 }, 0.24, 0.24, 0.24, { color, emissive: 1 }))])),
  diya: design(260, (m) => {
    m.box({ x: 0, y: 0, z: 0 }, 0.34, 0.11, 0.34, { color: '#b0643a' });
    m.box({ x: 0, y: 0.11, z: 0 }, 0.16, 0.2, 0.16, { color: '#ffd870', emissive: 1 });
  }),
  ...Object.fromEntries(POWDER.map((color, i) => [`powder${i}`, design(70, (m) => {
    // A splash on the ground, where somebody was or nearly was.
    const ring = Array.from({ length: 9 }, (_, k) => ({ x: Math.sin((k / 9) * Math.PI * 2) * (k % 2 ? 0.95 : 0.6), y: 0, z: Math.cos((k / 9) * Math.PI * 2) * (k % 3 ? 0.9 : 0.55) }));
    for (let k = 0; k < 9; k++) m.face([{ x: 0, y: 0, z: 0 }, ring[k] as { x: number; y: number; z: number }, ring[(k + 1) % 9] as { x: number; y: number; z: number }], { color });
  })])),
} as Record<string, Design>;
export const POWDERS = POWDER;
