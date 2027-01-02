import type { Landmark } from '../Landmarks';
import { at, GOLD, hall, MARBLE, precinct, type Style } from '../Shapes';
import { around, chhatri, crest, FLOOR, lathe, minaret, onion, plinth, pool, portal, type Box } from './Parts';

/** The mosque at the far end of Chandni Chowk, and the shrine at Nizamuddin. Both look west, across an open court. */
export const MASJIDS: Record<string, Landmark> = {
  /** Red sandstone: seven arches, one fluted dome in stripes, and a tall minaret at each end. */
  fatehpuri: {
    size: [26, 22],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#b5533e', '#d0a088');
      const r: Box = [x - 10.4, z - 7.2, x - 3.4, z + 7.2], h = 4.2;
      plinth(kit, r, '#d9b49a', 0.9);
      const red = hall(kit, r, FLOOR, h, '#b04a38', { trim: '#f0dcc4', roof: '#b8705a', floor: '#3f7a5f', bay: 2.8 }), pale: Style = { ...red, color: '#f3e6d2' }, y = FLOOR + h + 0.3;
      crest(kit, r, y, 0.6, red);
      portal(kit, 'z', z, r[2], FLOOR, 6.4, red, '#f0dcc4', 0.7);
      for (const s of [-1, 1]) chhatri(kit, r[2] + 0.3, FLOOR + 6.6, z + s * 2, 0.5, red, pale);
      lathe(kit, x - 7, y, z, [[2.5, 0], [2.5, 1.2]], 16, [red]);
      onion(kit, x - 7, y + 1.2, z, 2.7, pale, { stripe: '#b04a38', sides: 24, cap: '#b04a38' });
      for (const s of [-1, 1]) minaret(kit, x - 3, z + s * 8.2, 0, 0.72, 9.6, ['#b04a38', '#f3e6d2'], red, pale, 9);
      for (let i = 0; i < 3; i++) kit.m.slab(x - 9.4 + i * 1.9, r[1] + 1, x - 8.2 + i * 1.9, r[3] - 1, FLOOR + 0.06, { color: i % 2 ? '#8f3f4a' : '#a8524a' });
      kit.boxAt(r[0] + 0.55, z - 0.9, r[0] + 0.8, z + 0.9, FLOOR, 2.3, { color: MARBLE, id: red.id, outline: true });
      // The tank for washing, out in the court.
      pool(kit, [x + 4, z + 3.4, x + 10, z + 8], '#3f9fb5', '#d9b49a');
    },
  },

  /** A small white marble tomb with a verandah of arches, a dome lined in black, and roses; the red mosque stands beside it. */
  nizamuddin: {
    size: [26, 22],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#efe8d6', '#ece8dc');
      const cx = x - 7, r = around(cx, z, 4.6, 4.8), h = 3.7;
      plinth(kit, r, '#f6f2e6', 0.8);
      const white = hall(kit, r, FLOOR, h, MARBLE, { trim: '#2f8f5f', roof: '#f0ecdf', floor: '#2f6f4f', bay: 3 }), y = FLOOR + h + 0.3;
      crest(kit, r, y, 0.45, white);
      for (const dx of [-3.9, 3.9]) for (const dz of [-4.1, 4.1]) chhatri(kit, cx + dx, y, z + dz, 0.6, white, { ...white, color: GOLD });
      lathe(kit, cx, y, z, [[2.4, 0], [2.4, 1]], 8, [white], 0, 0.5);
      onion(kit, cx, y + 1, z, 2.6, white, { stripe: '#2c2c3a', sides: 36, cap: GOLD });
      // The tomb under its green and rose cloths, behind a rail.
      const id = kit.newId();
      kit.boxAt(...around(cx - 1.6, z, 0.9, 1.5), FLOOR, 0.7, { color: '#2f8f5f', id, outline: true, top: { color: '#c9405a' } });
      for (const dx of [-1.2, 1.2]) for (const dz of [-1.8, 1.8]) kit.boxAt(...around(cx - 1.6 + dx, z + dz, 0.07, 0.07), FLOOR, 2.4, { color: GOLD, id });
      kit.boxAt(...around(cx - 1.6, z, 1.3, 1.9), FLOOR + 2.4, 0.2, { color: '#2f8f5f', id, outline: true });
      kit.solid(...around(cx - 1.6, z, 1.3, 1.9), FLOOR, FLOOR + 2.4);
      // Jamaat Khana, older than almost anything else in the city that is still in use.
      const m: Box = [x + 3.4, z - 10, x + 11.6, z - 4], red = hall(kit, m, 0, 3.6, '#a8503e', { trim: '#e6d0b0', roof: '#b87860', floor: '#8f3f4a', bay: 2.6 });
      for (const [dx, s] of [[1.6, 0.95], [4.1, 1.4], [6.6, 0.95]] as const) onion(kit, m[0] + dx, 3.9, z - 7, s, { ...red, color: '#d9c0a4' }, { sides: 12, cap: '#a8503e' });
      // Strings of little flags over the court.
      for (let i = 0; i < 3; i++) kit.lanternString([cx + 4.8, 4, z + 2.5 + i * 3], [x + 12.4, 3.4, z + 2.5 + i * 3], 6, ['#2f8f5f', '#f0b040', '#c9405a']);
      for (let i = 0; i < 3; i++) kit.physics.addCylinder(at(x + 12.4, 1.7, z + 2.5 + i * 3), 1.7, 0.1);
      for (let i = 0; i < 3; i++) kit.m.cylinder(at(x + 12.4, 0, z + 2.5 + i * 3), 0.1, 0.08, 3.5, 6, { color: '#2f8f5f', id: kit.newId(), outline: true });
    },
  },
};
