import type { Kit } from '../../Kit';
import type { Landmark } from '../Landmarks';
import { at, dome, GOLD, hall, MARBLE, precinct, type Style } from '../Shapes';
import { arcade, around, chhatri, crest, flag, FLOOR, inset, lathe, manySided, MARIGOLD, onion, plinth, pool, portal, roomIn, storey, type Box } from './Parts';

const PAVING = '#e9e4d6', WALL = '#efe7d2', BLUE = '#3f5f9a', ROOF = '#e6dfcc', CLOTH = '#f0a03c';
const gilt = (s: Style): Style => ({ ...s, color: GOLD, surface: 'plain' });
const corners = ([x0, z0, x1, z1]: Box): [number, number][] => [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];

/** The Guru Granth Sahib rests under a canopy, on cushions beneath an embroidered cloth. A low rail keeps a respectful distance. */
function palki(kit: Kit, x: number, z: number): void {
  const id = kit.newId(), brass: Style = { color: GOLD, id, outline: true };
  kit.boxAt(x - 1.2, z - 1.3, x + 1.2, z + 1.3, FLOOR, 0.45, { color: MARBLE, id, outline: true });
  kit.boxAt(x - 0.6, z - 0.75, x + 0.6, z + 0.75, FLOOR + 0.45, 0.4, { color: '#2f5f9a', id, outline: true, top: { color: MARIGOLD } });
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) kit.boxAt(...around(x + dx * 1.05, z + dz * 1.15, 0.06, 0.06), FLOOR + 0.45, 1.9, brass);
  kit.boxAt(x - 1.25, z - 1.35, x + 1.25, z + 1.35, FLOOR + 2.35, 0.25, { color: '#c9503c', id, outline: true, top: { color: MARIGOLD } });
  dome(kit, x, FLOOR + 2.6, z, 0.7, brass, 1, null);
  kit.solid(x - 1.5, z - 1.6, x + 1.5, z + 1.6, FLOOR, FLOOR + 2.4);
  kit.lamps.push({ position: at(x + 1.6, 2.4, z), radius: 5, color: '#ffd79a', from: 0 });
}

/** The nine historic gurdwaras of Delhi. All have open doors on every side, a canopy inside and the Nishan Sahib outside. */
export const GURDWARAS: Record<string, Landmark> = {
  /** On the street at Chandni Chowk: cream storeys crowded with bay windows, under a cluster of gilded domes. */
  sisGanj: {
    size: [30, 26],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e6c795', '#dccdb0');
      const r = around(x, z, 10, 8), h = 4.2;
      plinth(kit, r, '#eadfc6');
      const cream = hall(kit, r, FLOOR, h, '#f0dcb4', { trim: GOLD, roof: '#e8d6ae', floor: '#a8433a' }), gold = gilt(cream), up = inset(r, 0.5), y = FLOOR + h + 0.3;
      const y2 = storey(kit, up, y, 3.2, cream, { trim: '#fbf0d2', dark: '#7a4a3a', gap: 2.2 }), high = inset(up, 3), y3 = storey(kit, high, y2, 2.4, cream, { trim: GOLD, dark: '#7a4a3a', gap: 1.5, roof: '#f4e4be' });
      // Bay windows lean out over the street, each with a gilded cap.
      const bay = (bx: number, bz: number): void => {
        kit.boxAt(...around(bx, bz, 0.8, 0.8), y + 0.3, 1.9, { ...cream, color: '#fbf0d2' });
        kit.boxAt(...around(bx, bz, 0.84, 0.5), y + 0.8, 1, { ...cream, color: '#7a4a3a' });
        kit.boxAt(...around(bx, bz, 0.5, 0.84), y + 0.8, 1, { ...cream, color: '#7a4a3a' });
        onion(kit, bx, y + 2.2, bz, 0.75, gold, { sides: 10, flute: 0.1 });
      };
      for (const dx of [-6, 0, 6]) bay(x + dx, up[3]);
      for (const dz of [-4.4, 0.4]) bay(up[2], z + dz);
      for (const [cx, cz] of corners(inset(up, 1))) chhatri(kit, cx, y2, cz, 1.05, cream, gold, { flute: 0.1 });
      for (const [cx, cz] of corners(inset(high, 0.8))) onion(kit, cx, y3, cz, 0.7, gold, { sides: 10, flute: 0.1 });
      lathe(kit, x, y3, z, [[2.1, 0], [2.1, 0.8]], 12, [cream]);
      onion(kit, x, y3 + 0.8, z, 2.1, gold, { flute: 0.1, sides: 20 });
      palki(kit, x - 7, z);
      flag(kit, x + 12.6, z + 9.6, 14, CLOTH, MARIGOLD);
    },
  },

  /** White marble under one great golden dome, beside the sarovar with its arcaded walk. */
  banglaSahib: {
    size: [54, 40],
    draw(kit, { at: [, z] }, { min: [x0, z0], max: [x1, z1] }) {
      const x = x0 + 15, r = around(x, z, 10, 11), h = 4.8;
      precinct(kit, x0, z0, x1, z1, x, z, WALL, PAVING);
      plinth(kit, r, '#f3eee0');
      const white = hall(kit, r, FLOOR, h, MARBLE, { trim: GOLD, roof: ROOF, floor: BLUE }), gold = gilt(white), y = FLOOR + h + 0.3, up = inset(r, 2.6), y2 = storey(kit, up, y, 2.6, white, { trim: GOLD, dark: '#8fa3b5', roof: '#f3eee0' });
      crest(kit, inset(r, 0), y, 0.55, white);
      for (const [cx, cz] of corners(inset(r, 1.3))) chhatri(kit, cx, y, cz, 1.2, white, gold);
      for (const [cx, cz] of corners(inset(up, 0.9))) onion(kit, cx, y2, cz, 0.8, gold, { sides: 10 });
      lathe(kit, x, y2, z, [[3.3, 0], [3.3, 0.5], [3.1, 0.5], [3.1, 1.3]], 16, [white]);
      onion(kit, x, y2 + 1.3, z, 3.4, gold, { sides: 24 });
      portal(kit, 'x', x, r[3], FLOOR, 6.4, white, GOLD);
      portal(kit, 'z', z, r[2], FLOOR, 6.4, white, GOLD);
      for (const s of [-1, 1]) for (const [cx, cz] of [[x + s * 2, r[3] + 0.3], [r[2] + 0.3, z + s * 2]] as const) onion(kit, cx, FLOOR + 6.6, cz, 0.55, gold, { sides: 8 });
      palki(kit, x - 7, z);
      flag(kit, x + 13.2, z + 14.6, 17, CLOTH, MARIGOLD);
      pool(kit, [x0 + 31, z0 + 6, x1 - 5, z1 - 6]);
      arcade(kit, [x0 + 30.6, z0 + 1.6, x1 - 1.4, z0 + 4.2], 3.2, MARBLE, '#e9ddc0');
      arcade(kit, [x1 - 3.9, z0 + 5, x1 - 1.3, z - 2.6], 3.2, MARBLE, '#e9ddc0');
      arcade(kit, [x1 - 3.9, z + 2.6, x1 - 1.3, z1 - 1.6], 3.2, MARBLE, '#e9ddc0');
    },
  },

  /** Long, low and entirely white, domes and all, on wide lawns opposite Parliament. */
  rakabGanj: {
    size: [34, 20],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      precinct(kit, x0, z0, x1, z1, x, z, '#f0ebdd', PAVING);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.m.slab(...([x + Math.min(sx * 2.4, sx * 16), z + Math.min(sz * 7.3, sz * 9), x + Math.max(sx * 2.4, sx * 16), z + Math.max(sz * 7.3, sz * 9)] as const), 0.035, { color: '#6f9f62', surface: 'earth' });
      const r = around(x, z, 12, 5.4), h = 4;
      plinth(kit, r, '#f6f2e6', 1.5);
      const white = hall(kit, r, FLOOR, h, '#fbf8f0', { trim: '#e4e4e0', roof: '#eeeae0', floor: '#8f9fb5' }), y = FLOOR + h + 0.3;
      crest(kit, r, y, 0.5, white);
      const y2 = storey(kit, around(x, z, 4.4, 3.6), y, 1.9, white, { trim: '#e4e4e0', dark: '#a9b4c0' });
      lathe(kit, x, y2, z, [[2.5, 0], [2.5, 0.5]], 16, [white]);
      onion(kit, x, y2 + 0.5, z, 2.6, white, { stripe: '#e3e6e6', sides: 20 });
      for (const s of [-1, 1]) {
        lathe(kit, x + s * 8.2, y, z, [[1.6, 0], [1.6, 0.6]], 12, [white]);
        onion(kit, x + s * 8.2, y + 0.6, z, 1.7, white, { stripe: '#e3e6e6' });
      }
      palki(kit, x - 8.6, z);
      flag(kit, x + 14.8, z + 6, 12, CLOTH, MARIGOLD);
    },
  },

  /** On the bank of the Yamuna: a white hall between four round towers, each with its own white dome. */
  majnuKaTilla: {
    size: [36, 30],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e9e4d6', '#d8d4c6');
      const r = around(x, z, 9, 8), h = 4.6;
      plinth(kit, r, '#f3eee0', 2.6);
      const white = hall(kit, r, FLOOR, h, '#f7f4ea', { trim: '#5f86b0', roof: '#e9e6da', floor: '#c98a3a' }), y = FLOOR + h + 0.3, y2 = storey(kit, inset(r, 1.8), y, 3, white, { trim: '#5f86b0', dark: '#54708f', gap: 2.4, roof: '#efece0' });
      for (const [cx, cz] of corners(r)) {
        lathe(kit, cx, FLOOR, cz, [[1.5, 0], [1.4, 8.6]], 8, [white], 0, 0.5);
        for (const up of [3.2, 6, 8.4]) lathe(kit, cx, FLOOR + up, cz, [[1.62, 0], [1.62, 0.24], [1.3, 0.24]], 8, [{ ...white, color: '#5f86b0' }], 0, 0.5);
        onion(kit, cx, FLOOR + 8.6, cz, 1.45, white, { sides: 12 });
        kit.physics.addCylinder(at(cx, 4, cz), 4, 1.5, { occluderId: white.id });
      }
      lathe(kit, x, y2, z, [[3.3, 0], [3.3, 0.9]], 8, [white], 0, 0.5);
      onion(kit, x, y2 + 0.9, z, 3.3, white, { sides: 20, tall: 0.9 });
      palki(kit, x - 5.8, z);
      flag(kit, x + 13.6, z + 10.8, 15, CLOTH, MARIGOLD);
    },
  },

  /** Guru Nanak gave water to travellers here. The old well still stands in the garden, under its own roof. */
  nanakPiao: {
    size: [34, 28],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#dfe0cc', '#dcd6c2');
      for (const q of [[x + 9.6, z + 2.6, x + 16, z + 13], [x - 16, z + 2.6, x - 9.6, z + 13], [x + 9.6, z - 13, x + 16, z - 2.6]] as const) kit.m.slab(...q, 0.035, { color: '#6f9f62', surface: 'earth' });
      const r = around(x - 0.5, z, 8, 7), h = 4.4;
      plinth(kit, r, '#eef0e2');
      const white = hall(kit, r, FLOOR, h, '#f4f3e6', { trim: '#3f8f6a', roof: '#e4e6d6', floor: '#2f6f5f' }), gold = gilt(white), y = FLOOR + h + 0.3;
      // A verandah roof steps back to a square tower room under a single golden dome.
      const y2 = storey(kit, around(x - 0.5, z, 3.4, 3.4), y, 3.4, white, { trim: '#3f8f6a', dark: '#54708f', gap: 2 });
      onion(kit, x - 0.5, y2, z, 2.9, gold, { sides: 18, cap: '#f4f3e6' });
      for (const [cx, cz] of corners(around(x - 0.5, z, 3, 3))) onion(kit, cx, y2, cz, 0.55, white, { sides: 8 });
      crest(kit, r, y, 0.7, { ...white, color: '#dfe6d2' });
      const wx = x + 13, wz = z + 8, id = kit.newId(), stone: Style = { color: '#f4f3e6', id, outline: true, surface: 'kerb' };
      lathe(kit, wx, 0, wz, [[1.5, 0], [1.5, 0.95], [1.15, 0.95], [1.15, 0.5]], 14, [stone]);
      kit.m.cylinder(at(wx, 0.5, wz), 1.16, 1.16, 0.02, 14, { color: '#3f9fb5', surface: 'water', id });
      for (const [cx, cz] of corners(around(wx, wz, 1.7, 1.7))) kit.boxAt(...around(cx, cz, 0.14, 0.14), 0, 2.9, stone);
      kit.boxAt(...around(wx, wz, 2, 2), 2.9, 0.22, { ...stone, color: '#3f8f6a' });
      onion(kit, wx, 3.1, wz, 1.5, { ...stone, surface: 'plain' }, { sides: 12, cap: GOLD });
      kit.solid(...around(wx, wz, 1.8, 1.8), 0, 3);
      palki(kit, x - 5.8, z);
      flag(kit, x + 12.6, z - 8, 13, CLOTH, MARIGOLD);
    },
  },

  /** Pure white marble: tall arched fronts, and a great fluted dome with a smaller one at each corner. */
  motiBagh: {
    size: [34, 30],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#f0ece0', '#e6e6e2');
      const r = around(x, z, 9.5, 8.5), h = 4.8;
      plinth(kit, r, '#fbf9f2', 1.6);
      const white = hall(kit, r, FLOOR, h, '#fdfbf4', { trim: '#d9dee0', roof: '#eceae2', floor: '#b5473f' }), y = FLOOR + h + 0.3;
      portal(kit, 'x', x, r[3], FLOOR, 7.6, white, '#d9dee0', 0.9);
      portal(kit, 'z', z, r[2], FLOOR, 7.6, white, '#d9dee0', 0.9);
      for (const s of [-1, 1]) for (const [cx, cz] of [[x + s * 2, r[3] + 0.45], [r[2] + 0.45, z + s * 2]] as const) chhatri(kit, cx, FLOOR + 7.8, cz, 0.55, white, white);
      kit.boxAt(...around(x, z, 4.6, 4.6), y, 1.4, white);
      lathe(kit, x, y + 1.4, z, [[4, 0], [4, 1.3]], 16, [white]);
      onion(kit, x, y + 2.7, z, 4, white, { flute: 0.12, sides: 28, cap: '#e8e4d2' });
      for (const [cx, cz] of corners(inset(r, 1.9))) {
        kit.boxAt(...around(cx, cz, 1.5, 1.5), y, 0.9, white);
        onion(kit, cx, y + 0.9, cz, 1.45, white, { flute: 0.12, sides: 16, cap: '#e8e4d2' });
      }
      palki(kit, x - 6.2, z);
      flag(kit, x + 13.6, z + 11.4, 16, CLOTH, MARIGOLD);
    },
  },

  /** One very big hall, built to hold a crowd: two floors of windows, three domes in a line, gold between white. */
  balaSahib: {
    size: [30, 24],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#ead9c4', '#ddd2c0');
      const r = around(x, z, 11, 7), h = 4.4;
      plinth(kit, r, '#eee2d0');
      const white = hall(kit, r, FLOOR, h, '#f6ead8', { trim: '#c9785f', roof: '#e6d8c2', floor: BLUE }), y = FLOOR + h + 0.3, y2 = storey(kit, inset(r, 0.3), y, 3.2, white, { trim: '#c9785f', dark: '#5f7f9a', gap: 1.5, roof: '#eadfcb' });
      crest(kit, inset(r, 0.2), y2, 0.45, white);
      for (const s of [-1, 1]) {
        lathe(kit, x + s * 7, y2, z, [[2, 0], [2, 0.6]], 12, [white]);
        onion(kit, x + s * 7, y2 + 0.6, z, 2, { ...white, color: MARBLE }, { sides: 16 });
      }
      kit.boxAt(...around(x, z, 3.2, 3.2), y2, 1, white);
      onion(kit, x, y2 + 1, z, 2.8, gilt(white), { sides: 20, flute: 0.06 });
      palki(kit, x - 7.8, z);
      flag(kit, x + 13, z + 9.4, 14, CLOTH, MARIGOLD);
    },
  },

  /** Small and eight-sided, in the manner of Humayun's Tomb next door, where an elephant fight was once shown to a Guru. */
  damdamaSahib: {
    size: [28, 22],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e2c8a4', '#dccbb0');
      const r = 7.4, h = 4.4;
      lathe(kit, x, 0, z, [[r + 1.3, 0], [r + 1.3, FLOOR]], 8, [{ color: '#f0e6d2', id: kit.newId(), outline: true, surface: 'kerb' }], 0, 0.5);
      const id = kit.newId();
      kit.m.face(Array.from({ length: 8 }, (_, i) => at(x + Math.sin(((i + 0.5) / 8) * Math.PI * 2) * (r + 1.3), FLOOR, z + Math.cos(((i + 0.5) / 8) * Math.PI * 2) * (r + 1.3))), { color: '#f0e6d2', id, surface: 'paving' });
      kit.physics.addHull([0, FLOOR].flatMap((y) => Array.from({ length: 8 }, (_, i) => at(x + Math.sin(((i + 0.5) / 8) * Math.PI * 2) * (r + 1.3), y, z + Math.cos(((i + 0.5) / 8) * Math.PI * 2) * (r + 1.3)))));
      const white = manySided(kit, x, z, r, 8, FLOOR, h, MARBLE, GOLD, BLUE), gold = gilt(white), y = FLOOR + h + 0.2;
      lathe(kit, x, y, z, [[4.4, 0], [4.4, 2.3], [4.7, 2.3], [4.7, 2.55], [3, 2.55]], 8, [white], 0, 0.5);
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2, b = (i / 8) * Math.PI * 2, k = 4.4 * Math.cos(Math.PI / 8);
        chhatri(kit, x + Math.sin(a) * 6.4, y, z + Math.cos(a) * 6.4, 0.7, white, gold);
        kit.m.box(at(x + Math.sin(b) * k, y + 0.4, z + Math.cos(b) * k), 1.3, 1.4, 0.14, { ...white, color: '#8fa3b5', rotY: b });
      }
      onion(kit, x, y + 2.55, z, 3, gold, { sides: 16 });
      palki(kit, x - 4.4, z);
      flag(kit, x + 11.4, z + 8.2, 13, CLOTH, MARIGOLD);
    },
  },

  /** A square shrine with curved copings like a village roof, behind an old-fashioned gatehouse. */
  mataSundri: {
    size: [30, 24],
    draw(kit, { at: [x, z] }, { min, max }, limit) {
      precinct(kit, ...min, ...max, x, z, '#f0dfc0', '#e0d3bc');
      const r = around(x, z - 0.5, 8, 7), h = 4.2;
      plinth(kit, [r[0], r[1], r[2], r[3]], '#f0e6d2');
      const white = hall(kit, r, FLOOR, h, '#f8efdc', { trim: '#3a6ea5', roof: '#eadfc8', floor: '#8f3f4a' }), y = FLOOR + h + 0.3, blue: Style = { ...white, color: '#3a6ea5' };
      // The coping over each bay bends like a bow.
      const bow = (axis: 'x' | 'z', from: number, to: number, face: number, bays: number): void => {
        const w = (to - from) / bays, n = 6, p = (v: number, up: number, out: number) => (axis === 'x' ? at(v, y + up, face + out) : at(face + out, y + up, v));
        for (let b = 0; b < bays; b++) for (let i = 0; i < n; i++) {
          const u = [i / n, (i + 1) / n] as const, v = u.map((t) => from + (b + t) * w) as [number, number], up = u.map((t) => 0.25 + Math.sin(t * Math.PI) * 0.95) as [number, number];
          for (const [style, lo, out] of [[white, -1, 0.02], [blue, 0, 0.1]] as const) {
            const quad = [p(v[0], lo ? 0 : up[0] - 0.22, out), p(v[1], lo ? 0 : up[1] - 0.22, out), p(v[1], up[1], out), p(v[0], up[0], out)];
            kit.m.face(axis === 'x' ? quad : quad.reverse(), style);
          }
        }
      };
      bow('x', r[0], r[2], r[3], 3);
      bow('z', r[1], r[3], r[2], 3);
      kit.boxAt(...around(x, z - 0.5, 3.6, 3.6), y, 1.7, white);
      kit.boxAt(...around(x, z - 0.5, 3.8, 3.8), y + 1.7, 0.2, blue);
      onion(kit, x, y + 1.9, z - 0.5, 3.1, { ...white, color: MARBLE }, { sides: 18, cap: GOLD, tall: 0.95 });
      for (const [cx, cz] of corners(around(x, z - 0.5, 6.6, 5.6))) chhatri(kit, cx, y, cz, 0.85, white, { ...white, color: MARBLE }, { cap: GOLD });
      // The gatehouse over the way in from the south.
      const gz = max[1] - 1.1, id = kit.occluderId(), gate: Style = { color: '#f8efdc', surface: 'plaster', id, outline: true }, tall = Math.min(4.6, roomIn({ min, max }, limit)(x, gz));
      for (const s of [-1, 1]) {
        const q = around(x + s * 3.1, gz, 0.9, 0.9);
        kit.boxAt(...q, 0, tall, gate);
        kit.solid(...q, 0, tall, id);
        chhatri(kit, x + s * 3.1, tall, gz, 0.75, gate, { ...gate, color: GOLD, surface: 'plain' });
      }
      kit.boxAt(x - 2.2, gz - 0.7, x + 2.2, gz + 0.7, tall - 1.3, 1.1, gate);
      kit.boxAt(x - 2.2, gz - 0.8, x + 2.2, gz + 0.8, tall - 0.2, 0.2, { ...gate, color: '#3a6ea5' });
      palki(kit, x - 5, z);
      flag(kit, x + 12.6, z + 8.4, 13, CLOTH, MARIGOLD);
    },
  },
};
