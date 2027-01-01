import type { Vec3 } from '../../core/math';
import type { FaceStyle } from '../../render/MeshBuilder';
import type { Kit } from '../Kit';

export const RED = '#b5533e', DARK_RED = '#8f3f34', SAND = '#dcc59a', WHITE = '#f0ead8', MARBLE = '#f6f2e6', GOLD = '#e0a94a', SHADOW = '#3b2f45';

export type Style = FaceStyle & { id: number };

export const at = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** Half a ball, a little drawn in at the foot, with a spike on top. */
export function dome({ m }: Kit, x: number, y: number, z: number, r: number, style: Style, tall = 1.1, spike: string | null = GOLD): void {
  const rings = 5, size = (t: number): number => Math.cos(t * Math.PI * 0.5) * r;
  for (let i = 0; i < rings; i++) {
    const a = i / rings, b = (i + 1) / rings;
    m.cylinder(at(x, y + Math.sin(a * Math.PI * 0.5) * r * tall, z), size(a), Math.max(0.04, size(b)), (Math.sin(b * Math.PI * 0.5) - Math.sin(a * Math.PI * 0.5)) * r * tall, 12, style);
  }
  if (spike) m.cylinder(at(x, y + r * tall - 0.1, z), 0.12, 0.03, r * 0.45, 5, { color: spike, id: style.id });
}

/** An open pavilion: four posts and a small dome. */
export function kiosk(kit: Kit, x: number, y: number, z: number, r: number, post: Style, roof: Style): void {
  for (const dx of [-r * 0.7, r * 0.7]) for (const dz of [-r * 0.7, r * 0.7]) kit.boxAt(x + dx - 0.11, z + dz - 0.11, x + dx + 0.11, z + dz + 0.11, y, r * 1.1, post);
  kit.boxAt(x - r, z - r, x + r, z + r, y + r * 1.1, 0.2, post);
  dome(kit, x, y + r * 1.1 + 0.2, z, r * 0.85, roof, 1, null);
}

/** Dark pointed openings along the two sides the camera sees. */
export function arches(kit: Kit, x0: number, z0: number, x1: number, z1: number, y: number, h: number, gap: number, id: number, color = SHADOW): void {
  const row = (from: number, to: number, put: (v: number) => void): void => {
    const n = Math.max(1, Math.floor((to - from) / gap));
    for (let i = 0; i < n; i++) put(from + ((to - from) * (i + 0.5)) / n);
  };
  const w = gap * 0.29;
  row(x0, x1, (x) => {
    kit.boxAt(x - w, z1, x + w, z1 + 0.07, y, h * 0.78, { color, id });
    kit.boxAt(x - w * 0.55, z1, x + w * 0.55, z1 + 0.07, y + h * 0.78, h * 0.22, { color, id });
  });
  row(z0, z1, (z) => {
    kit.boxAt(x1, z - w, x1 + 0.07, z + w, y, h * 0.78, { color, id });
    kit.boxAt(x1, z - w * 0.55, x1 + 0.07, z + w * 0.55, y + h * 0.78, h * 0.22, { color, id });
  });
}


/** Steps up to a floor, from the middle of one side of it. `dx, dz` point away from the building. */
export function stairs(kit: Kit, x: number, z: number, dx: number, dz: number, width: number, top: number, color: string): void {
  const n = Math.ceil(top / 0.26) - 1, rise = top / (n + 1), id = kit.newId();
  for (let i = 1; i <= n; i++) {
    const out = (n + 1 - i) * 0.5, h = width / 2, r = [Math.min(x - Math.abs(dz) * h, x + dx * out), Math.min(z - Math.abs(dx) * h, z + dz * out), Math.max(x + Math.abs(dz) * h, x + dx * out), Math.max(z + Math.abs(dx) * h, z + dz * out)] as const;
    kit.boxAt(...r, 0, rise * i, { color, surface: 'kerb', id, outline: true });
  }
  // Underfoot it is a slope, which feet never catch on.
  const foot = (n + 1) * 0.5, h = width / 2;
  kit.physics.addHull([-h, h].flatMap((s) => [at(x + Math.abs(dz) * s, 0, z + Math.abs(dx) * s), at(x + Math.abs(dz) * s, top, z + Math.abs(dx) * s), at(x + Math.abs(dz) * s + dx * foot, 0, z + Math.abs(dx) * s + dz * foot)]));
}

/**
 * A hall open on every side between its pillars, with the middle bay of each side always free to walk through.
 * It has one id, so walls and roof fade together when someone is inside.
 */
export function hall(kit: Kit, [x0, z0, x1, z1]: readonly [number, number, number, number], y: number, h: number, wall: string, { trim = wall, roof = SAND, floor = '#b5483e', bay = 3.4 }: { trim?: string; roof?: string; floor?: string; bay?: number } = {}): Style {
  const id = kit.occluderId(), stone: Style = { color: wall, surface: 'plaster', id, outline: true }, band: Style = { ...stone, color: trim }, t = 0.55, open = h * 0.7;
  kit.boxAt(x0 + t, z0 + t, x1 - t, z1 - t, y - 0.01, 0.05, { color: floor, surface: 'plain', id: kit.newId() });
  const side = (length: number, put: (from: number, to: number, y0: number, high: number, style: Style, solid: boolean) => void): void => {
    const n = Math.max(1, Math.floor((length / bay - 1) / 2) * 2 + 1), step = length / n;
    for (let i = 0; i <= n; i++) {
      const c = i * step;
      put(Math.max(0, c - 0.35), Math.min(length, c + 0.35), y, open, stone, true);
      // The shoulders of each arch.
      if (i < n) for (const [a, b] of [[c + 0.35, c + 0.75], [c + step - 0.75, c + step - 0.35]] as const) put(a, b, y + open * 0.82, open * 0.18, stone, false);
    }
    put(0, length, y + open, h - open, stone, true);
    put(0, length, y + h - 0.28, 0.28, band, false);
  };
  for (const z of [z0, z1 - t]) side(x1 - x0, (a, b, y0, high, style, solid) => {
    kit.boxAt(x0 + a, z, x0 + b, z + t, y0, high, style);
    if (solid) kit.solid(x0 + a, z, x0 + b, z + t, y0, y0 + high, id);
  });
  for (const x of [x0, x1 - t]) side(z1 - z0, (a, b, y0, high, style, solid) => {
    kit.boxAt(x, z0 + a, x + t, z0 + b, y0, high, style);
    if (solid) kit.solid(x, z0 + a, x + t, z0 + b, y0, y0 + high, id);
  });
  kit.boxAt(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, y + h, 0.3, { ...band, top: { color: roof, surface: 'plaster' } });
  kit.solid(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, y + h, y + h + 0.3, id);
  kit.lamps.push({ position: at((x0 + x1) / 2, y + h - 1.2, (z0 + z1) / 2), radius: Math.max(7, (x1 - x0) * 0.7), color: '#ffdca0', from: 0 });
  return stone;
}

/** Bollards across a gateway, which keep out anything with wheels. `dx, dz` run along the gap. */
export function bollards(kit: Kit, x: number, z: number, dx: number, dz: number, half: number, base = 0): void {
  kit.physics.addBarrier(at(x, base + 0.45, z), at(dx * half + 0.05, 0.45, dz * half + 0.05));
  for (let v = 0.5; v < half; v += 0.95) for (const s of [-v, v]) {
    const at0 = at(x + dx * s, base, z + dz * s);
    kit.m.cylinder(at0, 0.12, 0.1, 0.8, 6, { color: '#8f7a5c', id: kit.newId(), outline: true });
    kit.physics.addCylinder({ ...at0, y: base + 0.4 }, 0.4, 0.12);
  }
}

/** A low wall round a paved court, with a gate for people on foot in each side. `gx, gz` are where the gates line up. */
export function precinct(kit: Kit, x0: number, z0: number, x1: number, z1: number, gx: number, gz: number, color: string, paving = '#dcd3bf'): void {
  const t = 0.45, gap = 2, high = 1.15;
  kit.begin((x0 + x1) / 2, (z0 + z1) / 2);
  kit.m.slab(x0, z0, x1, z1, 0.02, { color: paving, surface: 'paving' });
  for (const [a, b, c, d] of [
    [x0, z0, gx - gap, z0 + t], [gx + gap, z0, x1, z0 + t], [x0, z1 - t, gx - gap, z1], [gx + gap, z1 - t, x1, z1],
    [x0, z0 + t, x0 + t, gz - gap], [x0, gz + gap, x0 + t, z1 - t], [x1 - t, z0 + t, x1, gz - gap], [x1 - t, gz + gap, x1, z1 - t],
  ] as const) {
    kit.boxAt(a, b, c, d, 0, high, { color, surface: 'plaster', id: kit.newId(), outline: true, grounding: 0.4, top: { color: SAND, surface: 'kerb' } });
    kit.solid(a, b, c, d, 0, high);
  }
  for (const [px, pz, dx, dz] of [[gx, z0 + t / 2, 1, 0], [gx, z1 - t / 2, 1, 0], [x0 + t / 2, gz, 0, 1], [x1 - t / 2, gz, 0, 1]] as const) {
    for (const s of [-1, 1]) {
      const qx = px + dx * s * (gap + 0.3), qz = pz + dz * s * (gap + 0.3);
      kit.boxAt(qx - 0.35, qz - 0.35, qx + 0.35, qz + 0.35, 0, 1.9, { color, surface: 'plaster', id: kit.newId(), outline: true, top: { color: SAND } });
      kit.solid(qx - 0.35, qz - 0.35, qx + 0.35, qz + 0.35, 0, 1.9);
      kit.m.cylinder(at(qx, 1.9, qz), 0.3, 0.05, 0.4, 8, { color: GOLD, id: kit.newId(), outline: true });
    }
    bollards(kit, px, pz, dx, dz, gap);
  }
}

/** A plain bench along x, to sit on and be quiet. */
export function bench(kit: Kit, x: number, z: number, width: number, y: number): void {
  kit.boxAt(x - width / 2, z - 0.25, x + width / 2, z + 0.25, y, 0.45, { color: '#8d6a48', surface: 'planks', id: kit.newId(), outline: true });
  kit.solid(x - width / 2, z - 0.25, x + width / 2, z + 0.25, y, y + 0.45);
}

/** The inner room of a temple: a carved doorway hung with marigolds, a closed curtain, and lamps before it. It looks east. */
export function sanctum(kit: Kit, x: number, z: number, y: number, color: string): void {
  const id = kit.newId(), stone: Style = { color, surface: 'plaster', id, outline: true };
  kit.boxAt(x - 1.5, z - 1.7, x + 1.2, z + 1.7, y, 2.7, { ...stone, top: { color: GOLD } });
  kit.boxAt(x + 1.2, z - 1, x + 1.28, z + 1, y + 0.2, 2, { color: '#a8324a', id });
  for (const s of [-1, 1]) kit.boxAt(x + 1.2, z + s * 1.15 - 0.15, x + 1.36, z + s * 1.15 + 0.15, y, 2.3, { color: GOLD, id });
  for (let i = -4; i <= 4; i++) kit.m.cylinder(at(x + 1.4, y + 2.1 - Math.cos((i / 4) * 1.4) * 0.35, z + i * 0.27), 0.12, 0.12, 0.2, 5, { color: i % 2 ? '#f2a13a' : '#e8772e', id });
  kit.solid(x - 1.5, z - 1.7, x + 1.2, z + 1.7, y, y + 2.7);
  for (const dz of [-0.7, 0, 0.7]) {
    kit.m.cylinder(at(x + 2.1, y, z + dz), 0.12, 0.16, 0.5, 6, { color: '#c98a3a', id: kit.newId(), outline: true });
    kit.m.cylinder(at(x + 2.1, y + 0.5, z + dz), 0.07, 0.01, 0.22, 5, { color: '#ffb04a', emissive: 1, id: kit.newId() });
    kit.halos.push({ position: at(x + 2.1, y + 0.65, z + dz), size: 22, color: '#ffb45c', opacity: 0.5 });
  }
}
