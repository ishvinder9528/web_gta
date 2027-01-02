import type { Vec3 } from '../core/math';
import { regionIndex, type RegionColors } from '../render/SpriteBatch';
import { ball, limb, SpriteAtlasData, type Blob, type Frame } from '../render/SpriteRaster';
import type { ItemKind } from './MissionData';

const DIRECTIONS = 16, CELL = 34;
export const ITEM_COLORS: RegionColors = { metal: '#d3e2de', belt: '#33384e', bark: '#b0733f', accent: '#e2543c', secondary: '#c98a3a', leaf: '#3f9c98', fruit: '#ffd05a', primary: '#f3ead0' };

const R = Object.fromEntries(['metal', 'belt', 'bark', 'accent', 'secondary', 'leaf', 'fruit', 'primary'].map((n) => [n, regionIndex(n)])) as Record<'metal' | 'belt' | 'bark' | 'accent' | 'secondary' | 'leaf' | 'fruit' | 'primary', number>;
const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const oval = (x: number, y: number, z: number, rx: number, ry: number, rz: number, region: number, lift = 0): Blob => ({ c: p(x, y, z), r: p(rx, ry, rz), region, lift });

/** Standing on the ground at the origin, and drawn larger than life so they can be told apart. */
const SHAPES: Record<ItemKind, () => Blob[]> = {
  pump: () => [...limb(p(0, 0.3, 0), p(0, 0.6, 0), 0.3, 0.28, R.metal), ...limb(p(-0.45, 0.4, 0), p(0.45, 0.4, 0), 0.11, 0.11, R.accent), oval(0, 0.92, 0, 0.13, 0.1, 0.13, R.fruit), ...limb(p(0, 0.6, 0), p(0, 0.86, 0), 0.08, 0.08, R.belt)],
  belt: () => Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2;
    return ball(Math.cos(a) * 0.44, 0.55 + Math.sin(a) * 0.36, 0, 0.1, i % 4 ? R.belt : R.primary);
  }),
  coil: () => [...limb(p(0, 0.15, 0), p(0, 0.85, 0), 0.12, 0.12, R.belt), ...Array.from({ length: 5 }, (_, i) => oval(0, 0.24 + i * 0.13, 0, 0.29, 0.05, 0.29, R.secondary)), ball(0, 0.95, 0, 0.12, R.primary)],
  urn: () => [oval(0, 0.32, 0, 0.27, 0.3, 0.27, R.metal), oval(0, 0.62, 0, 0.22, 0.13, 0.22, R.metal), oval(0, 0.76, 0, 0.25, 0.05, 0.25, R.secondary), ball(0, 0.85, 0, 0.07, R.secondary), ...limb(p(0, 0.25, 0.25), p(0, 0.22, 0.38), 0.05, 0.04, R.accent)],
  crate: () => [-0.24, 0, 0.24].flatMap((x) => [-0.24, 0, 0.24].flatMap((z) => [0.14, 0.38, 0.6].map((y) => ball(x, y, z, 0.17, y === 0.38 ? R.primary : R.bark)))),
  jammer: () => [...[-0.2, 0.2].flatMap((x) => [0.18, 0.44].map((y) => oval(x, y, 0, 0.24, 0.2, 0.24, R.belt))), ...limb(p(0.2, 0.6, 0), p(0.34, 1.15, 0), 0.04, 0.03, R.metal), ball(0.35, 1.2, 0, 0.09, R.accent), ball(-0.2, 0.46, 0.22, 0.08, R.fruit, 0.05)],
  keepsake: () => [oval(0, 0.3, 0, 0.3, 0.26, 0.3, R.leaf), oval(0, 0.56, 0, 0.16, 0.06, 0.16, R.secondary), ball(0, 0.68, 0, 0.1, R.fruit, 0.05)],
  lantern: () => [oval(0, 0.42, 0, 0.27, 0.32, 0.27, R.fruit), oval(0, 0.2, 0, 0.2, 0.06, 0.2, R.accent), oval(0, 0.74, 0, 0.18, 0.07, 0.18, R.accent), ...limb(p(0, 0.78, 0), p(0, 1.0, 0), 0.04, 0.04, R.belt)],
};

export interface ItemArt {
  atlas: SpriteAtlasData;
  frame(kind: ItemKind, direction: number): Frame;
}

export function drawItems(): ItemArt {
  const kinds = Object.keys(SHAPES) as ItemKind[], atlas = new SpriteAtlasData(DIRECTIONS * CELL, kinds.length * CELL);
  const at = (row: number, d: number): Frame => ({ x: d * CELL, y: row * CELL, width: CELL, height: CELL, anchorX: CELL / 2, anchorY: 7 });
  kinds.forEach((kind, row) => {
    const blobs = SHAPES[kind]();
    for (let d = 0; d < DIRECTIONS; d++) atlas.draw({ blobs }, (d / DIRECTIONS) * Math.PI * 2, at(row, d));
  });
  return { atlas, frame: (kind, d) => at(kinds.indexOf(kind), ((d % DIRECTIONS) + DIRECTIONS) % DIRECTIONS) };
}
