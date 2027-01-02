import type { Rng } from '../../core/Rng';
import type { BoxStyle, FaceStyle } from '../../render/MeshBuilder';
import type { Building, Kit } from '../Kit';
import { FILMS, paintPoster } from './Posters';
import { pixels, widthOf, writeOn } from './Signs';

const SHOPS = ['mithai', 'kapda', 'dawai', 'mobile', 'saree', 'biryani', 'juice', 'kulfi', 'chaat', 'bijli', 'darzi', 'ghadi', 'chashma', 'joota', 'bartan', 'masala', 'patang', 'kitab', 'paratha', 'lassi', 'jalebi', 'samosa'];
const POSTERS = ['monsoon', 'namaste', 'shubh', 'horn', 'mithai', 'saree', 'masala', 'chai', 'biryani'];
const BOARDS: readonly (readonly [string, string])[] = [['#c9302c', '#ffe08a'], ['#1f5f9f', '#fff2cf'], ['#1f7f4a', '#fff2cf'], ['#e9a52c', '#7a1f1f'], ['#7a2f6f', '#ffd27a'], ['#f4efe0', '#c9302c']];
const PAINTS = ['#3f8f90', '#c9503c', '#5b63a0', '#3f8f5a', '#d8902a'];

/** What has been added to a building since it was built: balconies, ledges, coolers, signs, cables and everything kept on the roof. */
export function dressBuilding(kit: Kit, b: Building, id: number, room: number, rng: Rng): void {
  const [x0, z0] = b.min, [x1, z1] = b.max, w = x1 - x0, storeys = b.storeys ?? 1, floor = b.height / storeys, trim = rng.pick(PAINTS), flat = b.roof === 'flat';
  const chance = (p: number): boolean => rng.next() < p;
  const part = (style: BoxStyle): BoxStyle => ({ id, outline: true, ...style });
  kit.begin((x0 + x1) / 2, (z0 + z1) / 2);

  for (let s = 1; s < storeys; s++) {
    const y = s * floor;
    // A ledge at each floor, to keep the rain off the one below.
    kit.boxAt(x0, z1, x1 + 0.3, z1 + 0.3, y - 0.12, 0.13, part({ color: '#e6d9bc' }));
    kit.boxAt(x1, z0, x1 + 0.3, z1, y - 0.12, 0.13, part({ color: '#e6d9bc' }));
    if (!chance(0.62) || (s === 1 && b.sign)) continue;
    // A balcony with a painted railing, and somebody's washing.
    const from = x0 + 0.4 + rng.range(0, w * 0.25), to = Math.min(x1 - 0.3, from + rng.range(2.4, Math.max(2.5, w * 0.6))), out = z1 + 0.65;
    kit.boxAt(from, z1, to, out, y - 0.02, 0.14, part({ color: '#cfc2a4' }));
    for (let x = from; x < to; x += 0.34) kit.boxAt(x, out - 0.07, x + 0.1, out, y + 0.12, 0.7, { color: trim, id });
    kit.boxAt(from, out - 0.1, to, out + 0.02, y + 0.8, 0.09, part({ color: trim }));
    kit.boxAt(to - 0.09, z1, to, out, y + 0.12, 0.75, { color: trim, id });
    if (chance(0.55)) for (let x = from + 0.3; x + 0.5 < to; x += rng.range(0.6, 0.95)) kit.boxAt(x, out + 0.03, x + 0.48, out + 0.06, y + 0.22, 0.66, part({ color: rng.pick(['#c9302c', '#f2c23c', '#f4efe0', '#3f8fa0', '#e86a8a', '#7fb04a']) }));
  }
  // Desert coolers hang out of the side windows, except at the top, where a sign may be.
  for (let s = 0; s < Math.max(1, storeys - 1); s++) if (chance(0.5)) {
    const z = z0 + (z1 - z0) * rng.range(0.2, 0.7), y = s * floor + 1.1;
    kit.boxAt(x1, z, x1 + 0.55, z + 0.85, y, 0.75, part({ color: '#cfd6d4' }));
    kit.boxAt(x1 + 0.55, z + 0.1, x1 + 0.57, z + 0.75, y + 0.1, 0.52, { color: '#7f8f94', id });
  }

  if (b.sign) {
    const word = rng.pick(SHOPS), [color, ink] = rng.pick(BOARDS), rows = pixels(word), size = Math.min(0.08, (w - 1) / widthOf(rows)), tall = rows.length * size + 0.24, wide = Math.min(w - 0.3, widthOf(rows) * size + 1), y = Math.min(b.height - tall * 0.5, Math.min(3, floor * 0.76) + 0.3), x = (x0 + x1) / 2;
    kit.boxAt(x - wide / 2, z1, x + wide / 2, z1 + 0.36, y, tall, { color, id: id + 2, outline: true });
    writeOn(kit, word, 'z', x, z1 + 0.38, y + tall / 2, size, { color: ink, id: id + 2 });
  }
  // A wall that faces the street sideways is a wall for hire.
  const side = z1 - z0;
  if (storeys > 1 && (b.sign || b.awning) && side > 4.5 && chance(0.22)) {
    // This Friday's film, and the one it replaces.
    const high = Math.min(3, floor * 0.95), y = floor * 1.5, n = Math.min(3, Math.floor((side - 1) / (high * 0.7 + 0.25))), first = rng.int(0, FILMS.length - 1);
    for (let i = 0; i < n; i++) {
      const film = FILMS[(first + i) % FILMS.length];
      if (film) paintPoster(kit, film, { middle: { x: x1 + 0.05, y, z: (z0 + z1) / 2 - (i - (n - 1) / 2) * (high * 0.7 + 0.25) }, right: { x: 0, y: 0, z: -1 } }, high, { id });
    }
  } else if (storeys > 1 && (b.sign || b.awning) && chance(0.4)) {
    const word = rng.pick(POSTERS), [color, ink] = rng.pick(BOARDS), rows = pixels(word), size = Math.min(0.1, (side - 1.6) / widthOf(rows)), y = floor * (storeys - 1) + floor * 0.5, h = rows.length * size + 0.5, half = widthOf(rows) * size / 2 + 0.35, z = (z0 + z1) / 2;
    if (size > 0.055) {
      kit.boxAt(x1, z - half, x1 + 0.1, z + half, y - h / 2, h, part({ color }));
      writeOn(kit, word, 'x', z, x1 + 0.12, y, size, { color: ink, id });
    }
  }
  if (!flat) return;

  const top = b.height, inX = (t: number): number => x0 + 0.9 + (w - 1.8) * t, inZ = (t: number): number => z0 + 0.9 + (side - 1.8) * t;
  if (chance(0.5)) {
    // A dish, looking for a satellite between the kites.
    const x = inX(0.85), z = inZ(0.85);
    kit.boxAt(x - 0.05, z - 0.05, x + 0.05, z + 0.05, top, 0.7, { color: '#8f9aa0', id });
    kit.m.cylinder({ x, y: top + 0.6, z }, 0.12, 0.45, 0.16, 9, { color: '#d9dcda', id, outline: true, top: { color: '#b4bcbc' } });
  }
  if (chance(0.45) && w > 5) {
    const z = inZ(0.95), a = inX(0.05), c = inX(0.6);
    for (const x of [a, c]) kit.boxAt(x - 0.04, z - 0.04, x + 0.04, z + 0.04, top, 1.5, { color: '#7a5a44', id });
    kit.boxAt(a, z - 0.015, c, z + 0.015, top + 1.44, 0.04, { color: '#e6dcc0', id });
    for (let x = a + 0.15; x + 0.5 < c; x += rng.range(0.55, 0.85)) kit.boxAt(x, z - 0.02, x + 0.45, z + 0.02, top + 0.66, 0.78, part({ color: rng.pick(['#c9302c', '#f2c23c', '#f4efe0', '#3f8fa0', '#d86a9a', '#f08a2c']) }));
  }
  if (chance(0.25)) for (let i = 0; i < 4; i++) kit.boxAt(inX(0.5) + i * 0.3, inZ(0.1), inX(0.5) + i * 0.3 + 0.22, inZ(0.1) + 0.22, top, 0.35, part({ color: '#b5603e', top: { color: '#4f8f4a' } }));
  // A hoarding on legs, where it hides no road.
  if (room > 2.6 && w > 7.5 && (b.sign || b.awning) && chance(0.55)) {
    const word = rng.pick(POSTERS), [color, ink] = rng.pick(BOARDS), rows = pixels(word), size = Math.min(0.15, (w - 2) / widthOf(rows)), h = Math.min(room - 0.7, rows.length * size + 0.6), x = (x0 + x1) / 2, half = widthOf(rows) * size / 2 + 0.45, z = z1 - 1.3, steel: FaceStyle = { color: '#4c5560', id };
    for (const dx of [-half + 0.3, half - 0.3]) kit.boxAt(x + dx - 0.07, z - 0.3, x + dx + 0.07, z, top, 0.7 + h, steel);
    kit.boxAt(x - half, z, x + half, z + 0.12, top + 0.7, h, part({ color }));
    kit.boxAt(x - half + 0.12, z + 0.12, x + half - 0.12, z + 0.13, top + 0.82, h - 0.24, { color, id, emissive: 0.15 });
    writeOn(kit, word, 'z', x, z + 0.15, top + 0.7 + h / 2, Math.min(size, (h - 0.3) / rows.length), { color: ink, id, emissive: 0.3 });
  }
}
