import { Rng } from '../core/Rng';
import palette from '../data/palette.json';
import { regionIndex, type RegionColors } from '../render/SpriteBatch';
import { ball, limb, SpriteAtlasData, type Blob, type Frame } from '../render/SpriteRaster';

export type FloraKind = keyof typeof palette.flora;
export const FLORA_ROWS: { kind: FloraKind; colors: RegionColors }[] =
  (Object.keys(palette.flora) as FloraKind[]).map((kind) => ({ kind, colors: palette.flora[kind] }));

const VARIANTS = 3;
const CELL = { palm: [104, 112], rainTree: [104, 104], shrub: [32, 28], mangrove: [88, 72] } as const;

const leaf = regionIndex('leaf'), leafDark = regionIndex('leafDark'), bark = regionIndex('bark'), fruit = regionIndex('fruit');

function palm(rng: Rng): Blob[] {
  const blobs: Blob[] = [];
  const height = rng.range(5.4, 6.4);
  const bend = rng.range(-0.9, 0.9);
  const lean = (t: number): number => bend * t * t;
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    // Ringed trunk: every other segment is a little fatter.
    blobs.push(ball(lean(t), t * height, 0, 0.21 - 0.07 * t + (i % 4 < 2 ? 0.025 : 0), bark));
  }
  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const length = rng.range(2.1, 2.7), lift = rng.range(0.5, 1.15);
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const out = length * t;
      const y = height + lift * Math.sin(t * 2.1) - 1.75 * t * t * t - 0.35 * t;
      const x = bend + Math.sin(a) * out, z = Math.cos(a) * out;
      const width = 0.4 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84));
      const region = f % 2 === 0 ? leaf : leafDark;
      blobs.push(ball(x, y, z, 0.1, region));
      // Leaflets hang either side, with gaps between them.
      if (i % 5 === 4) continue;
      for (const side of [-1, 1]) for (const k of [0.45, 0.95]) {
        const s = width * k * side;
        blobs.push(ball(x + Math.cos(a) * s, y - Math.abs(s) * 0.7, z - Math.sin(a) * s, 0.095, region));
      }
    }
  }
  for (let i = 0; i < 4; i++) blobs.push(ball(bend + Math.sin(i * 1.7) * 0.22, height - 0.16, Math.cos(i * 1.7) * 0.22, 0.14, fruit));
  return blobs;
}

function rainTree(rng: Rng): Blob[] {
  const blobs: Blob[] = [
    ...limb({ x: 0, y: 0, z: 0 }, { x: 0.1, y: 2.4, z: 0 }, 0.3, 0.2, bark),
    ...limb({ x: 0.1, y: 1.9, z: 0 }, { x: -1.2, y: 3.4, z: 0.2 }, 0.16, 0.1, bark),
    ...limb({ x: 0.1, y: 2.1, z: 0 }, { x: 1.3, y: 3.3, z: -0.2 }, 0.16, 0.1, bark),
  ];
  const clumps = 17;
  for (let i = 0; i < clumps; i++) {
    const a = i * 2.39996, d = Math.sqrt((i + 0.5) / clumps) * 2.05;
    const r = rng.range(0.7, 1.05) * (1.12 - d * 0.18);
    blobs.push({
      c: { x: Math.sin(a) * d, y: 4.35 - d * 0.42 + rng.range(-0.2, 0.25), z: Math.cos(a) * d },
      r: { x: r, y: r * 0.72, z: r }, region: i % 3 === 0 ? leafDark : leaf, rough: 0.5,
    });
  }
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, 6.28), d = rng.range(0.4, 2.2);
    blobs.push(ball(Math.sin(a) * d, 5.0 - d * 0.35, Math.cos(a) * d, 0.1, fruit, 0.7));
  }
  return blobs;
}

/** Low crown on a cage of arching prop roots. */
function mangrove(rng: Rng): Blob[] {
  const blobs: Blob[] = [];
  const height = rng.range(1.7, 2.2);
  for (let r = 0; r < 9; r++) {
    const a = (r / 9) * Math.PI * 2 + rng.range(-0.2, 0.2), reach = rng.range(0.9, 1.5), from = rng.range(0.9, height);
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      blobs.push(ball(Math.sin(a) * reach * Math.sqrt(t), from * (1 - t * t), Math.cos(a) * reach * Math.sqrt(t), 0.08, bark));
    }
  }
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, d = i === 0 ? 0 : rng.range(0.7, 1.7), r = rng.range(0.65, 0.95);
    blobs.push({
      c: { x: Math.sin(a) * d, y: height + 0.5 + rng.range(-0.15, 0.55), z: Math.cos(a) * d },
      r: { x: r, y: r * 0.72, z: r }, region: i % 3 ? leaf : leafDark, rough: 0.5,
    });
  }
  return blobs;
}

function shrub(rng: Rng): Blob[] {
  const blobs: Blob[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, d = i === 0 ? 0 : 0.42, r = rng.range(0.34, 0.48);
    blobs.push({
      c: { x: Math.sin(a) * d, y: 0.42 + rng.range(-0.05, 0.2), z: Math.cos(a) * d },
      r: { x: r, y: r, z: r }, region: i % 2 ? leafDark : leaf, rough: 0.55,
    });
  }
  for (let i = 0; i < 5; i++) blobs.push(ball(rng.range(-0.55, 0.55), rng.range(0.5, 0.95), 0.3, 0.07, fruit, 0.4));
  return blobs;
}

export interface FloraArt {
  atlas: SpriteAtlasData;
  frames: Record<FloraKind, Frame[]>;
  rowOf: (kind: FloraKind) => number;
}

export function drawFlora(seed: number): FloraArt {
  const rng = new Rng(seed);
  const width = Math.max(...Object.values(CELL).map((c) => c[0])) * VARIANTS;
  const height = Object.values(CELL).reduce((sum, c) => sum + c[1], 0);
  const atlas = new SpriteAtlasData(width, height);
  const paint = { palm, rainTree, shrub, mangrove };
  const frames = {} as Record<FloraKind, Frame[]>;
  let y = 0;
  for (const { kind } of FLORA_ROWS) {
    const [w, h] = CELL[kind];
    frames[kind] = Array.from({ length: VARIANTS }, (_, i) => {
      const frame: Frame = { x: i * w, y, width: w, height: h, anchorX: w / 2, anchorY: 6 };
      atlas.draw({ blobs: paint[kind](rng) }, 0, frame);
      return frame;
    });
    y += h;
  }
  return { atlas, frames, rowOf: (kind) => FLORA_ROWS.findIndex((r) => r.kind === kind) };
}
