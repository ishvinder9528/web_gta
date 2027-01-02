import type { Kit } from '../../Kit';
import type { Landmark } from '../Landmarks';
import { at, bench, GOLD, hall, MARBLE, precinct, SAND, SHADOW, type Style } from '../Shapes';
import { around, FLOOR, inset, lathe, manySided, plinth, round, storey, type Box } from './Parts';

/** A plain table at the west end, with a cross on it. */
function altar(kit: Kit, x: number, z: number): void {
  const r: Box = [x, z - 1, x + 0.8, z + 1], id = kit.newId();
  kit.boxAt(...r, FLOOR, 0.9, { color: MARBLE, id: kit.newId(), outline: true, top: { color: SAND } });
  kit.solid(...r, FLOOR, FLOOR + 0.9);
  kit.boxAt(x + 0.3, z - 0.05, x + 0.4, z + 0.05, FLOOR + 0.9, 0.9, { color: GOLD, id });
  kit.boxAt(x + 0.3, z - 0.3, x + 0.4, z + 0.3, FLOOR + 1.4, 0.1, { color: GOLD, id });
}

function cross(kit: Kit, x: number, y: number, z: number, size: number, style: Style): void {
  const t = size * 0.07;
  kit.boxAt(...around(x, z, t, t), y, size, style);
  kit.boxAt(x - size * 0.3, z - t, x + size * 0.3, z + t, y + size * 0.6, t * 2, style);
  kit.boxAt(x - t, z - size * 0.3, x + t, z + size * 0.3, y + size * 0.6, t * 2, style);
}

/** The three-cornered front over a porch or a tower, facing along `axis`. */
function pediment(kit: Kit, x: number, z: number, axis: 'x' | 'z', half: number, depth: number, y: number, rise: number, face: Style, roof: Style): void {
  const p = (along: number, up: number, out: number) => (axis === 'x' ? at(x + along, y + up, z + out) : at(x + out, y + up, z + along)), put = (pts: ReturnType<typeof p>[], style: Style): void => kit.m.face(axis === 'x' ? pts : pts.reverse(), style);
  put([p(-half, 0, depth), p(half, 0, depth), p(0, rise, depth)], face);
  put([p(half, 0, -depth), p(-half, 0, -depth), p(0, rise, -depth)], face);
  put([p(half + 0.15, -0.05, depth + 0.15), p(half + 0.15, -0.05, -depth - 0.15), p(0, rise + 0.1, -depth - 0.15), p(0, rise + 0.1, depth + 0.15)], roof);
  put([p(-half - 0.15, -0.05, -depth - 0.15), p(-half - 0.15, -0.05, depth + 0.15), p(0, rise + 0.1, depth + 0.15), p(0, rise + 0.1, -depth - 0.15)], roof);
}

/** Columns and a pediment in front of a doorway. The middle is always clear. */
function porch(kit: Kit, x: number, z: number, axis: 'x' | 'z', out: number, h: number, wall: Style, roof: Style): void {
  const half = 2.7, deep = 1.5, flip = axis === 'x' ? [0, out] as const : [out, 0] as const, cx = x + flip[0] * deep, cz = z + flip[1] * deep;
  for (const s of [-2.4, -1.65, 1.65, 2.4]) {
    const c = axis === 'x' ? at(x + s, FLOOR, z + out * (deep * 2 - 0.3)) : at(x + out * (deep * 2 - 0.3), FLOOR, z + s);
    kit.m.cylinder(c, 0.28, 0.23, h, 8, wall);
    kit.physics.addCylinder({ ...c, y: FLOOR + h / 2 }, h / 2, 0.28, { occluderId: wall.id });
  }
  const r = axis === 'x' ? around(cx, cz, half, deep) : around(cx, cz, deep, half);
  kit.boxAt(...r, FLOOR + h, 0.5, wall);
  kit.solid(...r, FLOOR + h, FLOOR + h + 0.5, wall.id);
  pediment(kit, cx, cz, axis, half, deep, FLOOR + h + 0.5, 1.1, wall, roof);
}

export const CHURCHES: Record<string, Landmark> = {
  /** Skinner's church at Kashmere Gate: a cross in plan, yellow and white, porches on every side, and a big dome over the middle. */
  stJames: {
    size: [22, 20],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e6cf94', '#cfc8a8');
      const h = 4.6, r = 5.2;
      for (const b of [around(x, z, 8.9, 3.6), around(x, z, 3.6, 8.9), around(x, z, 5.6, 5.6)]) plinth(kit, b, '#e9dcc0', 0);
      const yellow = manySided(kit, x, z, r, 8, FLOOR, h, '#f0cf78', '#fbf4e0', '#8f7a6a'), white: Style = { ...yellow, color: '#fbf4e0' }, lead: Style = { ...yellow, color: '#8fa0a4', surface: 'plain' }, y = FLOOR + h + 0.2;
      for (const s of [-1, 1]) {
        porch(kit, x, z + s * 4.8, 'x', s, 3.7, white, { ...yellow, color: '#d8b45e' });
        porch(kit, x + s * 4.8, z, 'z', s, 3.7, white, { ...yellow, color: '#d8b45e' });
      }
      // A drum with round-headed windows, then the dome in eight ribs, a copper ball and a cross.
      lathe(kit, x, y, z, [[4.1, 0], [4.1, 2.2], [4.4, 2.2], [4.4, 2.5], [3.8, 2.5]], 16, [yellow, yellow, white, yellow]);
      for (let i = 0; i < 8; i++) {
        const a = ((i * 2 + 0.5) / 16) * Math.PI * 2;
        kit.m.box(at(x + Math.sin(a) * 4.05, y + 0.5, z + Math.cos(a) * 4.05), 0.8, 1.3, 0.14, { ...yellow, color: SHADOW, rotY: a });
      }
      round(kit, x, y + 2.5, z, 3.9, lead, { stripe: '#a9b8b8', sides: 16, tall: 0.92 });
      lathe(kit, x, y + 6, z, [[0.7, 0], [0.7, 0.6], [0.25, 0.9], [0.45, 1.2], [0.2, 1.6]], 8, [{ ...white, color: '#c98a4a' }]);
      cross(kit, x, y + 7.5, z, 1.3, { ...white, color: GOLD, surface: 'plain' });
      for (const dx of [-1, 1]) bench(kit, x + dx * 2.9, z + 2.1, 2, FLOOR);
      for (const dx of [-1, 1]) bench(kit, x + dx * 2.9, z - 2.1, 2, FLOOR);
      altar(kit, x - 3.9, z);
    },
  },

  /** Italian, in red brick and cream: a long nave, a rounded porch, and two tall towers with a pediment on all four sides. */
  sacredHeart: {
    size: [26, 22],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#c9785f', '#d6c4b0');
      const r = around(x - 1, z, 9, 5.4), h = 5;
      plinth(kit, r, '#e0cdb4');
      const brick = { ...hall(kit, r, FLOOR, h, '#b0523f', { trim: '#f3e6cc', floor: '#8f7a6a' }), surface: 'brick' } as Style, cream: Style = { ...brick, color: '#f6ead2', surface: 'plaster' }, tile: Style = { ...brick, color: '#a8483a', surface: 'tiles' }, y = FLOOR + h + 0.3;
      kit.m.gable(r[0], r[1], r[2] - 2.6, r[3], y, 2.8, 0.3, tile, brick);
      // The front: cream pillars, an arch, and the cross between the towers.
      const f = r[2];
      kit.boxAt(f - 2.6, z - 2.5, f, z + 2.5, y, 3, cream);
      kit.boxAt(f, z - 0.75, f + 0.08, z + 0.75, y + 0.5, 1.7, { ...brick, color: '#4f6f8a', surface: 'glass' });
      pediment(kit, f - 1.3, z, 'z', 2.6, 1.35, y + 3, 1.4, cream, tile);
      cross(kit, f - 1.3, y + 4.4, z, 1.5, cream);
      for (const s of [-1, 1]) {
        const tz = z + s * 4.3, b = around(f - 1.3, tz, 1.8, 1.8);
        kit.boxAt(...b, y, 4.4, brick);
        for (const [cx, cz] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]] as const) kit.boxAt(...around(cx, cz, 0.22, 0.22), y, 4.4, cream);
        for (const up of [1, 2.9]) {
          kit.boxAt(f - 1.3 - 0.45, b[3], f - 1.3 + 0.45, b[3] + 0.06, y + up, 1.1, { ...brick, color: SHADOW, seen: true });
          kit.boxAt(b[2], tz - 0.45, b[2] + 0.06, tz + 0.45, y + up, 1.1, { ...brick, color: SHADOW, seen: true });
        }
        kit.boxAt(...inset(b, -0.3), y + 4.4, 0.35, cream);
        // An open belfry: columns, a pediment on each side, and a small dome.
        for (const [cx, cz] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]] as const) kit.boxAt(...around(cx, cz, 0.28, 0.28), y + 4.75, 2, cream);
        kit.boxAt(...inset(b, 0.7), y + 4.75, 2, { ...brick, color: '#7a3a34' });
        kit.boxAt(...inset(b, -0.3), y + 6.75, 0.3, cream);
        pediment(kit, f - 1.3, tz, 'x', 1.9, 1.95, y + 7.05, 0.9, cream, cream);
        pediment(kit, f - 1.3, tz, 'z', 1.9, 1.95, y + 7.05, 0.9, cream, cream);
        lathe(kit, f - 1.3, y + 7.3, tz, [[1.25, 0], [1.25, 1]], 10, [cream]);
        round(kit, f - 1.3, y + 8.3, tz, 1.35, brick, { sides: 12 });
        cross(kit, f - 1.3, y + 9.6, tz, 1, cream);
      }
      // The porch, with a clear way in.
      porch(kit, f, z, 'z', 1, 3.9, cream, tile);
      kit.boxAt(f, z - 2.7, f + 3.2, z + 2.7, 0, FLOOR, { color: '#e0cdb4', id: kit.newId(), outline: true, surface: 'kerb' });
      kit.solid(f, z - 2.7, f + 3.2, z + 2.7, 0, FLOOR);
      for (const dz of [-3.3, -2, 2, 3.3]) for (const dx of [-4.4, 3.4]) bench(kit, x + dx, z + dz, 4, FLOOR);
      altar(kit, r[0] + 1.3, z);
    },
  },

  /** The Viceroy's church: plain blocks of pale Dholpur stone that step up, with no spire, to a drum and a shallow dome. */
  redemption: {
    size: [22, 20],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#dcc4a0', '#d3c8b0');
      const r = around(x, z, 7.8, 5.6), h = 4.4;
      plinth(kit, r, '#e9d8bc');
      const stone = hall(kit, r, FLOOR, h, '#ecd6ae', { trim: '#c9735a', roof: '#e0caa4', floor: '#9a8a78', bay: 4.4 }), y = FLOOR + h + 0.3, red: Style = { ...stone, color: '#c9735a' };
      // A high nave one way, a lower one across it.
      const y2 = storey(kit, around(x, z, 6.6, 2.9), y, 2.2, stone, { trim: '#f3e6cc', gap: 2.2 });
      storey(kit, around(x, z, 2.9, 4.8), y, 1.8, stone, { trim: '#f3e6cc', gap: 2.4 });
      kit.boxAt(...around(x, z, 3.1, 3.1), y2, 1.2, stone);
      kit.boxAt(...around(x, z, 3.25, 3.25), y2 + 1.2, 0.2, red);
      lathe(kit, x, y2 + 1.4, z, [[2.7, 0], [2.7, 1.5], [3, 1.5], [3, 1.75], [2.5, 1.75]], 8, [stone], 0, 0.5);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, k = 2.7 * Math.cos(Math.PI / 8);
        kit.m.box(at(x + Math.sin(a) * k, y2 + 1.7, z + Math.cos(a) * k), 0.7, 0.9, 0.12, { ...stone, color: SHADOW, rotY: a });
      }
      round(kit, x, y2 + 3.15, z, 2.5, stone, { sides: 16, tall: 0.62 });
      // A little lantern on top, like the candle on a cake.
      lathe(kit, x, y2 + 4.6, z, [[0.75, 0], [0.75, 1], [0.95, 1], [0.95, 1.15], [0.5, 1.5], [0.1, 1.9]], 8, [stone, red]);
      cross(kit, x, y2 + 6.4, z, 0.9, { ...stone, color: GOLD, surface: 'plain' });
      for (const [cx, cz] of [[r[2] - 0.8, r[3] - 0.8], [r[2] - 0.8, r[1] + 0.8], [r[0] + 0.8, r[3] - 0.8], [r[0] + 0.8, r[1] + 0.8]] as const) {
        kit.boxAt(...around(cx, cz, 0.8, 0.8), y, 1.1, stone);
        lathe(kit, cx, y + 1.1, cz, [[0.9, 0], [0.5, 0.35], [0.05, 0.6]], 8, [red]);
      }
      for (const dz of [-3.3, -2, 2, 3.3]) for (const dx of [-3.4, 3.4]) bench(kit, x + dx, z + dz, 3.4, FLOOR);
      altar(kit, r[0] + 1.2, z);
    },
  },
};
