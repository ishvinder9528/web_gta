import type { Kit, Pair } from '../Kit';

const TIMBER = '#5b4438', CREAM = '#e6d5b8';

/** Small piles that fill open ground, each within a circle of about 1.4 m. Districts choose from these in districts.json. */
export const CLUTTER: Record<string, (kit: Kit, x: number, z: number) => void> = {
  crates(kit, x, z) {
    const color = (): string => kit.rng.pick(['#c08a4a', '#a8763e', '#8d5f36']);
    kit.crate([x - 0.5, z - 0.4], 0.95, color());
    kit.crate([x + 0.55, z - 0.3], 0.8, color());
    if (kit.rng.next() < 0.6) kit.crate([x - 0.4, z - 0.4], 0.7, color(), 0.95);
    if (kit.rng.next() < 0.6) kit.crate([x - 0.1, z + 0.75], 0.65, color());
  },
  barrels(kit, x, z) {
    const color = kit.rng.pick(['#3d5fa0', '#c9503c', '#2f7f86', '#d8a23c']);
    for (const [dx, dz] of [[-0.4, -0.35], [0.35, -0.3], [-0.05, 0.35]] as const) kit.barrel([x + dx, z + dz], color);
  },
  sacks(kit, x, z) {
    const id = kit.newId();
    for (const [dx, y, dz] of [[-0.6, 0, 0], [0.15, 0, -0.1], [0.8, 0, 0.1], [-0.2, 0.34, 0], [0.5, 0.34, 0]] as const) {
      kit.m.cylinder({ x: x + dx, y, z: z + dz }, 0.42, 0.3, 0.34, 7, { color: y > 0 ? '#d9c08c' : '#c4a874', id, outline: true });
    }
    kit.solid(x - 1, z - 0.4, x + 1.2, z + 0.45, 0, 0.6);
  },
  drums(kit, x, z) {
    // Cable drum lying on its side.
    const id = kit.newId();
    kit.m.cylinder({ x, y: 0, z }, 0.95, 0.95, 0.12, 12, { color: '#8d6a44', id, outline: true, grounding: 0.4 });
    kit.m.cylinder({ x, y: 0.12, z }, 0.55, 0.55, 0.6, 10, { color: '#3b4668', id, outline: true });
    kit.m.cylinder({ x, y: 0.72, z }, 0.95, 0.95, 0.12, 12, { color: '#a37f5a', id, outline: true });
    kit.m.cylinder({ x, y: 0.84, z }, 0.18, 0.18, 0.02, 6, { color: '#24243a', id });
    kit.physics.addCylinder({ x, y: 0.42, z }, 0.42, 0.95);
  },
  ropes(kit, x, z) {
    const id = kit.newId();
    for (const [r, y] of [[0.7, 0], [0.62, 0.16], [0.54, 0.32]] as const) kit.m.cylinder({ x, y, z }, r, r, 0.15, 10, { color: '#c9ae78', id, outline: true, top: { color: '#a88c58' } });
    kit.m.cylinder({ x, y: 0.47, z }, 0.26, 0.26, 0.01, 8, { color: TIMBER, id });
    kit.physics.addCylinder({ x, y: 0.23, z }, 0.23, 0.65);
  },
  bales(kit, x, z) {
    // Pressed cotton with binding straps.
    const bale = (dx: number, y: number, dz: number): void => {
      const id = kit.newId();
      kit.boxAt(x + dx - 0.65, z + dz - 0.42, x + dx + 0.65, z + dz + 0.42, y, 0.72, { color: '#e4dcc4', id, outline: true, grounding: y > 0 ? 0 : 0.35 });
      for (const s of [-0.3, 0.3]) kit.boxAt(x + dx + s - 0.05, z + dz - 0.44, x + dx + s + 0.05, z + dz + 0.44, y, 0.74, { color: '#8b5a3a', id });
    };
    bale(-0.35, 0, -0.5);
    bale(0.2, 0, 0.45);
    if (kit.rng.next() < 0.7) bale(-0.05, 0.72, -0.05);
    kit.solid(x - 1, z - 0.92, x + 0.85, z + 0.87, 0, 0.72);
  },
  pipes(kit, x, z) {
    const id = kit.newId(), color = kit.rng.pick(['#7d8f98', '#a06a50']);
    for (const [dz, y] of [[-0.5, 0], [0, 0], [0.5, 0], [-0.25, 0.42], [0.25, 0.42]] as const) {
      kit.boxAt(x - 1.35, z + dz - 0.2, x + 1.35, z + dz + 0.2, y, 0.4, { color, id, outline: true });
      kit.boxAt(x + 1.35, z + dz - 0.12, x + 1.37, z + dz + 0.12, y + 0.08, 0.24, { color: '#24243a', id });
    }
    kit.solid(x - 1.35, z - 0.7, x + 1.35, z + 0.7, 0, 0.8);
  },
  planters(kit, x, z) {
    for (const dx of [-0.75, 0.05, 0.85]) {
      const id = kit.newId();
      kit.m.cylinder({ x: x + dx, y: 0, z }, 0.24, 0.32, 0.42, 7, { color: '#b5644a', id, outline: true, top: { color: '#4a3a34' } });
      kit.m.cylinder({ x: x + dx, y: 0.42, z }, 0.3, 0.12, 0.42, 6, { color: kit.rng.pick(['#4f9a5b', '#3f8f63', '#6fa84e']), id, outline: true });
    }
    kit.solid(x - 1.05, z - 0.3, x + 1.15, z + 0.3, 0, 0.6);
  },
  bench(kit, x, z) {
    const id = kit.newId();
    for (const dx of [-0.8, 0.8]) kit.boxAt(x + dx - 0.08, z - 0.25, x + dx + 0.08, z + 0.25, 0, 0.42, { color: '#39425c', id });
    kit.boxAt(x - 1, z - 0.28, x + 1, z + 0.28, 0.42, 0.1, { color: '#a37f5a', surface: 'planks', id, outline: true });
    kit.boxAt(x - 1, z - 0.32, x + 1, z - 0.24, 0.52, 0.45, { color: '#8a6448', id, outline: true });
    kit.solid(x - 1, z - 0.32, x + 1, z + 0.28, 0, 0.6);
  },
  washing(kit, x, z) {
    const id = kit.newId();
    for (const dx of [-1.3, 1.3]) {
      kit.boxAt(x + dx - 0.05, z - 0.05, x + dx + 0.05, z + 0.05, 0, 2, { color: TIMBER, id, outline: true });
      kit.physics.addCylinder({ x: x + dx, y: 1, z }, 1, 0.08);
    }
    kit.boxAt(x - 1.3, z - 0.03, x + 1.3, z + 0.03, 1.9, 0.05, { color: CREAM, id });
    for (const dx of [-1.05, -0.35, 0.35]) {
      const drop = kit.rng.range(0.6, 1.1);
      kit.boxAt(x + dx, z - 0.02, x + dx + 0.6, z + 0.03, 1.9 - drop, drop, { color: kit.rng.pick(['#cf4f3c', '#f0e2bd', '#2f8f90', '#e9a52c', '#8a7ab8']), id: kit.newId(), outline: true });
    }
  },
};

export function drawClutter(kit: Kit, kind: string, [x, z]: Pair): void {
  const draw = CLUTTER[kind];
  if (!draw) throw new Error(`Unknown clutter "${kind}"`);
  kit.begin(x, z);
  draw(kit, x, z);
}
