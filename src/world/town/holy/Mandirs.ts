import type { Kit } from '../../Kit';
import type { Landmark } from '../Landmarks';
import { at, GOLD, hall, precinct, sanctum, stairs, type Style } from '../Shapes';
import { around, chhatri, crest, flag, FLOOR, gopuram, inset, lathe, manySided, onion, pennant, plinth, portal, round, SAFFRON, shikhara, storey, type Box } from './Parts';

const corners = ([x0, z0, x1, z1]: Box): [number, number][] => [[x0, z0], [x1, z0], [x0, z1], [x1, z1]];

/** The bell everyone rings on the way in. */
function bell(kit: Kit, x: number, z: number, y: number, h: number): void {
  const id = kit.newId();
  kit.m.cylinder(at(x, y + 2.2, z), 0.3, 0.16, 0.42, 8, { color: '#c98a3a', id, outline: true });
  kit.m.cylinder(at(x, y + 2.6, z), 0.03, 0.03, h - 2.7, 4, { color: '#5b4438', id });
}

/** The mandirs of Delhi, from a lane in the old city to the hill at Malai. */
export const MANDIRS: Record<string, Landmark> = {
  /** Eight hundred years of Shiva worship in Chandni Chowk: slim white marble towers, close together. */
  gauriShankar: {
    size: [15, 15],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#efe3cc', '#dfd6c4');
      const r = around(x, z, 4.6, 4.8), h = 3.9;
      plinth(kit, r, '#f3ead8', 0.9);
      const white = hall(kit, r, FLOOR, h, '#f6efe0', { trim: '#d98a4a', roof: '#eadfca', floor: '#8f9a9a' }), y = FLOOR + h + 0.3;
      shikhara(kit, x - 0.6, z, y, 1.5, 6.4, white, { rib: '#ffffff', band: '#e6d8c0', layers: 9 });
      for (const s of [-1, 1]) shikhara(kit, x - 0.9, z + s * 3, y, 1.05, 4.4, white, { rib: '#ffffff', band: '#e6d8c0' });
      shikhara(kit, x + 2.8, z, y, 0.9, 3.2, white, { rib: '#ffffff', band: '#e6d8c0', layers: 6 });
      crest(kit, r, y, 0.5, { ...white, color: '#d98a4a' });
      pennant(kit, x - 0.5, y + 7.6, z, 1.3, SAFFRON, white.id);
      sanctum(kit, x - 2.6, z, FLOOR, '#f0e4cc');
      bell(kit, x + 3.2, z + 1.1, FLOOR, h);
    },
  },

  /** The red temple facing the Red Fort: three tall sandstone towers, and the pillar of honour in its forecourt. */
  lalMandir: {
    size: [17, 15],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#b04a38', '#cfa088');
      const r = around(x - 0.8, z, 5, 4.9), h = 3.9;
      plinth(kit, r, '#c97a62', 0.9);
      const red = hall(kit, r, FLOOR, h, '#b8402f', { trim: '#e0b08a', roof: '#a04436', floor: '#f0e6d2' }), y = FLOOR + h + 0.3, look = { rib: '#c9523c', band: '#8f2f26' };
      shikhara(kit, x - 0.6, z, y, 1.75, 7.6, red, { ...look, layers: 10 });
      for (const s of [-1, 1]) shikhara(kit, x - 0.6, z + s * 3.25, y, 1.3, 5.8, red, look);
      portal(kit, 'z', z, r[2], FLOOR, 5.6, red, '#e0b08a', 0.5);
      for (const s of [-1, 1]) chhatri(kit, x + 3.2, y, z + s * 3.8, 0.65, red, red);
      // The manastambha, carved on all sides, with a little shrine on top.
      const px = x + 6.7, pz = z + 5, id = kit.newId(), stone: Style = { color: '#d98a6a', id, outline: true, surface: 'plaster' };
      for (const [w, y0, up] of [[0.75, 0, 0.5], [0.55, 0.5, 0.5]] as const) kit.boxAt(...around(px, pz, w, w), y0, up, stone);
      kit.m.cylinder(at(px, 1, pz), 0.34, 0.26, 5.6, 8, stone);
      for (const up of [2.6, 4.4]) kit.m.cylinder(at(px, up, pz), 0.42, 0.42, 0.2, 8, { ...stone, color: '#f0d9b8' });
      chhatri(kit, px, 6.6, pz, 0.55, stone, stone);
      kit.solid(...around(px, pz, 0.75, 0.75), 0, 3);
      sanctum(kit, x - 3.8, z, FLOOR, '#e9c49a');
    },
  },

  /** By Connaught Place: one very tall tower, cream with orange ribs, and a crescent moon on the tip, which no other has. */
  hanumanMandir: {
    size: [16, 16],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e9843a', '#e0c8a4');
      const r = around(x, z, 5, 4.8), h = 4;
      plinth(kit, r, '#f0d8b0', 0.9);
      const wall = hall(kit, r, FLOOR, h, '#ef8a3c', { trim: '#fff0d0', roof: '#f0c890', floor: '#f3ead8' }), y = FLOOR + h + 0.3, cream: Style = { ...wall, color: '#fbeed2' };
      kit.boxAt(...around(x - 1, z, 2.6, 2.6), y, 1.2, wall);
      shikhara(kit, x - 1, z, y + 1.2, 2.1, 10.4, cream, { rib: '#ef8a3c', band: '#f6c98a', layers: 12, curve: 0.74, finial: false });
      for (const [cx, cz] of corners(around(x - 1, z, 2.3, 2.3))) shikhara(kit, cx, cz, y + 1.2, 0.6, 3, cream, { rib: '#ef8a3c', layers: 4 });
      // The moon is a ring with a bite out of it, turned to face the street.
      const my = y + 12.6, n = 12, moon = (i: number, inner: boolean) => {
        const a = (-0.78 + (1.56 * i) / n) * Math.PI, k = inner ? 0.68 : 0.9;
        return [Math.sin(a) * k * 0.95, -Math.cos(a) * k + (inner ? 0.24 : 0)] as const;
      };
      kit.m.cylinder(at(x - 1, y + 10.9, z), 0.12, 0.08, 0.9, 6, { ...wall, color: GOLD });
      for (let i = 0; i < n; i++) {
        const quad = [moon(i, false), moon(i + 1, false), moon(i + 1, true), moon(i, true)].map(([u, v]) => at(x - 1 + u * 0.71, my + v, z - u * 0.71));
        kit.m.face(quad, { ...wall, color: GOLD, surface: 'plain' });
        kit.m.face([...quad].reverse(), { ...wall, color: GOLD, surface: 'plain' });
      }
      round(kit, x + 3, y, z, 1.5, wall, { stripe: '#fbeed2', sides: 12 });
      sanctum(kit, x - 2.9, z, FLOOR, '#f6c98a');
      bell(kit, x + 3.6, z + 1.1, FLOOR, h);
      flag(kit, x + 6.6, z + 6.4, 9, '#c9a27a', SAFFRON);
    },
  },

  /** Laxminarayan Temple: terraces of red and cream, and three great curving towers, the middle one tallest. */
  birlaMandir: {
    size: [34, 28],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#a8483a', '#dcc8a8');
      const r = around(x, z, 11, 9), h = 4;
      plinth(kit, r, '#f0dcb0', 1.6);
      const cream = hall(kit, r, FLOOR, h, '#f0d490', { trim: '#a83f32', roof: '#e0b890', floor: '#f6efe0' }), red: Style = { ...cream, color: '#b04a38' }, y = FLOOR + h + 0.3;
      const y2 = storey(kit, [x - 9.5, z - 7.6, x + 5, z + 7.6], y, 2.8, cream, { trim: '#a83f32', dark: '#8f3f34', gap: 2, roof: '#e6c49a' });
      const look = { rib: '#b04a38', band: '#a83f32' };
      shikhara(kit, x - 4, z, y2, 3, 13, cream, { ...look, layers: 13, cluster: true });
      for (const s of [-1, 1]) shikhara(kit, x - 4, z + s * 5.4, y2, 1.9, 8.2, cream, { ...look, layers: 9 });
      // Pavilions along the edge of each terrace.
      for (const [cx, cz] of [[x + 9.6, z + 7.6], [x + 9.6, z - 7.6], [x + 9.6, z + 2.8], [x + 9.6, z - 2.8], [x + 4, z + 7.6], [x - 3, z + 8], [x - 9.6, z + 8]] as const) chhatri(kit, cx, y, cz, 0.95, cream, red, { stripe: '#f0d490' });
      for (const s of [-1, 1]) chhatri(kit, x + 3.8, y2, z + s * 6.4, 0.9, cream, red, { stripe: '#f0d490' });
      portal(kit, 'z', z, r[2], FLOOR, 6.2, red, '#f6efe0', 0.8);
      sanctum(kit, x - 8, z, FLOOR, '#f0d9a8');
      bell(kit, x + 9, z + 1.2, FLOOR, h);
      flag(kit, x + 14.4, z + 10.6, 12, '#c9a27a', SAFFRON);
    },
  },

  /** The place of the flags: modern pale marble opening like a lotus round its tower, with red pennants all over. */
  jhandewalan: {
    size: [24, 22],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e9b49a', '#e0d0c0');
      const r = around(x, z, 7.8, 7), h = 4.2;
      plinth(kit, r, '#f3e2d2');
      const pale = hall(kit, r, FLOOR, h, '#f6dcc8', { trim: '#c9404a', roof: '#f0ddcc', floor: '#a8324a' }), y = FLOOR + h + 0.3, leaf: Style = { ...pale, color: '#f2a89a' }, leaf2: Style = { ...pale, color: '#fbd8cc' };
      // Two rings of petals.
      for (const [n, foot, out, high, turn] of [[12, 3.6, 5.4, 2.4, 0], [10, 2.6, 3.7, 3.8, 0.5]] as const) for (let i = 0; i < n; i++) {
        const a = ((i + turn) / n) * Math.PI * 2, w = (Math.PI / n) * 1.05, p = (k: number, off: number, up: number) => at(x + Math.sin(a + off) * k, y + up, z + Math.cos(a + off) * k), tip = p(out, 0, high);
        kit.m.face([p(foot, -w, 0), p(foot, 0, 0), p((foot + out) / 2 + 0.3, 0, high * 0.5), p((foot + out) / 2, -w * 0.9, high * 0.55)], leaf);
        kit.m.face([p(foot, 0, 0), p(foot, w, 0), p((foot + out) / 2, w * 0.9, high * 0.55), p((foot + out) / 2 + 0.3, 0, high * 0.5)], leaf2);
        kit.m.face([p((foot + out) / 2, -w * 0.9, high * 0.55), p((foot + out) / 2 + 0.3, 0, high * 0.5), tip], leaf);
        kit.m.face([p((foot + out) / 2 + 0.3, 0, high * 0.5), p((foot + out) / 2, w * 0.9, high * 0.55), tip], leaf2);
        kit.m.face([p((foot + out) / 2, w * 0.9, high * 0.55), p((foot + out) / 2, -w * 0.9, high * 0.55), tip], leaf);
        kit.m.face([p(foot, w, 0), p(foot, -w, 0), p((foot + out) / 2, -w * 0.9, high * 0.55), p((foot + out) / 2, w * 0.9, high * 0.55)], leaf);
      }
      lathe(kit, x, y, z, [[2.4, 0], [2.3, 2.6], [1.9, 5], [1.2, 6.8], [0.5, 7.8]], 12, [pale, { ...pale, color: '#fff2e6' }], 0.08);
      onion(kit, x, y + 7.6, z, 0.7, { ...pale, color: GOLD }, { sides: 8 });
      pennant(kit, x + 0.1, y + 9.8, z, 1.8, '#d8323c', pale.id);
      for (const [cx, cz] of [...corners(inset(r, 0.5)), [x, r[3] - 0.5], [r[2] - 0.5, z]] as [number, number][]) {
        kit.m.cylinder(at(cx, y, cz), 0.07, 0.05, 3, 5, { ...pale, color: GOLD });
        pennant(kit, cx, y + 3, cz, 1.4, '#d8323c', pale.id);
      }
      sanctum(kit, x - 5.6, z, FLOOR, '#f6dcc8');
      bell(kit, x + 6, z + 1.2, FLOOR, h);
      flag(kit, x + 10.2, z + 9, 13, '#c9a27a', '#d8323c');
    },
  },

  /** Three clustered towers of nearly the same height, over cream galleries on the hill at East of Kailash. */
  iskcon: {
    size: [28, 24],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e0c4a4', '#dccab4');
      const r = around(x, z, 9.6, 8.2), h = 4.2;
      plinth(kit, r, '#efdcc4', 1.4);
      const cream = hall(kit, r, FLOOR, h, '#f3e2c8', { trim: '#b0604a', roof: '#e9d4b8', floor: '#c98a6a' }), y = FLOOR + h + 0.3, rust: Style = { ...cream, color: '#c0705a' };
      const y2 = storey(kit, [x - 8, z - 7, x + 3.4, z + 7], y, 2.4, cream, { trim: '#b0604a', dark: '#8f5a4a', gap: 1.6, roof: '#e9d4b8' });
      shikhara(kit, x - 2.4, z, y2, 2.1, 10, rust, { rib: '#e0a080', band: '#f3e2c8', layers: 9, cluster: true });
      for (const s of [-1, 1]) shikhara(kit, x - 2.4, z + s * 4.8, y2, 1.7, 8.6, rust, { rib: '#e0a080', band: '#f3e2c8', layers: 8, cluster: true });
      for (const dz of [-6.4, -2.2, 2.2, 6.4]) chhatri(kit, x + 7.6, y, z + dz, 1, cream, rust);
      for (const dx of [-7.6, -2.4, 3]) chhatri(kit, x + dx, y, z + 7.5, 0.55, cream, rust);
      portal(kit, 'z', z, r[2], FLOOR, 5.8, cream, '#b0604a', 0.8);
      sanctum(kit, x - 7, z, FLOOR, '#f0d9a8');
      flag(kit, x + 11.8, z + 9.4, 11, '#c9a27a', '#f0b040');
    },
  },

  /** A twelve-sided shrine, open all the way round, under a white tower that steps up in twelve sides too. */
  kalkaji: {
    size: [26, 22],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e9d9c0', '#dccfb8');
      const r = 7.7, h = 4.2, id = kit.newId(), ring = (i: number, y: number) => at(x + Math.sin(((i + 0.5) / 12) * Math.PI * 2) * (r + 1.1), y, z + Math.cos(((i + 0.5) / 12) * Math.PI * 2) * (r + 1.1));
      lathe(kit, x, 0, z, [[r + 1.1, 0], [r + 1.1, FLOOR]], 12, [{ color: '#e9dcc6', id, outline: true, surface: 'kerb' }], 0, 0.5);
      kit.m.face(Array.from({ length: 12 }, (_, i) => ring(i, FLOOR)), { color: '#e9dcc6', id, surface: 'paving' });
      kit.physics.addHull([0, FLOOR].flatMap((y) => Array.from({ length: 12 }, (_, i) => ring(i, y))));
      const white = manySided(kit, x, z, r, 12, FLOOR, h, '#f6efdf', '#d9a050', '#b5483e');
      let y = FLOOR + h + 0.2, w = 6.4;
      for (let i = 0; i < 7; i++) {
        const step = 1.5 - i * 0.06;
        lathe(kit, x, y, z, [[w, 0], [w - 0.45, step * 0.75], [w - 0.1, step * 0.75], [w - 0.1, step], [0.4, step]], 12, [white, { ...white, color: i % 2 ? '#e9dcc2' : '#fffaf0' }], 0, 0.5);
        if (i < 2) for (let k = 0; k < 12; k++) onion(kit, x + Math.sin((k / 12) * Math.PI * 2) * (w + 0.15), y, z + Math.cos((k / 12) * Math.PI * 2) * (w + 0.15), 0.42, { ...white, color: '#d9a050' }, { sides: 6, finial: null });
        y += step;
        w -= 0.9;
      }
      onion(kit, x, y, z, 0.8, { ...white, color: GOLD }, { sides: 10 });
      pennant(kit, x + 0.1, y + 2.7, z, 1.8, '#d8323c', white.id);
      sanctum(kit, x - 4.6, z, FLOOR, '#f0d9a8');
      flag(kit, x + 10.8, z + 8.8, 10, '#c9a27a', '#d8323c');
    },
  },

  /** On a rocky hill in R.K. Puram: blue-grey granite in the Chola manner, up steps from every side. */
  malaiMandir: {
    size: [28, 26],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#8f8a7e', '#c4bda8');
      const y = 1.56, hill = around(x, z, 9.4, 8.4), rock = kit.newId();
      kit.boxAt(...hill, 0, y, { color: '#8a8478', surface: 'brick', id: rock, outline: true, grounding: 0.4, top: { color: '#b9b4a6', surface: 'paving' } });
      kit.solid(...hill, 0, y);
      for (const [sx, sz, dx, dz] of [[x, hill[3], 0, 1], [x, hill[1], 0, -1], [hill[2], z, 1, 0], [hill[0], z, -1, 0]] as const) stairs(kit, sx, sz, dx, dz, 4.4, y, '#b9b4a6');
      // Boulders of the hill it stands on.
      for (const [dx, dz, s] of [[7, 9.3, 1.1], [-6, 9.4, 1.3], [-8.4, 9, 0.8], [10.5, 6, 1.2], [10.3, -6, 1], [5, 9.6, 0.7]] as const) {
        lathe(kit, x + dx, 0, z + dz, [[s * 1.1, 0], [s, s * 0.6], [s * 0.5, s]], 6, [{ color: '#9a9284', id: rock, outline: true }], 0.15, dx);
        kit.m.cylinder(at(x + dx, s * 0.99, z + dz), s * 0.5, 0.05, 0.1, 6, { color: '#a8a092', id: rock });
        kit.physics.addCylinder(at(x + dx, s / 2, z + dz), s / 2, s);
      }
      const r = around(x, z, 7.6, 6.4), h = 3.9, stone = hall(kit, r, y, h, '#9aa0a2', { trim: '#c2c6c4', roof: '#a9aeac', floor: '#7d6a62' }), top = y + h + 0.3;
      gopuram(kit, x - 3.6, z, top, [3.2, 3.2], 4, 8.4, stone, { pale: '#c2c6c4', dark: '#5f666c' });
      gopuram(kit, x + 5.2, z, top, [1.5, 2.4], 2, 3.6, stone, { pale: '#c2c6c4', dark: '#5f666c' });
      // Bulls sit at the corners of the roof.
      for (const [cx, cz] of corners(inset(r, 0.7))) {
        kit.boxAt(cx - 0.55, cz - 0.3, cx + 0.45, cz + 0.3, top, 0.55, { ...stone, color: '#c2c6c4' });
        kit.boxAt(cx + 0.3, cz - 0.2, cx + 0.75, cz + 0.2, top + 0.4, 0.5, { ...stone, color: '#c2c6c4' });
      }
      sanctum(kit, x - 5.2, z, y, '#c2c6c4');
      flag(kit, x + 12, z + 10.8, 9, GOLD, SAFFRON);
    },
  },

  /** Acres of white marble: a southern gate tower, a northern spire, lattice screens, and domes between them. */
  chhatarpur: {
    size: [38, 32],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#f0ebe0', '#e4ded0');
      const r = around(x, z, 12, 9.6), h = 4.4;
      plinth(kit, r, '#f6f1e6', 1.6);
      const white = hall(kit, r, FLOOR, h, '#fbf7ee', { trim: '#e0d6c4', roof: '#efe9dc', floor: '#c9785f' }), y = FLOOR + h + 0.3, pale = '#fffdf6', dark = '#b9ad9a';
      const y2 = storey(kit, [x - 10, z - 7.4, x + 2, z + 7.4], y, 2.6, white, { trim: '#e0d6c4', dark, gap: 1.2 });
      shikhara(kit, x - 4, z, y2, 3, 11.4, white, { rib: pale, band: '#e0d6c4', layers: 11, cluster: true });
      gopuram(kit, x + 8.2, z, y, [2, 3.6], 3, 7, white, { pale, dark, top: 'barrel' });
      for (const s of [-1, 1]) {
        round(kit, x - 4, y2, z + s * 5.6, 1.7, white, { stripe: '#e9e1d2', sides: 16 });
        lathe(kit, x - 4, y2 + 1.7, z + s * 5.6, [[0.3, 0], [0.1, 0.4], [0.02, 1]], 6, [{ ...white, color: GOLD }]);
        for (const dx of [4.2, 11]) onion(kit, x + dx, y, z + s * 8.2, 1, white, { sides: 12 });
      }
      // Marble lattice between the outer pillars.
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) kit.boxAt(x + s * 9.6 - 1.25 + i * 0.55, r[3] - 0.3, x + s * 9.6 - 0.95 + i * 0.55, r[3] - 0.2, FLOOR + 0.5 + j * 0.6, 0.35, { ...white, color: '#d3c8b4', seen: true });
      sanctum(kit, x - 9, z, FLOOR, '#f0e4cc');
      bell(kit, x + 10, z + 1.2, FLOOR, h);
      flag(kit, x + 16, z + 12.6, 12, '#c9a27a', SAFFRON);
    },
  },

  /** Small and old, beside the Qutub: a plain hall, one smooth cream tower, and bright cloth fans from the flower-sellers' fair. */
  yogmaya: {
    size: [20, 20],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#d9b98a', '#d3c3a4');
      const r = around(x - 0.5, z, 5.4, 5), h = 3.6;
      plinth(kit, r, '#e6d5b8');
      const wall = hall(kit, r, FLOOR, h, '#f0d9a8', { trim: '#c9404a', roof: '#dcc59a', floor: '#c9785f' }), y = FLOOR + h + 0.3, cream: Style = { ...wall, color: '#fbf0d6' };
      kit.boxAt(...around(x - 2, z, 2, 2), y, 0.7, cream);
      // One smooth tower, without ribs or courses.
      lathe(kit, x - 2, y + 0.7, z, [[2.3, 0], [2.25, 1.8], [1.95, 3.6], [1.45, 5.2], [0.85, 6.4], [0.4, 7]], 4, [cream], 0, 0.5);
      lathe(kit, x - 2, y + 7.6, z, [[0.45, 0], [0.8, 0.15], [0.8, 0.4], [0.2, 0.6]], 10, [{ ...cream, color: GOLD }], 0.15);
      pennant(kit, x - 2, y + 9.4, z, 1.4, '#d8323c', wall.id);
      kit.m.cylinder(at(x - 2, y + 8.1, z), 0.05, 0.04, 1.3, 5, { ...cream, color: GOLD });
      // Pankhas: fans of cloth and tinsel, offered at the flower-sellers' fair every year.
      for (const [dx, dz, color] of [[6.6, 5.6, '#d8508a'], [7.6, 4.2, '#f0b040'], [6.6, -5.6, '#3f9f8a']] as const) {
        const id = kit.newId(), fx = x + dx, fz = z + dz, edge: Style = { color, id, outline: true };
        kit.m.cylinder(at(fx, 0, fz), 0.07, 0.07, 2, 5, { color: '#8d6a48', id });
        for (const [k, c] of [[0.85, color], [0.5, '#fff0d0'], [0.22, color]] as const) kit.m.face(Array.from({ length: 12 }, (_, i) => at(fx + Math.cos((i / 12) * Math.PI * 2) * k * 0.72 + (0.9 - k) * 0.08, 2.6 + Math.sin((i / 12) * Math.PI * 2) * k, fz - Math.cos((i / 12) * Math.PI * 2) * k * 0.72 + (0.9 - k) * 0.08)), { ...edge, color: c });
        kit.physics.addCylinder(at(fx, 1, fz), 1, 0.15);
      }
      sanctum(kit, x - 3.4, z, FLOOR, '#f0d9a8');
      bell(kit, x + 3.6, z + 1.1, FLOOR, h);
    },
  },
};
