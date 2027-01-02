import data from '../../data/delhi/films.json';
import type { Folk } from './Bazaar';
import type { Kit, Pair, Rect } from '../Kit';
import { USE, type GroundMap } from './GroundMap';
import { roomNear } from './Metro';
import { FILMS, paintPoster } from './Posters';
import { at, type Style } from './Shapes';
import { pixels, widthOf, write, writeOn } from './Signs';

export interface Theatre {
  name: string;
  /** Before the ticket window. */
  at: Pair;
  /** What is on, by its place in the list of films. */
  showing: [number, number];
}

const WIDE = 17, DEEP = 10, APRON = 4.5, HIGH = 7;
const QUEUE = ['Student', 'College girl', 'Uncle', 'Kurta', 'Saree red', 'Office'];

/** Single screens of the old kind, with posters larger than the truth. Returns them, and who is queueing. */
export function buildTheatres(kit: Kit, map: GroundMap): { theatres: Theatre[]; folk: Folk[] } {
  const theatres: Theatre[] = [], folk: Folk[] = [];
  data.theatres.forEach((t, i) => {
    const way = roomNear(map, t.near as Pair, WIDE + 1, DEEP + APRON, HIGH + 1.4, 84);
    if (!way) return;
    const [x, z] = way, area: Rect = { min: [x - WIDE / 2 - 0.5, z - (DEEP + APRON) / 2], max: [x + WIDE / 2 + 0.5, z + (DEEP + APRON) / 2] };
    map.mark(area, USE.reserved);
    const showing: [number, number] = [i % FILMS.length, (i + 3) % FILMS.length], front = area.max[1] - APRON;
    hall(kit, x, front, t.sign, t.color, t.trim, showing);
    const window: Pair = [x + 5.6, front + 1.15];
    theatres.push({ name: t.name, at: window, showing });
    for (let k = 0; k < 4; k++) folk.push({ x: window[0] - 1.4 - k * 0.95, z: front + 1.25 + (k % 2) * 0.2, heading: k === 2 ? 2.4 : 1.57, outfit: QUEUE[(i + k) % QUEUE.length] as string, clip: k === 2 ? 'talk' : 'idle' });
  });
  return { theatres, folk };
}

/** `z` is its front wall. */
function hall(kit: Kit, x: number, z: number, sign: string, color: string, trim: string, showing: readonly number[]): void {
  kit.begin(x, z);
  const id = kit.occluderId(), wall: Style = { color, surface: 'plaster', id, outline: true }, band: Style = { color: trim, id, outline: true }, x0 = x - WIDE / 2, x1 = x + WIDE / 2, back = z - DEEP;
  kit.m.slab(x0, z, x1, z + APRON, 0.02, { color: '#b9a890', surface: 'paving' });
  kit.boxAt(x0, back, x1, z, 0, HIGH, { ...wall, grounding: 0.4, top: { color: '#a89a86', surface: 'paving' } });
  kit.solid(x0, back, x1, z, 0, HIGH, id);
  for (const y of [3.1, HIGH - 0.3]) kit.boxAt(x0 - 0.1, back - 0.1, x1 + 0.1, z + 0.1, y, 0.24, band);
  // A stepped tower in the middle of the front, as if it were 1938.
  for (const [half, top] of [[3.1, HIGH + 0.5], [2.3, HIGH + 1], [1.5, HIGH + 1.4]] as const) kit.boxAt(x - half, z - 0.6, x + half, z + 0.25, 3.3, top - 3.3, { ...wall, color: '#f0e6cc' });
  for (const u of [-1.9, 1.9]) kit.boxAt(x + u - 0.1, z + 0.25, x + u + 0.1, z + 0.36, 3.4, HIGH - 2.8, { ...band, emissive: 0.5 });
  const cinema = pixels('CINEMA'), size = 0.12;
  writeOn(kit, 'CINEMA', 'z', x, z + 0.3, HIGH + 0.05, Math.min(size, 2.8 / widthOf(cinema)), { color: trim, id, emissive: 0.35 });
  // The name, in lights over the canopy.
  const rows = pixels(sign), letter = Math.min(0.15, 7.4 / widthOf(rows)), half = (widthOf(rows) * letter) / 2 + 0.35;
  kit.boxAt(x - half, z + 1.9, x + half, z + 2.1, 3.25, 1.15, { ...band, emissive: 0.25 });
  write(kit, sign, at(x, 3.83, z + 2.13), { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, letter, { color: '#ffe9a8', id, emissive: 0.9 });
  kit.boxAt(x - 4.6, z, x + 4.6, z + 2.2, 2.85, 0.35, { color: '#f0e6cc', id, outline: true, top: { color: trim } });
  for (let u = -4.4; u <= 4.41; u += 0.55) kit.boxAt(x + u - 0.07, z + 2.2, x + u + 0.07, z + 2.3, 2.95, 0.14, { color: '#ffe08a', id, emissive: 1 });
  for (const u of [-4.3, 4.3]) {
    kit.boxAt(x + u - 0.12, z + 1.9, x + u + 0.12, z + 2.1, 0, 2.85, band);
    kit.solid(x + u - 0.12, z + 1.9, x + u + 0.12, z + 2.1, 0, 2.85);
  }
  // Glass doors, and the hole in the wall that tickets come out of.
  for (const u of [-2.6, -0.9, 0.8]) kit.boxAt(x + u, z, x + u + 1.5, z + 0.07, 0.05, 2.3, { color: '#4f7f8f', surface: 'glass', id, outline: true });
  kit.boxAt(x + 4.9, z, x + 6.3, z + 0.35, 0, 2.5, { ...band });
  kit.boxAt(x + 5.15, z + 0.35, x + 6.05, z + 0.4, 1.05, 0.75, { color: '#ffe2a0', id, emissive: 0.6 });
  kit.solid(x + 4.9, z, x + 6.3, z + 0.35, 0, 2.5);
  writeOn(kit, 'TICKET', 'z', x + 5.6, z + 0.38, 2.15, 0.04, { color: '#fff2cf', id });
  // This week on the left, next week on the right, and the side wall for anyone driving past.
  const right = { x: 1, y: 0, z: 0 };
  showing.forEach((f, i) => {
    const film = FILMS[f], u = i === 0 ? -5.8 : 5.8;
    if (!film) return;
    paintPoster(kit, film, { middle: at(x + u, 4.95, z + 0.12), right }, 3.1, { id });
    paintPoster(kit, film, { middle: at(x1 + 0.03, 4.2, z - 2.9 - i * 4), right: { x: 0, y: 0, z: -1 } }, 4, { id });
  });
  const small = FILMS[(showing[1] as number) % FILMS.length];
  if (small) paintPoster(kit, small, { middle: at(x - 5.8, 1.6, z + 0.05), right }, 2.2, { id });
  kit.lamps.push({ position: at(x, 2.6, z + 1.6), radius: 9, color: '#ffd890', from: 0 }, { position: at(x + 5.6, 2.2, z + 1.2), radius: 4, color: '#ffd890', from: 0.05 });
  kit.halos.push({ position: at(x, 3.9, z + 2.4), size: 90, color: '#ffd27a', opacity: 0.35, with: 'lamps' });
}
