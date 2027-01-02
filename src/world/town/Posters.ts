import data from '../../data/delhi/films.json';
import type { Vec3 } from '../../core/math';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit } from '../Kit';
import { pixels, widthOf } from './Signs';

export interface Film {
  id: string;
  name: string;
  /** As on the poster, in capitals. */
  title: [string, string];
  /** Behind everything, behind the title, and the title itself. */
  colors: [string, string, string];
  lead: 'hero' | 'heroine' | 'duo' | 'villain';
  motif: 'auto' | 'chai' | 'gear' | 'star' | 'kite' | 'train' | 'moon';
  review: string;
}

/** Every one of them made up. Any likeness to a film you have seen is the fault of the genre. */
export const FILMS = data.films as unknown as readonly Film[];

/** A flat piece of wall: its middle, the way it is read and the way up. */
export interface Panel {
  middle: Vec3;
  right: Vec3;
}

const INK = '#2a1a24', SKIN = ['#c98a5f', '#a86a48', '#d9a078'] as const;
/** Each layer of paint stands this far off the last. */
const COAT = 0.014;

/** Painted by hand, two days late. `high` is the height; it is 0.7 as wide. */
export function paintPoster({ m }: Pick<Kit, 'm'>, film: Film, { middle, right }: Panel, high: number, style: Partial<FaceStyle> = {}): void {
  const out = { x: -right.z, z: right.x }, [back, band, ink] = film.colors;
  /** Across and up from the middle of the poster, in heights of it. */
  const at = (u: number, v: number, coat: number): Vec3 => ({ x: middle.x + right.x * u * high + out.x * COAT * coat, y: middle.y + v * high, z: middle.z + right.z * u * high + out.z * COAT * coat });
  const box = (u0: number, v0: number, u1: number, v1: number, color: string, coat = 1): void => m.face([at(u0, v0, coat), at(u1, v0, coat), at(u1, v1, coat), at(u0, v1, coat)], { color, ...style });
  const disc = (u: number, v: number, r: number, color: string, coat = 1, tall = 1): void => m.face(Array.from({ length: 10 }, (_, i) => at(u + Math.cos((i / 10) * Math.PI * 2) * r, v + Math.sin((i / 10) * Math.PI * 2) * r * tall, coat)), { color, ...style });

  box(-0.35, -0.5, 0.35, 0.5, '#f4efe0', 0);
  box(-0.33, -0.48, 0.33, 0.48, back);
  // Rays, as behind every hero.
  for (let i = -2; i <= 2; i++) m.face([at(0, -0.1, 1.5), at(i * 0.13 + 0.03, 0.48, 1.5), at(i * 0.13 - 0.03, 0.48, 1.5)], { color: band, ...style });
  motif(film.motif, box, disc);

  const face = (u: number, v: number, r: number, who: 'hero' | 'heroine' | 'villain', skin: string): void => {
    const shirt = who === 'heroine' ? '#e0408a' : who === 'villain' ? '#1c1628' : '#f4efe0';
    box(u - r * 1.5, v - r * 2.5, u + r * 1.5, v - r * 1.05, shirt, 3);
    box(u - r * 0.35, v - r * 1.3, u + r * 0.35, v - r * 0.6, skin, 4);
    if (who === 'heroine') {
      box(u - r * 1.25, v - r * 1.7, u + r * 1.25, v + r * 0.5, INK, 2);
      disc(u, v + r * 0.45, r * 1.25, INK, 2, 0.9);
    } else disc(u, v + r * 0.35, r * 1.08, INK, 3, 1.05);
    disc(u, v, r, skin, 4, 1.15);
    if (who === 'heroine') {
      box(u - r * 0.6, v + r * 0.1, u - r * 0.2, v + r * 0.24, INK, 5);
      box(u + r * 0.2, v + r * 0.1, u + r * 0.6, v + r * 0.24, INK, 5);
      disc(u, v + r * 0.5, r * 0.13, '#c9302c', 5);
      box(u - r * 0.28, v - r * 0.62, u + r * 0.28, v - r * 0.44, '#c9302c', 5);
      return;
    }
    // Dark glasses, worn indoors and at night.
    box(u - r * 0.85, v + r * 0.02, u - r * 0.1, v + r * 0.4, INK, 5);
    box(u + r * 0.1, v + r * 0.02, u + r * 0.85, v + r * 0.4, INK, 5);
    box(u - r * 0.12, v + r * 0.26, u + r * 0.12, v + r * 0.36, INK, 5);
    box(u - r * 0.5, v - r * 0.5, u + r * 0.5, v - r * 0.26, INK, 5);
    if (who === 'villain') box(u - r * 0.8, v - r * 0.3, u - r * 0.68, v + r * 0.62, '#8f2f2f', 5.5);
  };
  if (film.lead === 'duo') {
    face(-0.13, 0.13, 0.095, 'hero', SKIN[1]);
    face(0.13, 0.1, 0.085, 'heroine', SKIN[2]);
  } else face(0.04, 0.1, 0.13, film.lead, film.lead === 'villain' ? SKIN[0] : film.lead === 'heroine' ? SKIN[2] : SKIN[1]);

  box(-0.33, -0.44, 0.33, -0.15, band, 6);
  film.title.forEach((line, i) => {
    const rows = pixels(line), w = widthOf(rows), size = Math.min(0.6 / w, 0.022), v0 = i === 0 ? -0.17 : -0.305;
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') {
        let run = 1;
        while (row[x + run] === '#') run++;
        box((x - w / 2) * size, v0 - (y + 1) * size, (x + run - w / 2) * size, v0 - y * size, ink, 7);
        x += run;
      }
    });
  });
}

type Box = (u0: number, v0: number, u1: number, v1: number, color: string, coat?: number) => void;
type Disc = (u: number, v: number, r: number, color: string, coat?: number, tall?: number) => void;

/** What the film is really about, up in the corner. */
function motif(kind: Film['motif'], box: Box, disc: Disc): void {
  const u = -0.22, v = 0.34;
  if (kind === 'auto') {
    box(u - 0.08, v - 0.04, u + 0.08, v + 0.01, '#2f8f4a', 2);
    box(u - 0.06, v + 0.01, u + 0.07, v + 0.06, '#f2c22e', 2);
    for (const k of [-0.05, 0.05]) disc(u + k, v - 0.05, 0.022, INK, 2.5);
  } else if (kind === 'chai') {
    box(u - 0.04, v - 0.06, u + 0.04, v + 0.03, '#a8602f', 2);
    for (const k of [-0.02, 0.015]) box(u + k, v + 0.05, u + k + 0.01, v + 0.1, '#fff2cf', 2);
  } else if (kind === 'gear') {
    for (const [a, b] of [[0.075, 0.025], [0.025, 0.075]] as const) box(u - a, v - b, u + a, v + b, '#f4efe0', 2);
    disc(u, v, 0.055, '#f4efe0', 2.5);
    disc(u, v, 0.022, INK, 3);
  } else if (kind === 'star') {
    box(u - 0.07, v - 0.012, u + 0.07, v + 0.012, '#f2c22e', 2);
    box(u - 0.012, v - 0.07, u + 0.012, v + 0.07, '#f2c22e', 2);
    disc(u, v, 0.035, '#f2c22e', 2.5);
  } else if (kind === 'kite') {
    for (let i = 0; i < 6; i++) box(u - 0.012 * (6 - i), v + i * 0.013, u + 0.012 * (6 - i), v + (i + 1) * 0.013, '#c9302c', 2);
    for (let i = 0; i < 6; i++) box(u - 0.012 * (6 - i), v - (i + 1) * 0.013, u + 0.012 * (6 - i), v - i * 0.013, '#f4efe0', 2);
  } else if (kind === 'train') {
    box(u - 0.09, v - 0.05, u + 0.09, v + 0.05, '#c9302c', 2);
    for (const k of [-0.06, -0.01, 0.04]) box(u + k, v, u + k + 0.03, v + 0.03, '#fff2cf', 2.5);
  } else {
    disc(u, v, 0.065, '#f4efd0', 2);
    disc(u + 0.028, v + 0.015, 0.055, '#2c2650', 2.5);
  }
}
