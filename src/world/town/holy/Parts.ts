import type { BoxStyle } from '../../../render/MeshBuilder';
import type { Kit } from '../../Kit';
import { RISE_PER_METRE } from '../PlotPlanner';
import type { Rect } from '../../Kit';
import { arches, at, GOLD, MARBLE, SHADOW, type Style } from '../Shapes';

/** The floor of a hall stands this far above its court: one easy step. */
export const FLOOR = 0.28;
export const MARIGOLD = '#f08a2c', SAFFRON = '#e8622e';

export type Box = readonly [number, number, number, number];
type Ring = readonly [radius: number, height: number];

export const around = (x: number, z: number, w: number, d: number): Box => [x - w, z - d, x + w, z + d];
export const inset = ([x0, z0, x1, z1]: Box, by: number): Box => [x0 + by, z0 + by, x1 - by, z1 - by];

/** How high something may stand without hiding a road. There is more room the further it is from the north and west walls. */
export const roomIn = ({ min: [x0, z0] }: Rect, limit: number) => (x: number, z: number, half = 0): number => limit + Math.max(0, Math.min(x - x0, z - z0) - half) * RISE_PER_METRE;

/** Anything round, from its outline. `flute` draws in every second corner, and a list of styles makes stripes. */
export function lathe({ m }: Kit, x: number, y: number, z: number, rings: readonly Ring[], sides: number, styles: readonly Style[], flute = 0, turn = 0): void {
  const p = (i: number, [r, h]: Ring) => {
    const a = ((i + turn) / sides) * Math.PI * 2, k = r * (i % 2 ? 1 - flute : 1);
    return at(x + Math.sin(a) * k, y + h, z + Math.cos(a) * k);
  };
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < sides; i++) {
    const a = rings[j] as Ring, b = rings[j + 1] as Ring;
    m.face([p(i, a), p(i + 1, a), p(i + 1, b), p(i, b)], styles[i % styles.length] as Style);
  }
}

const scaled = (rings: readonly Ring[], r: number, tall = 1): Ring[] => rings.map(([a, h]) => [a * r, h * r * tall]);
const ONION: readonly Ring[] = [[0.8, 0], [0.96, 0.17], [1, 0.4], [0.93, 0.68], [0.75, 0.94], [0.49, 1.14], [0.23, 1.28], [0.07, 1.4]];
const ROUND: readonly Ring[] = [[1, 0], [0.96, 0.27], [0.84, 0.54], [0.63, 0.78], [0.35, 0.94], [0.06, 1]];
const FINIAL: readonly Ring[] = [[0.06, 0], [0.17, 0.05], [0.13, 0.15], [0.04, 0.22], [0.1, 0.31], [0.03, 0.4], [0.01, 0.62]];

interface DomeLook {
  /** A second colour, for stripes up the dome. */
  stripe?: string;
  flute?: number;
  sides?: number;
  tall?: number;
  /** Colour of the open flower that the finial stands on. */
  cap?: string;
  finial?: string | null;
}

/** The swelling dome of the Mughals and the Sikhs, on a ring of petals, with a flower and a finial at the tip. */
export function onion(kit: Kit, x: number, y: number, z: number, r: number, style: Style, { stripe, flute = 0, sides = 16, tall = 1, cap = style.color, finial = GOLD }: DomeLook = {}): void {
  lathe(kit, x, y, z, scaled([[0.98, 0], [1.04, 0.1], [0.84, 0.14]], r), sides, [{ ...style, color: cap }], 0.1);
  lathe(kit, x, y + r * 0.1, z, scaled(ONION, r, tall), sides, stripe ? [style, { ...style, color: stripe }] : [style], flute);
  const top = y + r * 0.1 + r * tall * 1.24;
  lathe(kit, x, top, z, scaled([[0.36, 0], [0.24, 0.12], [0.05, 0.18]], r), 8, [{ ...style, color: cap }], 0.2);
  if (finial) lathe(kit, x, top + r * 0.12, z, scaled(FINIAL, Math.max(r, 0.9)), 6, [{ ...style, color: finial, surface: 'plain' }]);
}

/** A plain half ball, as on the churches and the older tombs. */
export function round(kit: Kit, x: number, y: number, z: number, r: number, style: Style, { stripe, flute = 0, sides = 16, tall = 1 }: DomeLook = {}): void {
  lathe(kit, x, y, z, scaled(ROUND, r, tall), sides, stripe ? [style, { ...style, color: stripe }] : [style], flute);
}

/** A small pavilion on a roof: posts, wide eaves, and a dome of its own. */
export function chhatri(kit: Kit, x: number, y: number, z: number, r: number, post: Style, dome: Style, look: DomeLook = {}): void {
  for (const dx of [-0.66, 0.66]) for (const dz of [-0.66, 0.66]) kit.boxAt(x + (dx - 0.13) * r, z + (dz - 0.13) * r, x + (dx + 0.13) * r, z + (dz + 0.13) * r, y, r * 1.25, post);
  kit.boxAt(x - r * 0.45, z - r * 0.45, x + r * 0.45, z + r * 0.45, y, r * 1.2, { ...post, color: SHADOW });
  kit.boxAt(x - r * 1.08, z - r * 1.08, x + r * 1.08, z + r * 1.08, y + r * 1.25, r * 0.16, post);
  onion(kit, x, y + r * 1.41, z, r * 0.84, dome, { sides: 10, ...look });
}

/** Four sloping walls. */
export function taper({ m }: Kit, x: number, z: number, y: number, [ax, az]: readonly [number, number], [bx, bz]: readonly [number, number], h: number, style: BoxStyle): void {
  const low = [at(x - ax, y, z + az), at(x + ax, y, z + az), at(x + ax, y, z - az), at(x - ax, y, z - az)], top = [at(x - bx, y + h, z + bz), at(x + bx, y + h, z + bz), at(x + bx, y + h, z - bz), at(x - bx, y + h, z - bz)];
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    m.face([low[i]!, low[n]!, top[n]!, top[i]!], style);
  }
  m.face(top, { ...style, ...style.top });
}

interface SpireLook {
  /** The raised strip up the middle of each face, and the thin courses between the layers. */
  rib?: string;
  band?: string;
  layers?: number;
  /** Smaller copies of itself that lean on its four sides. */
  cluster?: boolean;
  /** How far in it comes by the top, 0..1. */
  curve?: number;
  finial?: boolean;
}

/** A northern temple tower: it curves in as it rises to a ribbed stone wheel, with a pot of gold on top. */
export function shikhara(kit: Kit, x: number, z: number, y: number, half: number, high: number, stone: Style, look: SpireLook = {}): void {
  const { rib = stone.color, band = stone.color, layers = 8, cluster = false, curve = 0.68, finial = true } = look, body = high * 0.86, step = body / layers, wide = (t: number): number => half * (1 - curve * t ** 1.7);
  for (let i = 0; i < layers; i++) {
    const a = wide(i / layers), b = wide((i + 1) / layers), y0 = y + i * step;
    taper(kit, x, z, y0, [a, a], [b, b], step * 0.8, stone);
    kit.boxAt(x - a - 0.05, z - a - 0.05, x + a + 0.05, z + a + 0.05, y0 + step * 0.8, step * 0.2, { ...stone, color: band });
    taper(kit, x, z, y0, [a * 0.42, a + 0.16], [b * 0.42, b + 0.16], step, { ...stone, color: rib });
    taper(kit, x, z, y0, [a + 0.16, a * 0.42], [b + 0.16, b * 0.42], step, { ...stone, color: rib });
  }
  const w = wide(1);
  lathe(kit, x, y + body, z, [[w * 0.7, 0], [w * 0.7, high * 0.02], [w * 1.25, high * 0.045], [w * 1.25, high * 0.07], [w * 0.5, high * 0.1]], 14, [{ ...stone, color: band }], 0.16);
  if (finial) lathe(kit, x, y + high * 0.95, z, scaled(FINIAL, Math.max(1, half * 0.9)), 7, [{ ...stone, color: GOLD, surface: 'plain' }]);
  if (cluster) for (const [dx, dz] of [[0, -1], [-1, 0], [1, 0], [0, 1]] as const) shikhara(kit, x + dx * half * 0.86, z + dz * half * 0.86, y, half * 0.5, high * 0.55, stone, { ...look, layers: 5, cluster: false });
}

/** A southern temple tower: storeys of little shrines, each set back from the one below, under a dome or a barrel roof. */
export function gopuram(kit: Kit, x: number, z: number, y: number, [hx, hz]: readonly [number, number], tiers: number, high: number, stone: Style, { pale, dark, top = 'dome' }: { pale: string; dark: string; top?: 'dome' | 'barrel' }): void {
  const step = (high * 0.78) / tiers, gold: Style = { ...stone, color: GOLD, surface: 'plain' };
  let w = hx, d = hz;
  for (let i = 0; i < tiers; i++) {
    const y0 = y + i * step;
    kit.boxAt(x - w, z - d, x + w, z + d, y0, step * 0.72, stone);
    kit.boxAt(x - w - 0.16, z - d - 0.16, x + w + 0.16, z + d + 0.16, y0 + step * 0.72, step * 0.2, { ...stone, color: pale });
    // Niches, with a tiny roof over each.
    for (const s of [-0.66, 0, 0.66]) {
      kit.boxAt(x + s * w - 0.17, z + d, x + s * w + 0.17, z + d + 0.1, y0, step * 0.5, { ...stone, color: dark, seen: true });
      kit.boxAt(x + w, z + s * d - 0.17, x + w + 0.1, z + s * d + 0.17, y0, step * 0.5, { ...stone, color: dark, seen: true });
      for (const [px, pz] of [[x + s * w, z + d], [x + w, z + s * d]] as const) lathe(kit, px, y0 + step * 0.92, pz, [[0.26, 0], [0.24, 0.16], [0.02, 0.42]], 6, [{ ...stone, color: pale }]);
    }
    w -= (hx * 0.52) / tiers;
    d -= (hz * 0.52) / tiers;
  }
  const y1 = y + tiers * step;
  if (top === 'dome') {
    lathe(kit, x, y1, z, [[d * 0.85, 0], [d * 0.85, high * 0.03]], 8, [{ ...stone, color: dark }], 0, 0.5);
    lathe(kit, x, y1 + high * 0.03, z, scaled([[1.15, 0], [1.1, 0.35], [0.8, 0.75], [0.35, 0.98], [0.05, 1.04]], d), 8, [{ ...stone, color: pale }], 0, 0.5);
    lathe(kit, x, y1 + high * 0.03 + d, z, scaled(FINIAL, 1.3), 6, [gold]);
    return;
  }
  // A roof like an upturned boat, with a row of gold pots along the ridge.
  const n = 6, r = d * 1.05, rim = (i: number, s: number) => at(x + s * w, y1 + Math.sin((i / n) * Math.PI) * r, z + Math.cos((i / n) * Math.PI) * r);
  for (let i = 0; i < n; i++) kit.m.face([rim(i, -1), rim(i, 1), rim(i + 1, 1), rim(i + 1, -1)], { ...stone, color: pale });
  kit.m.face(Array.from({ length: n + 1 }, (_, i) => rim(i, 1)), stone);
  kit.m.face(Array.from({ length: n + 1 }, (_, i) => rim(n - i, -1)), stone);
  for (let i = -2; i <= 2; i++) lathe(kit, x + i * w * 0.42, y1 + r, z, scaled(FINIAL, 0.9), 5, [gold]);
}

/** A closed upper storey with a row of arched windows, and eaves. */
export function storey(kit: Kit, [x0, z0, x1, z1]: Box, y: number, h: number, stone: Style, { trim = stone.color, dark = SHADOW, gap = 1.7, roof = trim }: { trim?: string; dark?: string; gap?: number; roof?: string } = {}): number {
  kit.boxAt(x0, z0, x1, z1, y, h - 0.2, stone);
  arches(kit, x0 + 0.3, z0 + 0.3, x1, z1, y + h * 0.16, h * 0.56, gap, stone.id, dark);
  kit.boxAt(x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25, y + h - 0.2, 0.2, { ...stone, color: trim, top: { color: roof, surface: 'plaster' } });
  return y + h;
}

/** Small points along the two edges of a roof that the camera sees. */
export function crest(kit: Kit, [x0, z0, x1, z1]: Box, y: number, size: number, style: Style): void {
  const put = (x: number, z: number): void => lathe(kit, x, y, z, [[size * 0.5, 0], [size * 0.52, size * 0.45], [0.02, size]], 5, [style]), along = (from: number, to: number, each: (v: number) => void): void => {
    const n = Math.max(1, Math.round((to - from) / (size * 2.1)));
    for (let i = 0; i <= n; i++) each(from + ((to - from) * i) / n);
  };
  along(x0, x1, (x) => put(x, z1));
  along(z0, z1, (z) => put(x1, z));
}

/** The low floor a hall stands on: one step up from the court, all the way round. */
export function plinth(kit: Kit, r: Box, color: string, out = 1.1): void {
  const b = inset(r, -out);
  kit.boxAt(...b, 0, FLOOR, { color, surface: 'kerb', id: kit.newId(), outline: true, top: { color, surface: 'paving' } });
  kit.solid(...b, 0, FLOOR);
}

/** A tall frame round the middle doorway of a front, rising above the roof. `axis` is the way the front runs. */
export function portal(kit: Kit, axis: 'x' | 'z', centre: number, face: number, y: number, high: number, stone: Style, trim: string, out = 0.6): void {
  const put = (a: number, b: number, y0: number, h: number, color: string, proud = out): Box => {
    const r: Box = axis === 'x' ? [centre + a, face, centre + b, face + proud] : [face, centre + a, face + proud, centre + b];
    kit.boxAt(...r, y0, h, { ...stone, color });
    return r;
  };
  for (const s of [-1, 1]) {
    const r = put(Math.min(s * 1.6, s * 2.4), Math.max(s * 1.6, s * 2.4), y, high, stone.color);
    kit.solid(...r, y, y + high, stone.id);
    put(s * 1.1 - 0.5, s * 1.1 + 0.5, y + 3.3, 0.45, stone.color);
  }
  put(-1.6, 1.6, y + 3.7, high - 3.7, stone.color);
  put(-2.55, 2.55, y + high, 0.22, trim, out + 0.15);
  put(-1.5, 1.5, y + 3.82, 0.14, trim, out + 0.06);
}

/** A three-cornered flag on a tall pole. */
export function flag(kit: Kit, x: number, z: number, high: number, pole: string, cloth: string): void {
  const id = kit.newId();
  kit.m.cylinder(at(x, 0, z), 0.7, 0.6, 0.5, 8, { color: MARBLE, id, outline: true });
  kit.m.cylinder(at(x, 0.5, z), 0.17, 0.11, high, 6, { color: pole, id, outline: true });
  kit.m.cylinder(at(x, high + 0.5, z), 0.22, 0.02, 0.7, 6, { color: GOLD, id });
  pennant(kit, x + 0.1, high + 0.3, z, 2.5, cloth, id);
  kit.physics.addCylinder(at(x, 1.5, z), 1.5, 0.6);
}

/** Just the cloth, for flags on a tower. */
export function pennant(kit: Kit, x: number, y: number, z: number, long: number, color: string, id: number): void {
  const a = at(x, y, z + 0.02), b = at(x, y - long * 0.7, z + 0.02), c = at(x + long, y - long * 0.35, z + 0.02);
  kit.m.face([b, c, a], { color, id, outline: true });
  kit.m.face([a, c, b], { color, id, outline: true });
}

/** A pool with a kerb round it, to stop anyone stepping in by mistake. */
export function pool(kit: Kit, q: Box, color = '#3f9fb5', kerb = MARBLE): void {
  const [x0, z0, x1, z1] = q, style: Style = { color: kerb, id: kit.newId(), outline: true, surface: 'kerb' };
  kit.m.slab(...q, 0.08, { color, surface: 'water' });
  for (const s of [[x0 - 0.4, z0 - 0.4, x1 + 0.4, z0], [x0 - 0.4, z1, x1 + 0.4, z1 + 0.4], [x0 - 0.4, z0, x0, z1], [x1, z0, x1 + 0.4, z1]] as const) kit.boxAt(...s, 0, 0.4, style);
  kit.solid(...inset(q, -0.4), 0, 1.4);
}

/** A covered walk along x or z: a row of arches under a flat roof. */
export function arcade(kit: Kit, [x0, z0, x1, z1]: Box, h: number, color: string, trim: string): void {
  const id = kit.occluderId(), stone: Style = { color, surface: 'plaster', id, outline: true }, alongX = x1 - x0 > z1 - z0, from = alongX ? x0 : z0, to = alongX ? x1 : z1, n = Math.max(2, Math.round((to - from) / 3));
  for (let i = 0; i <= n; i++) for (const side of [0, 1]) {
    const v = from + 0.2 + ((to - from - 0.4) * i) / n, c = alongX ? [v, side ? z1 - 0.2 : z0 + 0.2] as const : [side ? x1 - 0.2 : x0 + 0.2, v] as const, r = around(c[0], c[1], 0.18, 0.18);
    kit.boxAt(...r, 0, h, stone);
    kit.solid(...r, 0, h, id);
  }
  kit.boxAt(x0, z0, x1, z1, h - 0.45, 0.45, stone);
  kit.boxAt(x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25, h, 0.2, { ...stone, color: trim, top: { color, surface: 'plaster' } });
  kit.solid(x0, z0, x1, z1, h, h + 0.2, id);
}

/** A tall thin tower to call from, in courses of colour, with a balcony and a pavilion at the top. */
export function minaret(kit: Kit, x: number, z: number, y: number, r: number, high: number, colors: readonly string[], stone: Style, cap: Style, courses = 7): void {
  const step = high / courses;
  for (let i = 0; i < courses; i++) kit.m.cylinder(at(x, y + i * step, z), r * (1 - i * 0.045), r * (0.955 - i * 0.045), step, 10, { ...stone, color: colors[i % colors.length] as string });
  for (const t of [0.5, 1]) kit.m.cylinder(at(x, y + high * t - 0.12, z), r * 1.05, r * 1.3, 0.2, 10, stone);
  chhatri(kit, x, y + high + 0.08, z, r * 0.95, stone, cap);
  kit.physics.addCylinder(at(x, y + high / 2, z), high / 2, r * 1.05, { occluderId: stone.id });
}

/** A hall with many sides instead of four. People can walk in between any two of its pillars. */
export function manySided(kit: Kit, x: number, z: number, r: number, sides: number, y: number, h: number, color: string, trim: string, floor: string): Style {
  const id = kit.occluderId(), stone: Style = { color, surface: 'plaster', id, outline: true }, corner = (i: number, k: number, up: number) => {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    return at(x + Math.sin(a) * k, y + up, z + Math.cos(a) * k);
  };
  const open = h * 0.72, flat = Math.cos(Math.PI / sides);
  kit.m.face(Array.from({ length: sides }, (_, i) => corner(i, r - 0.4, 0.05)), { color: floor, id: kit.newId() });
  for (let i = 0; i < sides; i++) {
    const c = corner(i, r - 0.2, 0);
    kit.m.cylinder(c, 0.42, 0.36, open, 8, stone);
    kit.physics.addCylinder({ ...c, y: y + h / 2 }, h / 2, 0.4, { occluderId: id });
    // The wall over each opening, inside and out.
    kit.m.face([corner(i, r, open), corner(i + 1, r, open), corner(i + 1, r, h), corner(i, r, h)], stone);
    kit.m.face([corner(i + 1, r - 0.5, open), corner(i, r - 0.5, open), corner(i, r - 0.5, h), corner(i + 1, r - 0.5, h)], stone);
  }
  lathe(kit, x, y + h, z, [[r, -0.25], [r + 0.5, -0.1], [r + 0.5, 0.2]], sides, [{ ...stone, color: trim }], 0, 0.5);
  kit.m.face(Array.from({ length: sides }, (_, i) => corner(i, r + 0.5, h + 0.2)), { ...stone, color: trim });
  kit.physics.addCylinder(at(x, y + h + 0.1, z), 0.15, r * flat, { occluderId: id });
  kit.lamps.push({ position: at(x, y + h - 1.2, z), radius: r * 1.4, color: '#ffdca0', from: 0 });
  return stone;
}
