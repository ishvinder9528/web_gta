import { COMMON_COATS } from '../../characters/Zoya';
import COATS from '../../data/coats.json';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit, Pair, Rect } from '../Kit';
import { CAPITAL } from './Capital';
import { MONUMENTS } from './Monuments';
import { SHRINES } from './Shrines';

export interface LandmarkData {
  kind: string;
  at: Pair;
  size?: Pair;
  color?: string;
  /** For shrines: whether there is a pool, which moves the hall to the west. */
  pool?: boolean;
  /** Written on the map, for the famous ones. */
  name?: string;
  /** All the ground it stands on is holy: no fighting, and no police. */
  holy?: boolean;
}

export interface Landmark {
  /** Ground it takes up, so nothing else is built there. */
  size: Pair;
  draw(kit: Kit, l: LandmarkData, r: Rect, limit: number): void;
}

const around = ([x, z]: Pair, [w, d]: Pair): Rect => ({ min: [x - w / 2, z - d / 2], max: [x + w / 2, z + d / 2] });
const TREAD = 0.7;
const DECK = '#a37f5a', TIMBER = '#5b4438', CREAM = '#e6d5b8';

/** One-off structures. Each is placed by a line of data in town.json. */
const LANDMARKS: Record<string, Landmark> = {
  ...MONUMENTS,
  ...CAPITAL,
  ...SHRINES,
  crane: {
    size: [8, 8],
    draw(kit, { at: [x, z] }) {
      const id = kit.occluderId(), steel: FaceStyle = { color: '#d8a23c', id, outline: true }, dark: FaceStyle = { color: '#3b4668', id, outline: true };
      for (const dx of [-3, 3]) for (const dz of [-3, 3]) {
        kit.boxAt(x + dx - 0.5, z + dz - 0.8, x + dx + 0.5, z + dz + 0.8, 0, 0.7, dark);
        kit.boxAt(x + dx - 0.3, z + dz - 0.3, x + dx + 0.3, z + dz + 0.3, 0.7, 8.3, steel);
        kit.solid(x + dx - 0.5, z + dz - 0.8, x + dx + 0.5, z + dz + 0.8, 0, 9, id);
      }
      for (const dz of [-3, 3]) kit.boxAt(x - 3.3, z + dz - 0.25, x + 3.3, z + dz + 0.25, 4.6, 0.5, steel);
      kit.boxAt(x - 3.6, z - 3.6, x + 3.6, z + 3.6, 9, 0.6, dark);
      kit.boxAt(x - 1.4, z - 0.8, x + 1.4, z + 3.6, 9.6, 2.4, { ...steel, color: '#c9503c', top: { color: '#e6dcc0' } });
      kit.boxAt(x + 1.4, z + 1.6, x + 1.5, z + 3.3, 10.6, 1, { color: '#35586f', surface: 'glass', id });
      // Boom out over the water, with its hook.
      kit.boxAt(x - 0.45, z + 3.6, x + 0.45, z + 17, 11, 0.7, steel);
      kit.boxAt(x - 0.9, z - 3.2, x + 0.9, z - 0.8, 10.4, 1.4, dark);
      kit.boxAt(x - 0.06, z + 15.6, x + 0.06, z + 15.72, 4.4, 6.6, dark);
      kit.boxAt(x - 0.4, z + 15.3, x + 0.4, z + 16, 3.8, 0.6, { ...steel, color: '#c9503c' });
    },
  },
  ferry: {
    size: [22, 7],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId(), z = (z0 + z1) / 2;
      const hull: FaceStyle = { color: '#2f6f73', id, outline: true };
      kit.boxAt(x0 + 2, z0, x1 - 2, z1, -1.6, 2.5, { ...hull, top: { color: DECK, surface: 'planks' } });
      kit.boxAt(x0, z0 + 1.2, x0 + 2, z1 - 1.2, -1.6, 2.5, { ...hull, top: { color: DECK, surface: 'planks' } });
      kit.boxAt(x1 - 2, z0 + 1.2, x1, z1 - 1.2, -1.6, 2.5, { ...hull, top: { color: DECK, surface: 'planks' } });
      kit.boxAt(x0 + 2, z1 - 0.02, x1 - 2, z1 + 0.05, 0.3, 0.35, { color: CREAM, id });
      kit.solid(x0, z0, x1, z1, -3, 0.9);
      kit.building({
        min: [x0 + 7, z - 2], max: [x1 - 5, z + 2], base: 0.9, id, height: 2.6, wall: 'plaster', color: CREAM, roof: 'flat', roofColor: '#c9503c', rise: 0.3,
        door: 'none', doorColor: CREAM, windows: 5, lit: true, tank: false,
      });
      kit.m.cylinder({ x: x1 - 8, y: 3.6, z }, 0.7, 0.6, 2.4, 8, { color: '#c9503c', id, outline: true, top: { color: '#24243a' } });
      for (const dz of [z0 + 0.1, z1 - 0.2]) kit.boxAt(x0 + 2, dz, x0 + 7, dz + 0.1, 0.9, 0.8, { color: CREAM, id });
    },
  },
  slipway: { size: [10, 9], draw: (kit, _, r) => kit.slipway(r, 2.6, '#8c8f88') },
  jetty: { size: [5, 16], draw: (kit, _, r) => kit.jetty(r, 0.05, DECK, -0.9) },
  boat: {
    size: [2.2, 6],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.newId(), x = (x0 + x1) / 2, color = kit.rng.pick(['#c9503c', '#2f8f90', '#e0a94a', '#5b63a0']);
      const hull: FaceStyle = { color, id, outline: true };
      kit.boxAt(x0, z0 + 1, x1, z1 - 1, -1.4, 0.95, { ...hull, top: { color: '#7a5a42', surface: 'planks' } });
      kit.boxAt(x - 0.65, z1 - 1, x + 0.65, z1, -1.4, 1.1, hull);
      kit.boxAt(x - 0.8, z0, x + 0.8, z0 + 1, -1.4, 1, hull);
      kit.boxAt(x - 0.8, z0 + 1.2, x + 0.8, z0 + 2.9, -0.45, 1.15, { color: CREAM, id, outline: true, top: { color } });
      kit.solid(x0, z0, x1, z1, -2.4, -0.4);
    },
  },
  containers: {
    size: [20, 12],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }, limit) {
      const colors = ['#c9503c', '#2f7f86', '#d8a23c', '#5b63a0', '#6f8f62'];
      for (let z = z0 + 0.3; z + 2.6 <= z1; z += 3.3) for (let x = x0 + 0.3; x + 6.2 <= x1; x += 6.8) {
        const high = Math.min(kit.rng.int(0, 3), Math.floor(limit / 2.5));
        const id = kit.occluderId();
        for (let i = 0; i < high; i++) {
          kit.boxAt(x, z, x + 6.2, z + 2.5, i * 2.5, 2.44, { color: kit.rng.pick(colors), surface: 'corrugated', id, outline: true, grounding: i === 0 ? 0.4 : 0 });
        }
        if (high > 0) kit.solid(x, z, x + 6.2, z + 2.5, 0, high * 2.5, id);
      }
    },
  },
  teaHouse: {
    size: [13, 10],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId();
      kit.building({
        min: [x0, z0], max: [x1, z1 - 2], id, height: 6.2, storeys: 2, wall: 'plaster', color: '#8fb8b0', roof: 'gable', roofColor: '#b5533e', rise: 1.7,
        door: 'shop', doorColor: '#8b3f3a', windows: 5, lit: true, awning: '#e9a52c', sign: '#8b3f3a',
      });
      for (const x of [x0 + 5.5, x0 + 8.5, x0 + 11.5]) {
        kit.m.cylinder({ x, y: 0, z: z1 + 0.6 }, 0.12, 0.1, 0.7, 5, { color: TIMBER, id: kit.newId(), outline: true });
        kit.m.cylinder({ x, y: 0.7, z: z1 + 0.6 }, 0.55, 0.55, 0.1, 8, { color: '#c9503c', id: kit.newId(), outline: true });
        kit.physics.addCylinder({ x, y: 0.4, z: z1 + 0.6 }, 0.4, 0.5);
      }
      kit.lanternString([x0, 3.4, z1 + 2.4], [x1, 3.4, z1 + 2.4], 6, ['#ff8a4a', '#ffd27a', '#ff6a5a']);
    },
  },
  /** Where Zoya wakes up after an arrest. Data gives a street frontage with the pavement just past its +z side. */
  station: {
    size: [18, 15],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId(), front = z1 - 1.6;
      kit.building({
        min: [x0, z0], max: [x1, front], id, height: 7, storeys: 2, wall: 'brick', color: '#5d6f9c', roof: 'flat', roofColor: '#8c98a8', rise: 0.9,
        door: 'shop', doorColor: '#26304e', windows: 6, lit: true, sign: '#26304e',
      });
      const door = x0 + (x1 - x0) * 0.28;
      // Blue lamps either side of the steps.
      for (const x of [door - 1.3, door + 1.3]) {
        kit.boxAt(x - 0.15, front, x + 0.15, front + 0.3, 2.3, 0.45, { color: '#7fb4ff', id: kit.newId(), emissive: 1, outline: true });
        kit.halos.push({ position: { x, y: 2.5, z: front + 0.4 }, size: 34, color: '#6fa4ff', opacity: 0.6 });
      }
      kit.lamps.push({ position: { x: door, y: 2.6, z: front + 1.2 }, radius: 6, color: '#7fb0ff', from: 0 });
      for (const x of [x0 + 9, x0 + 11, x0 + 13, x0 + 15]) kit.bollard([x, z1 - 0.5]);
    },
  },
  /** Where she wakes up after being knocked out. */
  clinic: {
    size: [16, 14],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId(), front = z1 - 1.6, white: FaceStyle = { color: '#f3ead0', id: kit.newId(), emissive: 0.4, outline: true }, cross: FaceStyle = { color: '#1f8f7e', id, emissive: 0.7 };
      kit.building({
        min: [x0, z0], max: [x1, front], id, height: 6.4, storeys: 2, wall: 'plaster', color: '#cfe0d4', roof: 'flat', roofColor: '#9fb4a8', rise: 0.8,
        door: 'shop', doorColor: '#2f7f86', windows: 5, lit: true, awning: '#2f7f86',
      });
      const x = x1 - 2.6;
      kit.boxAt(x - 1, front, x + 1, front + 0.2, 3.7, 2, white);
      kit.boxAt(x - 0.65, front + 0.2, x + 0.65, front + 0.26, 4.5, 0.4, cross);
      kit.boxAt(x - 0.2, front + 0.2, x + 0.2, front + 0.26, 4.05, 1.3, cross);
      kit.halos.push({ position: { x, y: 4.7, z: front + 0.5 }, size: 40, color: '#8af0d0', opacity: 0.4 });
      kit.lamps.push({ position: { x: x0 + 4.5, y: 2.6, z: front + 1.2 }, radius: 6, color: '#ffe2b0', from: 0 });
    },
  },
  /** A washing line with raincoats on it, where Zoya can swap hers. */
  washing: {
    size: [4.4, 1.6],
    draw(kit, { at: [x, z] }) {
      const wood: FaceStyle = { color: TIMBER, id: kit.newId(), outline: true };
      for (const end of [-1.9, 1.9]) {
        kit.boxAt(x + end - 0.07, z - 0.07, x + end + 0.07, z + 0.07, 0, 2.1, wood);
        kit.boxAt(x + end - 0.07, z - 0.45, x + end + 0.07, z + 0.45, 1.95, 0.1, wood);
        kit.physics.addCylinder({ x: x + end, y: 1, z }, 1, 0.1);
      }
      kit.boxAt(x - 1.9, z - 0.025, x + 1.9, z + 0.025, 1.98, 0.04, { color: '#e6dcc0', id: kit.newId() });
      COATS.slice(0, COMMON_COATS).forEach(({ primary, secondary }, i) => {
        const cx = x - 1.23 + i * 0.82, id = kit.newId(), cloth: FaceStyle = { color: primary, id, outline: true };
        kit.boxAt(cx - 0.27, z - 0.07, cx + 0.27, z + 0.07, 1.05, 0.9, cloth);
        for (const arm of [-0.36, 0.36]) kit.boxAt(cx + arm - 0.09, z - 0.06, cx + arm + 0.09, z + 0.06, 1.3, 0.6, cloth);
        kit.boxAt(cx - 0.3, z - 0.08, cx + 0.3, z + 0.08, 1.0, 0.1, { color: secondary, id });
      });
      kit.halos.push({ position: { x: x + 1.9, y: 2.25, z }, size: 20, color: '#ffd27a', opacity: 0.5, with: 'lamps' });
    },
  },
  ghat: {
    size: [10, 20],
    // Steps run down into the river along +x. Data gives the top edge, not the middle.
    draw(kit, { at: [x, z], size = [10, 20] }) {
      const half = size[1] / 2;
      // Risers low enough to walk up.
      for (let i = 0; i < 14; i++) {
        const y = -0.18 * i, x0 = x + i * TREAD;
        kit.boxAt(x0, z - half, x0 + TREAD, z + half, -3.2, 3.2 + y, { color: i % 2 ? '#b0a690' : '#c2b8a0', surface: 'kerb' });
        kit.solid(x0, z - half, x0 + TREAD, z + half, -4, y);
      }
      for (const side of [z - half - 0.9, z + half]) {
        kit.boxAt(x, side, x + 2.2, side + 0.9, -3.2, 4.3, { color: '#c98a5a', surface: 'plaster', id: kit.newId(), outline: true, top: { color: CREAM } });
        kit.solid(x, side, x + 2.2, side + 0.9, -3.2, 1.1);
        kit.halos.push({ position: { x: x + 1.1, y: 1.5, z: side + 0.45 }, size: 26, color: '#ff9d4a', opacity: 0.4, with: 'lamps' });
      }
    },
  },
  market: {
    size: [34, 40],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      kit.m.slab(x0, z0, x1, z1, 0.02, { color: '#a4977f', surface: 'paving' });
      const cloth = [['#cf4f3c', '#f0e2bd'], ['#e9a52c', '#f0e2bd'], ['#2f8f90', '#f0e2bd'], ['#5b63a0', '#f0e2bd']];
      for (let z = z0 + 5; z < z1 - 4; z += 8) for (let x = x0 + 4; x < x1 - 2; x += 6.5) {
        if (kit.rng.next() < 0.2) continue;
        kit.stall({ at: [x, z], size: [3, 1.5], color: kit.rng.pick(['#8d5f36', '#a37f5a', '#7a5a42']), awning: kit.rng.pick(cloth), lit: kit.rng.next() < 0.5 });
      }
      for (let z = z0 + 9; z < z1 - 2; z += 8) kit.lanternString([x0 + 1, 4.2, z], [x1 - 1, 4.2, z], 9, ['#ff8a4a', '#ffd27a', '#ff6a5a', '#8fe0c8']);
    },
  },
  clock: {
    size: [5, 5],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId(), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      kit.boxAt(x0, z0, x1, z1, 0, 0.6, { color: '#b9b09a', surface: 'kerb', id, outline: true });
      kit.boxAt(x - 1.7, z - 1.7, x + 1.7, z + 1.7, 0.6, 9, { color: '#d9a25e', surface: 'plaster', id, outline: true, grounding: 0.4 });
      kit.boxAt(x - 2, z - 2, x + 2, z + 2, 9.6, 0.4, { color: CREAM, id, outline: true });
      kit.boxAt(x - 1.5, z - 1.5, x + 1.5, z + 1.5, 10, 2.8, { color: '#c98a5a', surface: 'plaster', id, outline: true });
      for (const [a, b, c, d] of [[x - 0.95, z + 1.5, x + 0.95, z + 1.58], [x + 1.5, z - 0.95, x + 1.58, z + 0.95]] as const) kit.boxAt(a, b, c, d, 10.45, 1.9, { color: '#fff0c0', surface: 'lamp', emissive: 0.8, id });
      kit.boxAt(x - 0.06, z + 1.58, x + 0.06, z + 1.62, 11.35, 0.8, { color: '#2c3350', id });
      kit.boxAt(x + 1.58, z - 0.06, x + 1.62, z + 0.06, 11.35, 0.8, { color: '#2c3350', id });
      kit.m.cylinder({ x, y: 12.8, z }, 2.1, 0.05, 2.4, 4, { color: '#2f6f73', surface: 'tiles', id, outline: true });
      kit.halos.push({ position: { x: x + 1.6, y: 11.4, z: z + 1.6 }, size: 60, color: '#ffe0a0', opacity: 0.35, with: 'lamps' });
      kit.solid(x0, z0, x1, z1, 0, 12.8, id);
    },
  },
  mill: {
    size: [60, 30],
    draw(kit, { color = '#a9553f' }, r, limit) {
      const height = Math.min(9, limit - 2.4);
      kit.building({
        ...r, height, storeys: 2, wall: 'brick', color, roof: 'sawtooth', roofColor: '#6b7680', rise: 2.4,
        door: 'roller', doorColor: '#3f6f8f', windows: Math.round((r.max[0] - r.min[0]) / 3.6), lit: kit.rng.next() < 0.6, sign: '#2f5f6b',
      });
    },
  },
  chimney: {
    size: [5, 5],
    draw(kit, { at: [x, z] }) {
      const id = kit.occluderId();
      kit.boxAt(x - 2, z - 2, x + 2, z + 2, 0, 2.4, { color: '#94584a', surface: 'brick', id, outline: true, grounding: 0.4 });
      kit.m.cylinder({ x, y: 2.4, z }, 1.5, 0.95, 17, 10, { color: '#a9553f', surface: 'brick', id, outline: true });
      kit.m.cylinder({ x, y: 19.4, z }, 1.15, 1.15, 0.7, 10, { color: CREAM, id, outline: true, top: { color: '#24243a' } });
      kit.solid(x - 2, z - 2, x + 2, z + 2, 0, 2.4, id);
      kit.physics.addCylinder({ x, y: 11, z }, 9, 1.4, { occluderId: id });
    },
  },
  boxcar: {
    size: [11, 3],
    draw(kit, { at: [x, z] }) {
      const id = kit.occluderId(), color = kit.rng.pick(['#8b4a3a', '#5d6f66', '#7a5148']);
      for (const dx of [-3.4, 3.4]) kit.boxAt(x + dx - 1, z - 1, x + dx + 1, z + 1, 0.1, 0.7, { color: '#2c3350', id });
      kit.boxAt(x - 5, z - 1.3, x + 5, z + 1.3, 0.8, 2.5, { color, surface: 'planks', id, outline: true, top: { color: '#6b7680', surface: 'corrugated' } });
      kit.boxAt(x - 1.1, z + 1.3, x + 1.1, z + 1.4, 0.95, 2.1, { color: '#3b2f45', id });
      kit.solid(x - 5, z - 1.3, x + 5, z + 1.3, 0, 3.3, id);
    },
  },
  waterTower: {
    size: [6, 6],
    draw(kit, { at: [x, z] }) {
      const id = kit.occluderId();
      for (const dx of [-1.9, 1.9]) for (const dz of [-1.9, 1.9]) {
        kit.boxAt(x + dx - 0.18, z + dz - 0.18, x + dx + 0.18, z + dz + 0.18, 0, 7, { color: '#4c5878', id, outline: true });
        kit.solid(x + dx - 0.2, z + dz - 0.2, x + dx + 0.2, z + dz + 0.2, 0, 7, id);
      }
      for (const y of [2.2, 4.8]) for (const d of [-1.9, 1.9]) {
        kit.boxAt(x - 1.9, z + d - 0.08, x + 1.9, z + d + 0.08, y, 0.16, { color: '#4c5878', id });
        kit.boxAt(x + d - 0.08, z - 1.9, x + d + 0.08, z + 1.9, y, 0.16, { color: '#4c5878', id });
      }
      kit.m.cylinder({ x, y: 7, z }, 2.7, 2.7, 3.2, 12, { color: '#3d6f8f', surface: 'corrugated', id, outline: true });
      kit.m.cylinder({ x, y: 10.2, z }, 2.9, 0.1, 1.1, 12, { color: '#5b8fa8', id, outline: true });
      kit.physics.addCylinder({ x, y: 8.8, z }, 1.8, 2.7, { occluderId: id });
    },
  },
  mast: {
    size: [6, 6],
    draw(kit, { at: [x, z] }) {
      const id = kit.newId();
      kit.boxAt(x - 1.6, z - 1.6, x + 1.6, z + 1.6, 0, 1.2, { color: '#a9b0a4', surface: 'kerb', id, outline: true });
      kit.solid(x - 1.6, z - 1.6, x + 1.6, z + 1.6, 0, 1.2);
      for (let i = 0; i < 8; i++) {
        const w = 1 - i * 0.1, y = 1.2 + i * 2.4, color = i % 2 ? CREAM : '#c9503c';
        for (const dx of [-w, w]) for (const dz of [-w, w]) kit.boxAt(x + dx - 0.09, z + dz - 0.09, x + dx + 0.09, z + dz + 0.09, y, 2.4, { color, id, outline: true });
        for (const d of [-w, w]) {
          kit.boxAt(x - w, z + d - 0.05, x + w, z + d + 0.05, y + 2.3, 0.12, { color, id });
          kit.boxAt(x + d - 0.05, z - w, x + d + 0.05, z + w, y + 2.3, 0.12, { color, id });
        }
      }
      kit.boxAt(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 20.4, 0.5, { color: '#ff5a4a', emissive: 1, id });
      kit.halos.push({ position: { x, y: 20.7, z }, size: 34, color: '#ff5a4a', opacity: 0.6 });
    },
  },
  hut: {
    size: [8, 7],
    draw(kit, _, { min: [x0, z0], max: [x1, z1] }) {
      const top = 0.3, id = kit.occluderId();
      kit.boxAt(x0, z0, x1, z1, top - 0.25, 0.25, { color: TIMBER, id, outline: true, top: { color: DECK, surface: 'planks' } });
      for (const x of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2]) for (const z of [z0 + 0.2, z1 - 0.2]) kit.boxAt(x - 0.13, z - 0.13, x + 0.13, z + 0.13, -3.2, 3.3, { color: TIMBER, id });
      kit.solid(x0, z0, x1, z1, top - 0.4, top);
      kit.building({
        min: [x0 + 0.6, z0 + 0.5], max: [x1 - 2.2, z1 - 2.2], base: top, id, height: 2.7, wall: 'corrugated', color: kit.rng.pick(['#8a9a72', '#a5765a', '#6f8f96']),
        roof: 'gable', roofColor: '#7a5148', rise: 1.1, door: 'shop', doorColor: '#5b4438', windows: 2, lit: kit.rng.next() < 0.6,
      });
      kit.barrel([x1 - 1, z0 + 1.2], '#3d5fa0', top);
      kit.crate([x1 - 1, z1 - 1.1], 0.8, '#c08a4a', top);
    },
  },
};

export function landmarkArea(l: LandmarkData): Rect {
  const kind = LANDMARKS[l.kind];
  if (!kind) throw new Error(`Unknown landmark "${l.kind}"`);
  const r = around(l.at, l.size ?? kind.size);
  if (l.kind !== 'ghat') return r;
  return { min: [l.at[0], r.min[1]], max: [l.at[0] + (l.size ?? kind.size)[0], r.max[1]] };
}

/** Landmarks built over the water, or down into it. */
export const AFLOAT = new Set(['ferry', 'slipway', 'jetty', 'boat', 'ghat', 'hut']);
/** Ones you can walk on, floored with boards. */
export const BOARDED = new Set(['jetty', 'hut', 'ferry']);

export function drawLandmark(kit: Kit, l: LandmarkData, limit: number): void {
  const r = landmarkArea(l);
  kit.begin((r.min[0] + r.max[0]) / 2, (r.min[1] + r.max[1]) / 2);
  LANDMARKS[l.kind]?.draw(kit, l, r, limit);
}
