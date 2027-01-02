import type { Vec3 } from '../../core/math';
import hindi from '../../data/delhi/words.json';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit } from '../Kit';

export type Word = keyof typeof hindi;

/** Small capitals, four by five. Each digit is one row of a letter, read as bits. */
const LATIN: Record<string, string> = {
  A: '69f99', B: 'e9e9e', C: '78887', D: 'e999e', E: 'f8e8f', F: 'f8e88', G: '78b97', H: '99f99', I: 'e444e', J: '11196', K: '9aca9', L: '8888f', M: '9ff99', N: '9db99', O: '69996',
  P: 'e9e88', Q: '699b7', R: 'e9ea9', S: '7861e', T: 'f4444', U: '99996', V: '9996 ', W: '99ff9', X: '96669', Y: '99722', Z: 'f124f', ' ': '00000',
  0: '69996', 1: '4c44e', 2: 'e168f', 3: 'e161e', 4: '99f11', 5: 'f8e1e', 6: '68e96', 7: 'f1244', 8: '69696', 9: '69716', '.': '00004', '-': '00600', '+': '04e40',
};

/** Rows of text as pixels: a Hindi word from the list, or anything else in small capitals. */
export function pixels(text: string): readonly string[] {
  const word = (hindi as Record<string, string[]>)[text];
  if (word) return word;
  return Array.from({ length: 5 }, (_, row) => [...text.toUpperCase()].map((c) => {
    const bits = parseInt(LATIN[c]?.[row]?.trim() || '0', 16);
    return [8, 4, 2, 1].map((b) => (bits & b ? '#' : ' ')).join('');
  }).join(' '));
}

export const widthOf = (rows: readonly string[]): number => Math.max(...rows.map((r) => r.length));

/** The fewest upright rectangles that cover the pixels: column, row, width and height. */
function blocks(rows: readonly string[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], used = rows.map(() => new Set<number>()), on = (x: number, y: number): boolean => rows[y]?.[x] === '#' && !used[y]?.has(x);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!on(x, y)) continue;
      let w = 1, h = 1;
      while (on(x + w, y)) w++;
      while (Array.from({ length: w }, (_, i) => on(x + i, y + h)).every(Boolean)) h++;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used[y + j]?.add(x + i);
      out.push([x, y, w, h]);
    }
  });
  return out;
}

/**
 * Writes on a flat surface. `middle` is the centre of the writing, `right` the way it is read and `up` the way the letters stand.
 * The reader looks against `right` x `up`.
 */
export function write(kit: Pick<Kit, 'm'>, text: string, middle: Vec3, right: Vec3, up: Vec3, size: number, style: FaceStyle, stretch = 1): void {
  const rows = pixels(text), w = widthOf(rows), h = rows.length, tall = size * stretch;
  const p = (x: number, y: number): Vec3 => {
    const a = (x - w / 2) * size, b = (h / 2 - y) * tall;
    return { x: middle.x + right.x * a + up.x * b, y: middle.y + right.y * a + up.y * b, z: middle.z + right.z * a + up.z * b };
  };
  for (const [x, y, bw, bh] of blocks(rows)) kit.m.face([p(x, y + bh), p(x + bw, y + bh), p(x + bw, y), p(x, y)], style);
}

/** Writing on a wall that faces +z or +x, which are the ones the camera sees. */
export function writeOn(kit: Kit, text: string, axis: 'x' | 'z', along: number, face: number, y: number, size: number, style: FaceStyle): void {
  const up = { x: 0, y: 1, z: 0 };
  if (axis === 'z') write(kit, text, { x: along, y, z: face }, { x: 1, y: 0, z: 0 }, up, size, style);
  else write(kit, text, { x: face, y, z: along }, { x: 0, y: 0, z: -1 }, up, size, style);
}
