import type { Kit } from '../Kit';
import type { Landmark } from './Landmarks';
import { at, bench, dome, GOLD, hall, kiosk, MARBLE, precinct, SAND, sanctum, type Style } from './Shapes';

const FLOOR = 0.28, MARIGOLD = '#f08a2c';

/** The low floor a hall stands on: one step up from the court, all the way round. */
function plinth(kit: Kit, [x0, z0, x1, z1]: readonly [number, number, number, number], color: string): void {
  kit.boxAt(x0 - 1.1, z0 - 1.1, x1 + 1.1, z1 + 1.1, 0, FLOOR, { color, surface: 'kerb', id: kit.newId(), outline: true, top: { color, surface: 'paving' } });
  kit.solid(x0 - 1.1, z0 - 1.1, x1 + 1.1, z1 + 1.1, 0, FLOOR);
}

/** A three-cornered flag on a tall pole. */
function flag(kit: Kit, x: number, z: number, high: number, pole: string, cloth: string): void {
  const id = kit.newId();
  kit.m.cylinder(at(x, 0, z), 0.7, 0.6, 0.5, 8, { color: MARBLE, id, outline: true });
  kit.m.cylinder(at(x, 0.5, z), 0.16, 0.11, high, 6, { color: pole, id, outline: true });
  kit.m.cylinder(at(x, high + 0.5, z), 0.22, 0.02, 0.7, 6, { color: GOLD, id });
  const a = at(x + 0.1, high + 0.3, z + 0.02), b = at(x + 0.1, high - 1.5, z + 0.02), c = at(x + 2.6, high - 0.6, z + 0.02);
  kit.m.face([b, c, a], { color: cloth, id, outline: true });
  kit.m.face([a, c, b], { color: cloth, id, outline: true });
  kit.physics.addCylinder(at(x, 1.5, z), 1.5, 0.6);
}

/** A tower that curves in as it rises, with a pennant, as over the inner room of a northern temple. */
function spire(kit: Kit, x: number, z: number, y: number, half: number, high: number, style: Style): void {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const w = half * Math.cos((i / n) * 1.25), step = high / n;
    kit.boxAt(x - w, z - w, x + w, z + w, y + i * step, step * 0.78, style);
    kit.boxAt(x - w - 0.1, z - w - 0.1, x + w + 0.1, z + w + 0.1, y + i * step + step * 0.78, step * 0.22, style);
    // A raised rib up the middle of each face.
    kit.boxAt(x - w * 0.3, z - w - 0.16, x + w * 0.3, z + w + 0.16, y + i * step, step, style);
    kit.boxAt(x - w - 0.16, z - w * 0.3, x + w + 0.16, z + w * 0.3, y + i * step, step, style);
  }
  kit.m.cylinder(at(x, y + high, z), half * 0.42, half * 0.42, half * 0.22, 10, style);
  kit.m.cylinder(at(x, y + high + half * 0.22, z), half * 0.24, 0.03, half * 0.6, 8, { color: GOLD, id: style.id });
}

/** Places of worship. People can walk into all of them, and each is marked holy in the town's data. */
export const SHRINES: Record<string, Landmark> = {
  /** White marble under gold domes, with the saffron flag of the Sikhs beside it. A wide one has its pool to the east. */
  gurdwara: {
    size: [30, 24],
    draw(kit, { at: [x, z], color = MARBLE, pool }, { min: [x0, z0], max: [x1, z1] }, limit) {
      const cx = pool ? x0 + 15 : x, w = Math.min(9, (pool ? 30 : x1 - x0) / 2 - 5), d = Math.min(8, (z1 - z0) / 2 - 4), h = 4.6;
      precinct(kit, x0, z0, x1, z1, cx, z, '#efe7d2', '#e9e4d6');
      const r = [cx - w, z - d, cx + w, z + d] as const;
      plinth(kit, r, '#f3eee0');
      const white = hall(kit, r, FLOOR, h, color, { trim: GOLD, roof: '#e6dfcc', floor: '#3f5f9a' }), gold: Style = { ...white, color: GOLD, surface: 'plain' }, top = FLOOR + h + 0.3, size = Math.min(d * 0.5, Math.max(2.4, (limit - top) * 0.85));
      // An upper storey, and the great dome over it.
      kit.boxAt(cx - size * 1.15, z - size * 1.15, cx + size * 1.15, z + size * 1.15, top, 1.5, white);
      kit.m.cylinder(at(cx, top + 1.5, z), size * 0.96, size * 0.96, 0.5, 12, white);
      dome(kit, cx, top + 2, z, size, gold, 1.15);
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) kiosk(kit, cx + dx * (w - 1.1), top, z + dz * (d - 1.1), 1, white, gold);
      // The Guru Granth Sahib rests under a canopy, on cushions beneath an embroidered cloth. A low rail keeps a respectful distance.
      const px = cx - w + 3, id = kit.newId(), brass: Style = { color: GOLD, id, outline: true };
      kit.boxAt(px - 1.2, z - 1.3, px + 1.2, z + 1.3, FLOOR, 0.45, { color: MARBLE, id, outline: true });
      kit.boxAt(px - 0.6, z - 0.75, px + 0.6, z + 0.75, FLOOR + 0.45, 0.4, { color: '#2f5f9a', id, outline: true, top: { color: MARIGOLD } });
      for (const dx of [-1, 1]) for (const dz of [-1, 1]) kit.boxAt(px + dx * 1.05 - 0.06, z + dz * 1.15 - 0.06, px + dx * 1.05 + 0.06, z + dz * 1.15 + 0.06, FLOOR + 0.45, 1.9, brass);
      kit.boxAt(px - 1.25, z - 1.35, px + 1.25, z + 1.35, FLOOR + 2.35, 0.25, { color: '#c9503c', id, outline: true, top: { color: MARIGOLD } });
      dome(kit, px, FLOOR + 2.6, z, 0.7, brass, 1, null);
      kit.solid(px - 1.5, z - 1.6, px + 1.5, z + 1.6, FLOOR, FLOOR + 2.4);
      kit.lamps.push({ position: at(px + 1.6, 2.4, z), radius: 5, color: '#ffd79a', from: 0 });
      flag(kit, cx + w + 2.6, z + d + 1.4, Math.min(13, Math.max(8, limit)), '#f0a03c', MARIGOLD);
      if (!pool) return;
      // The pool, with a marble walk all round it and a kerb to stop anyone stepping in by mistake.
      const q = [x0 + 31, z0 + 5, x1 - 4, z1 - 5] as const, kerb: Style = { color: MARBLE, id: kit.newId(), outline: true, surface: 'kerb' };
      kit.m.slab(...q, 0.08, { color: '#3f9fb5', surface: 'water' });
      for (const s of [[q[0] - 0.4, q[1] - 0.4, q[2] + 0.4, q[1]], [q[0] - 0.4, q[3], q[2] + 0.4, q[3] + 0.4], [q[0] - 0.4, q[1], q[0], q[3]], [q[2], q[1], q[2] + 0.4, q[3]]] as const) kit.boxAt(...s, 0, 0.4, kerb);
      kit.solid(q[0] - 0.4, q[1] - 0.4, q[2] + 0.4, q[3] + 0.4, 0, 1.4);
    },
  },

  /** A pillared hall with its towers over the inner room at the back. */
  mandir: {
    size: [26, 22],
    draw(kit, { at: [x, z], color = '#d9714e', towers = 3 }, { min: [x0, z0], max: [x1, z1] }, limit) {
      precinct(kit, x0, z0, x1, z1, x, z, '#e0b48a', '#d9c6a8');
      const w = Math.min(9, (x1 - x0) / 2 - 3.5), d = Math.min(7, (z1 - z0) / 2 - 3), h = 4.2, r = [x - w, z - d, x + w, z + d] as const;
      plinth(kit, r, '#e6d5b8');
      const stone = hall(kit, r, FLOOR, h, color, { trim: '#f0d9a8', floor: '#c9785f' }), top = FLOOR + h + 0.3, high = Math.min(9.5, Math.max(3.5, limit - top));
      spire(kit, x - w + 2.6, z, top, Math.min(2.5, d * 0.5), high, stone);
      if (towers > 1) for (const s of [-1, 1]) spire(kit, x - w + 2.2, z + s * (d - 1.6), top, 1.35, high * 0.55, stone);
      dome(kit, x + w * 0.4, top, z, Math.min(2.4, d * 0.42), stone, 0.8);
      sanctum(kit, x - w + 2.6, z, FLOOR, '#f0d9a8');
      // The bell everyone rings on the way in.
      const id = kit.newId();
      kit.m.cylinder(at(x + w - 1.6, 2.5, z + 1.2), 0.3, 0.16, 0.42, 8, { color: '#c98a3a', id, outline: true });
      kit.m.cylinder(at(x + w - 1.6, 2.9, z + 1.2), 0.03, 0.03, h - 2.7, 4, { color: '#5b4438', id });
      flag(kit, x + w + 1.9, z + d + 1.2, Math.min(9, Math.max(6, limit)), '#c9a27a', '#e8622e');
    },
  },

  /** In the style of the south: grey granite, and a stepped tower crowded with carving. */
  southMandir: {
    size: [28, 26],
    draw(kit, { at: [x, z], color = '#a9a69c' }, { min: [x0, z0], max: [x1, z1] }, limit) {
      precinct(kit, x0, z0, x1, z1, x, z, '#c96a4a', '#c4bda8');
      const r = [x - 8, z - 6.5, x + 8, z + 6.5] as const, h = 4;
      plinth(kit, r, '#b9b4a6');
      const stone = hall(kit, r, FLOOR, h, color, { trim: '#c9c4b4', floor: '#8f6a5a' }), top = FLOOR + h + 0.3, tiers = 5, step = Math.min(8, Math.max(3, limit - top)) / tiers;
      for (let i = 0; i < tiers; i++) {
        const half = 3.2 - i * 0.5;
        kit.boxAt(x - 4.5 - half, z - half, x - 4.5 + half, z + half, top + i * step, step * 0.7, { ...stone, color: i % 2 ? '#b9b4a6' : color });
        kit.boxAt(x - 4.5 - half - 0.15, z - half - 0.15, x - 4.5 + half + 0.15, z + half + 0.15, top + (i + 0.7) * step, step * 0.3, { ...stone, color: '#d0cab8' });
        for (let k = -1; k <= 1; k++) {
          kit.boxAt(x - 4.5 + k * half * 0.6 - 0.2, z + half, x - 4.5 + k * half * 0.6 + 0.2, z + half + 0.12, top + i * step, step * 0.6, { ...stone, color: '#7d7a78' });
          kit.boxAt(x - 4.5 + half, z + k * half * 0.6 - 0.2, x - 4.5 + half + 0.12, z + k * half * 0.6 + 0.2, top + i * step, step * 0.6, { ...stone, color: '#7d7a78' });
        }
      }
      dome(kit, x - 4.5, top + tiers * step, z, 1, { ...stone, color: '#d0cab8' }, 0.9);
      sanctum(kit, x - 5.2, z, FLOOR, '#c9c4b4');
      flag(kit, x + 10, z + 8, Math.min(9, Math.max(6, limit)), GOLD, '#e8622e');
    },
  },

  /** A court with a prayer hall on its west side, one dome and two minarets. */
  masjid: {
    size: [26, 22],
    draw(kit, { at: [x, z], color = '#b5533e', trim = MARBLE }, { min: [x0, z0], max: [x1, z1] }, limit) {
      precinct(kit, x0, z0, x1, z1, x, z, color, '#d0a890');
      const d = (z1 - z0) / 2 - 3, r = [x - 7, z - d, x + 3, z + d] as const, h = 4.2;
      plinth(kit, r, '#dcc8ae');
      const stone = hall(kit, r, FLOOR, h, color, { trim, floor: '#3f7a5f' }), white: Style = { ...stone, color: trim }, top = FLOOR + h + 0.3, size = Math.min(3, Math.max(1.8, (limit - top) * 0.6));
      kit.m.cylinder(at(x - 2, top, z), size * 0.95, size * 0.95, 0.6, 12, white);
      dome(kit, x - 2, top + 0.6, z, size, white, 1.2);
      // Rows of prayer carpets, and the niche that shows the way.
      for (let i = 0; i < 3; i++) kit.m.slab(x - 5.6 + i * 2.6, z - d + 1, x - 4 + i * 2.6, z + d - 1, FLOOR + 0.06, { color: i % 2 ? '#8f3f4a' : '#a8524a', surface: 'plain' });
      kit.boxAt(x - 6.45, z - 0.9, x - 6.2, z + 0.9, FLOOR, 2.3, { color: trim, id: stone.id, outline: true });
      for (const s of [-1, 1]) {
        const mz = z + s * (d + 0.9), high = Math.min(9, Math.max(6, limit));
        kit.m.cylinder(at(x + 3.4, 0, mz), 0.6, 0.45, high, 8, stone);
        kiosk(kit, x + 3.4, high, mz, 0.5, stone, white);
        kit.physics.addCylinder(at(x + 3.4, high / 2, mz), high / 2, 0.62, { occluderId: stone.id });
      }
    },
  },

  /** A nave with benches, a pitched roof, and a tower at the east end. */
  church: {
    size: [26, 20],
    draw(kit, { at: [x, z], color = '#e6d3a8' }, { min: [x0, z0], max: [x1, z1] }, limit) {
      precinct(kit, x0, z0, x1, z1, x, z, '#c9b48a', '#c4bda8');
      const w = Math.min(8, (x1 - x0) / 2 - 3.5), d = Math.min(5, (z1 - z0) / 2 - 3), r = [x - w, z - d, x + w, z + d] as const, h = 4.4;
      plinth(kit, r, '#d6cab0');
      const stone = hall(kit, r, FLOOR, h, color, { trim: '#f0e6cc', floor: '#7d6a5a' }), top = FLOOR + h + 0.3, rise = Math.min(3, Math.max(1.2, limit - top)), tile = { color: '#9c5a44', surface: 'tiles', id: stone.id, outline: true } as const;
      const a = [at(x - w - 0.3, top, z + d + 0.3), at(x + w + 0.3, top, z + d + 0.3), at(x + w + 0.3, top + rise, z), at(x - w - 0.3, top + rise, z)], b = [at(x + w + 0.3, top, z - d - 0.3), at(x - w - 0.3, top, z - d - 0.3), at(x - w - 0.3, top + rise, z), at(x + w + 0.3, top + rise, z)];
      kit.m.face(a, tile);
      kit.m.face(b, tile);
      kit.m.face([at(x + w + 0.3, top, z + d + 0.3), at(x + w + 0.3, top, z - d - 0.3), at(x + w + 0.3, top + rise, z)], stone);
      const tall = Math.min(5, Math.max(2, limit - top)), tx = x - w + 1.8;
      kit.boxAt(tx - 1.6, z - 1.6, tx + 1.6, z + 1.6, top, tall, stone);
      kit.m.cylinder(at(tx, top + tall, z), 1.7, 0.05, 2.6, 4, tile);
      kit.boxAt(tx - 0.08, z - 0.08, tx + 0.08, z + 0.08, top + tall + 2.5, 1.3, { color: '#f6f2e6', id: stone.id });
      kit.boxAt(tx - 0.08, z - 0.4, tx + 0.08, z + 0.4, top + tall + 3.2, 0.16, { color: '#f6f2e6', id: stone.id });
      // Benches on both sides of a clear way across, facing a plain table at the west end.
      for (const dz of [-3, -1.9, 1.9, 3]) for (const dx of [-3.1, 3.4]) bench(kit, x + dx, z + dz, 3.4, FLOOR);
      kit.boxAt(x - w + 1.2, z - 1, x - w + 2, z + 1, FLOOR, 0.9, { color: MARBLE, id: kit.newId(), outline: true, top: { color: SAND } });
      kit.solid(x - w + 1.2, z - 1, x - w + 2, z + 1, FLOOR, FLOOR + 0.9);
      kit.boxAt(x - w + 1.5, z - 0.05, x - w + 1.6, z + 0.05, FLOOR + 0.9, 0.9, { color: GOLD, id: kit.newId() });
      kit.boxAt(x - w + 1.5, z - 0.3, x - w + 1.6, z + 0.3, FLOOR + 1.4, 0.1, { color: GOLD, id: kit.newId() });
    },
  },
};
