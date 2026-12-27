import type { ToolId } from './Arsenal';
import { hexToRgb } from '../core/math';
import type { Vec3 } from '../core/math';
import { regionIndex, type RegionColors } from '../render/SpriteBatch';
import { ball, limb, SpriteAtlasData, type Blob, type Frame } from '../render/SpriteRaster';
import palette from '../data/palette.json';

export const WEAPON_DIRECTIONS = 16;
const CELL = 30;

export const WEAPON_COLORS: RegionColors = { metal: '#d3e2de', belt: '#3a4058', bark: '#9a5f34', accent: '#e2543c', secondary: '#23273c', leaf: '#6fae7a', fruit: '#ffd05a', primary: '#e9efe2' };

const R = Object.fromEntries(['metal', 'belt', 'bark', 'accent', 'secondary', 'leaf', 'fruit', 'primary'].map((n) => [n, regionIndex(n)])) as Record<'metal' | 'belt' | 'bark' | 'accent' | 'secondary' | 'leaf' | 'fruit' | 'primary', number>;
const p = (z: number, y = 0, x = 0): Vec3 => ({ x, y, z });

/** Each lies along +z with the grip at the origin. Drawn a little large, so they read at this size. */
const SHAPES: Record<ToolId, () => Blob[]> = {
  wrench: () => [...limb(p(-0.1), p(0.42), 0.055, 0.06, R.metal), ...[-0.09, 0.09].flatMap((x) => limb(p(0.45, 0, x * 0.7), p(0.6, 0, x), 0.055, 0.05, R.metal)), ...limb(p(-0.14), p(0.06), 0.065, 0.065, R.accent)],
  flare: () => [...limb(p(0, -0.1), p(0.03, 0.02), 0.06, 0.06, R.secondary), ...limb(p(0.02, 0.06), p(0.36, 0.06), 0.085, 0.1, R.accent), ball(0, 0.06, 0.42, 0.075, R.fruit)],
  pistol: () => [...limb(p(0, -0.12), p(0.03, 0.02), 0.06, 0.06, R.bark), ...limb(p(-0.02, 0.06), p(0.36, 0.06), 0.065, 0.06, R.belt), ...limb(p(0.02, 0.12), p(0.34, 0.12), 0.03, 0.03, R.metal, 0.03)],
  shotgun: () => [...limb(p(-0.38, -0.08), p(-0.05, 0.02), 0.09, 0.06, R.bark), ...limb(p(0, 0.05), p(0.66, 0.05), 0.055, 0.055, R.belt), ...limb(p(0.22, -0.03), p(0.46, -0.03), 0.06, 0.06, R.bark), ball(0, 0.06, 0.68, 0.055, R.metal)],
  rifle: () => [...limb(p(-0.34, -0.04), p(-0.08, 0.03), 0.075, 0.06, R.secondary), ...limb(p(-0.05, 0.05), p(0.4, 0.05), 0.075, 0.07, R.belt), ...limb(p(0.4, 0.06), p(0.76, 0.06), 0.035, 0.035, R.metal), ...limb(p(0.16, -0.04), p(0.22, -0.2), 0.05, 0.05, R.leaf), ...limb(p(0.02, 0.15), p(0.2, 0.15), 0.035, 0.035, R.secondary)],
  smoke: () => [...limb(p(0, -0.1), p(0, 0.12), 0.1, 0.1, R.leaf), ...limb(p(0, 0.02), p(0, 0.05), 0.108, 0.108, R.primary, 0.01), ball(0, 0.2, 0, 0.055, R.metal)],
};

export interface WeaponArt {
  atlas: SpriteAtlasData;
  frame(tool: ToolId, direction: number): Frame;
  /** The same, larger than life, for finding on the ground. */
  lying(tool: ToolId, direction: number): Frame;
  /** A picture for the tool belt, as a data URL. */
  icon(tool: ToolId): string;
}

/** Enlarged about its own middle until it is so many metres from end to end, within reason. */
function sized(blobs: Blob[], metres: number, most: number): Blob[] {
  const ends = (axis: 'y' | 'z'): [number, number] => [Math.min(...blobs.map((b) => b.c[axis] - b.r[axis])), Math.max(...blobs.map((b) => b.c[axis] + b.r[axis]))];
  const [z0, z1] = ends('z'), [y0, y1] = ends('y'), k = Math.min(most, metres / Math.max(z1 - z0, y1 - y0));
  return blobs.map((b) => ({ ...b, c: { x: b.c.x * k, y: (b.c.y - (y0 + y1) / 2) * k, z: (b.c.z - (z0 + z1) / 2) * k }, r: { x: b.r.x * k, y: b.r.y * k, z: b.r.z * k } }));
}

/** Draws every tool from sixteen directions, so a gun points where she aims and not merely where she faces. */
export function drawWeapons(): WeaponArt {
  const ids = Object.keys(SHAPES) as ToolId[], atlas = new SpriteAtlasData(WEAPON_DIRECTIONS * CELL, ids.length * 2 * CELL), frames = new Map<string, Frame[]>();
  const rows = ids.flatMap((id): [string, Blob[]][] => [[id, SHAPES[id]()], [`${id} lying`, sized(SHAPES[id](), 1.25, 2.4)]]);
  rows.forEach(([name, blobs], row) => {
    frames.set(name, Array.from({ length: WEAPON_DIRECTIONS }, (_, d) => {
      const frame: Frame = { x: d * CELL, y: row * CELL, width: CELL, height: CELL, anchorX: CELL / 2, anchorY: CELL / 2 };
      atlas.draw({ blobs }, (d / WEAPON_DIRECTIONS) * Math.PI * 2, frame);
      return frame;
    }));
  });
  const frame = (name: string, direction: number): Frame => (frames.get(name) as Frame[])[((direction % WEAPON_DIRECTIONS) + WEAPON_DIRECTIONS) % WEAPON_DIRECTIONS] as Frame;
  const picture = (tool: ToolId): string => {
    const f: Frame = { x: 0, y: 0, width: CELL, height: CELL, anchorX: CELL / 2, anchorY: CELL / 2 }, sheet = new SpriteAtlasData(CELL, CELL);
    sheet.draw({ blobs: sized(SHAPES[tool](), 1.8, 3.4) }, Math.PI / 2, f);
    return icon(sheet, f);
  };
  return { atlas, frame, lying: (tool, direction) => frame(`${tool} lying`, direction), icon: picture };
}

/** Colours one frame in the way the shader would in full light, on a small canvas. */
function icon(atlas: SpriteAtlasData, f: Frame): string {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
  canvas.width = f.width;
  canvas.height = f.height;
  if (!pen) return '';
  const image = pen.createImageData(f.width, f.height);
  for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) {
    const from = ((f.y + y) * atlas.width + f.x + x) * 4, to = ((f.height - 1 - y) * f.width + x) * 4;
    if ((atlas.pixels[from + 3] ?? 0) < 64) continue;
    const color = hexToRgb(WEAPON_COLORS[palette.regions[atlas.pixels[from] ?? 0] ?? ''] ?? '#ffffff'), light = 0.72 + 0.4 * ((atlas.pixels[from + 2] ?? 128) / 255);
    image.data.set([...color.map((c) => Math.min(255, c * 255 * light)), 255], to);
  }
  pen.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
