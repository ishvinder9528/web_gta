import type { Vec3 } from '../core/math';
import { FADE_PARTS } from '../render/shaders/common';
import type { Rng } from '../core/Rng';
import { CITY } from '../data/city';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { BoxStyle, FaceStyle, MeshBuilder } from '../render/MeshBuilder';
import type { Lamp } from '../render/PixelPipeline';
import type { Surface } from '../render/shaders/common';
import type { HomeKind } from './town/Homes';

export type Pair = [number, number];
export type Triple = [number, number, number];

export interface Rect {
  min: Pair;
  max: Pair;
}

export interface Building extends Rect {
  height: number; wall: Surface; color: string;
  roof: 'gable' | 'flat' | 'sawtooth'; roofColor: string; rise: number;
  door: 'roller' | 'shop' | 'none'; doorColor: string; windows: number;
  storeys?: number; awning?: string; lit?: boolean;
  /** Height of the floor it stands on. */
  base?: number;
  /** Shared object id, so stacked parts outline and fade as one. */
  id?: number;
  /** Rooftop tank and vent on flat roofs. On by default. */
  tank?: boolean;
  /** One of the houses of Delhi, which are built in a way of their own. */
  home?: HomeKind;
  /** Colour of a painted board over the door. */
  sign?: string;
}

export interface Stall {
  at: Pair;
  size: Pair;
  color: string;
  awning: string[];
  /** A real light as well as its halo. On by default. */
  lit?: boolean;
}

export interface Halo {
  position: Vec3;
  size: number;
  color: string;
  opacity: number;
  /** The lights it goes on and off with, and how early. Left out, it always shows. */
  with?: 'lamps' | 'windows';
  from?: number;
}

export const WARM = '#ffd27a';
const [TANK, LID] = CITY.look?.tank ?? ['#3d5fa0', '#5b7cba'];
export const inside = (r: Rect, x: number, z: number): boolean => x >= r.min[0] && x <= r.max[0] && z >= r.min[1] && z <= r.max[1];

/** Shape of a traffic light: heights above the ground, with the red lamp first. */
export const SIGNAL = { foot: 2.05, height: 1.3, half: 0.22, lamps: [2.95, 2.55, 2.15], lamp: 0.32 } as const;

/** A number from 0 to 1 that belongs to a place. Lamps use it to come on one after another, without touching the town's own dice. */
export const quirk = (x: number, z: number): number => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Middle of a building's front door, along x. The door is in its +z face. */
export const doorAt = (b: Building): number => b.min[0] + (b.max[0] - b.min[0]) * (b.door === 'roller' ? 0.5 : 0.28);

/** Shared building parts. Each one draws itself, adds its own colliders and registers its lights. */
export class Kit {
  readonly lamps: Lamp[] = [];
  readonly halos: Halo[] = [];
  m: MeshBuilder;
  private nextId = 1;

  /** `meshAt` picks the mesh for a place, so large levels can be split up for culling. */
  constructor(readonly physics: PhysicsWorld, readonly rng: Rng, private readonly meshAt: (x: number, z: number) => MeshBuilder) {
    this.m = meshAt(0, 0);
  }

  newId(): number {
    return this.nextId++;
  }

  /** Id for something that fades when it hides the player. The next ids are kept for parts that fade with it. */
  occluderId(): number {
    const id = this.nextId;
    this.nextId += FADE_PARTS;
    return id;
  }

  /** Call before drawing something at a new place. */
  begin(x: number, z: number): void {
    this.m = this.meshAt(x, z);
  }

  solid(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, occluderId?: number): void {
    this.physics.addBox(
      { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 }, { x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 },
      0, occluderId === undefined ? undefined : { occluderId },
    );
  }

  boxAt(x0: number, z0: number, x1: number, z1: number, y0: number, h: number, style: BoxStyle): void {
    this.m.box({ x: (x0 + x1) / 2, y: y0, z: (z0 + z1) / 2 }, x1 - x0, h, z1 - z0, style);
  }

  wall(r: Rect, height: number, color: string): void {
    const [x0, z0] = r.min, [x1, z1] = r.max;
    this.begin((x0 + x1) / 2, (z0 + z1) / 2);
    this.boxAt(x0, z0, x1, z1, 0, height, { color, surface: 'plaster', id: this.newId(), outline: true, grounding: 0.5, top: { color: '#e6d5b8', surface: 'kerb' } });
    this.solid(x0, z0, x1, z1, 0, height);
  }

  jetty(r: Rect, top: number, color: string, water: number): void {
    const [x0, z0] = r.min, [x1, z1] = r.max;
    this.begin((x0 + x1) / 2, (z0 + z1) / 2);
    this.boxAt(x0, z0, x1, z1, -3.2, 3.2 + top, { color: '#5b4438', surface: 'plain', top: { color, surface: 'planks' } });
    for (let z = z0 + 0.6; z < z1; z += 2.4) this.boxAt(x1 - 0.12, z, x1 + 0.12, z + 0.3, -3.2, 3.24 + top, { color: '#8a6448' });
    for (let x = x0 + 0.3; x < x1; x += 1.8) this.boxAt(x, z1 - 0.12, x + 0.3, z1 + 0.12, -3.2, 3.24 + top, { color: '#8a6448' });
    const foam: FaceStyle = { color: '#2f8f92', surface: 'water' };
    this.m.slab(x1, z0, x1 + 0.7, z1, water + 0.016, foam, [1, 1, 0, 0]);
    this.m.slab(x0, z1, x1, z1 + 0.7, water + 0.016, foam, [1, 0, 0, 1]);
    this.solid(x0, z0, x1, z1, -3.2, top);
  }

  slipway(r: Rect, drop: number, color: string): void {
    const [x0, z0] = r.min, [x1, z1] = r.max;
    this.begin((x0 + x1) / 2, (z0 + z1) / 2);
    const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
    this.m.face([p(x0, 0.1, z0 - 0.5), p(x0, 0, z0), p(x1, 0, z0), p(x1, 0.1, z0 - 0.5)], { color, surface: 'paving' });
    this.m.face([p(x0, 0, z0), p(x0, -drop, z1), p(x1, -drop, z1), p(x1, 0, z0)], { color, surface: 'planks' });
    this.m.face([p(x1, 0, z0), p(x1, -drop, z1), p(x1, -drop, z0)], { color: '#6f7f80', surface: 'brick' });
    this.physics.addHull([x0, x1].flatMap((x) => [p(x, 0, z0), p(x, -drop, z1), p(x, -drop - 1, z0), p(x, -drop - 1, z1)]));
  }

  crate(at: Pair, size: number, color: string, base = 0): void {
    const [x, z] = at, h = size / 2;
    this.begin(x, z);
    this.m.box({ x, y: base, z }, size, size, size, { color, surface: 'planks', id: this.newId(), outline: true, grounding: 0.35 });
    this.solid(x - h, z - h, x + h, z + h, base, base + size);
  }

  barrel(at: Pair, color: string, base = 0): void {
    const [x, z] = at;
    this.begin(x, z);
    this.m.cylinder({ x, y: base, z }, 0.32, 0.32, 0.95, 8, { color, id: this.newId(), outline: true, grounding: 0.4, top: { color: '#c9d6cc' } });
    this.physics.addCylinder({ x, y: base + 0.475, z }, 0.475, 0.32);
  }

  bollard([x, z]: Pair): void {
    this.begin(x, z);
    this.m.cylinder({ x, y: 0, z }, 0.17, 0.13, 0.45, 6, { color: '#39425c', id: this.newId(), outline: true });
    this.m.cylinder({ x, y: 0.45, z }, 0.22, 0.2, 0.12, 6, { color: '#4c5878' });
    this.physics.addCylinder({ x, y: 0.28, z }, 0.28, 0.19);
  }

  /** `reach` is the unit direction in which the arm hangs out. */
  lamp([x, z]: Pair, color: string, reach: Pair = [0, -1], base = 0): void {
    this.begin(x, z);
    const id = this.newId(), steel: FaceStyle = { color: '#2f5f6b', id, outline: true };
    const [dx, dz] = reach, rotY = Math.atan2(dx, dz);
    this.m.cylinder({ x, y: base + 0.1, z }, 0.17, 0.13, 0.5, 6, steel);
    this.m.cylinder({ x, y: base + 0.6, z }, 0.07, 0.06, 3.5, 5, steel);
    this.m.box({ x: x + dx * 0.4, y: base + 4, z: z + dz * 0.4 }, 0.1, 0.1, 0.95, { ...steel, rotY });
    const from = quirk(x, z) * 0.7, head = { x: x + dx * 0.8, y: base + 3.78, z: z + dz * 0.8 };
    this.m.box(head, 0.34, 0.24, 0.44, { color: WARM, surface: 'lamp', id, outline: true, emissive: 1, rotY, top: { color: '#2f5f6b', emissive: 0 } });
    this.physics.addCylinder({ x, y: base + 2, z }, 2, 0.13);
    this.lamps.push({ position: { ...head, y: base + 3.5 }, radius: 8.5, color, from });
    this.halos.push({ position: { ...head, y: base + 3.85 }, size: 54, color, opacity: 0.5, with: 'lamps', from });
  }

  /** Traffic light with its lamps out. Whoever runs the junction draws the one that is lit. */
  signal([x, z]: Pair, base = 0): void {
    this.begin(x, z);
    const id = this.newId(), steel: FaceStyle = { color: '#39425c', id, outline: true };
    this.m.cylinder({ x, y: base, z }, 0.12, 0.09, SIGNAL.foot, 6, steel);
    this.boxAt(x - SIGNAL.half, z - SIGNAL.half, x + SIGNAL.half, z + SIGNAL.half, base + SIGNAL.foot, SIGNAL.height, { color: '#262b40', id, outline: true, top: { color: '#4c5878' } });
    for (const y of SIGNAL.lamps) this.boxAt(x - SIGNAL.half - 0.02, z - SIGNAL.half - 0.02, x + SIGNAL.half + 0.02, z + SIGNAL.half + 0.02, base + y, SIGNAL.lamp, { color: '#3d3f52', id });
    this.physics.addCylinder({ x, y: base + 1.7, z }, 1.7, 0.12);
  }

  lanternString(from: Triple, to: Triple, count: number, colors: readonly string[]): void {
    const [ax, ay, az] = from, [bx, by, bz] = to;
    this.begin((ax + bx) / 2, (az + bz) / 2);
    const at = (t: number): Vec3 => ({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t - Math.sin(t * Math.PI) * 0.45, z: az + (bz - az) * t });
    for (const end of [0, 1]) {
      const p = at(end);
      this.m.cylinder({ x: p.x, y: 0.1, z: p.z }, 0.06, 0.05, p.y, 5, { color: '#5b4438', id: this.newId(), outline: true });
      this.physics.addCylinder({ x: p.x, y: p.y / 2, z: p.z }, p.y / 2, 0.08);
    }
    const length = Math.hypot(bx - ax, bz - az), rotY = Math.atan2(bx - ax, bz - az);
    for (let i = 0; i < count * 4; i++) {
      this.m.box(at((i + 0.5) / (count * 4)), 0.05, 0.05, length / (count * 4) + 0.03, { color: '#3b2f45', rotY });
    }
    for (let i = 0; i < count; i++) {
      const p = at((i + 0.5) / count), color = colors[i % colors.length] as string, id = this.newId();
      this.m.cylinder({ x: p.x, y: p.y - 0.46, z: p.z }, 0.12, 0.19, 0.2, 6, { color, surface: 'lamp', emissive: 1, id, outline: true });
      this.m.cylinder({ x: p.x, y: p.y - 0.26, z: p.z }, 0.19, 0.12, 0.18, 6, { color, surface: 'lamp', emissive: 1, id, outline: true });
      this.halos.push({ position: { x: p.x, y: p.y - 0.28, z: p.z }, size: 22, color, opacity: 0.55, with: 'lamps', from: 0.1 });
    }
    for (const t of [0.25, 0.75]) this.lamps.push({ position: { ...at(t), y: 2.7 }, radius: 5, color: '#ff9d4a', from: 0.1 });
  }

  building(b: Building): void {
    this.begin((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2);
    const [x0, z0] = b.min, [x1, z1] = b.max, id = b.id ?? this.occluderId(), y = b.base ?? 0, foot = y === 0;
    const wall: FaceStyle = { color: b.color, surface: b.wall, id, outline: true };
    const w = x1 - x0, storeys = b.storeys ?? 1, floorHeight = b.height / storeys;
    this.boxAt(x0, z0, x1, z1, y, b.height, { ...wall, grounding: foot ? 0.45 : 0, top: { color: b.roofColor, surface: 'paving' } });
    if (foot) this.boxAt(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, 0, 0.5, { color: '#66767c', surface: 'kerb', id });
    const total = b.height + b.rise;
    if (b.roof === 'gable') {
      this.m.gable(x0, z0, x1, z1, y + b.height, b.rise, 0.5, { color: b.roofColor, surface: b.wall === 'plaster' ? 'tiles' : 'corrugated', id, outline: true }, wall);
    } else if (b.roof === 'sawtooth') {
      this.sawtooth(b, id, wall);
    } else {
      const t = 0.3;
      for (const [a, c, d, e] of [[x0, z0, x1, z0 + t], [x0, z1 - t, x1, z1], [x0, z0, x0 + t, z1], [x1 - t, z0, x1, z1]] as const) {
        this.boxAt(a, c, d, e, y + b.height, b.rise, { ...wall, top: { color: '#d8ccb0', surface: 'kerb' } });
      }
      // Rooftop tank and vent, so flat roofs are not blank.
      const tx = x0 + w * 0.3, tz = (z0 + z1) / 2;
      if (b.tank !== false) this.m.cylinder({ x: tx, y: y + b.height, z: tz }, 0.85, 0.85, 1.5, 8, { color: TANK, id, outline: true, top: { color: LID } });
      if (b.tank !== false) this.boxAt(x1 - w * 0.35, tz - 0.6, x1 - w * 0.35 + 1.3, tz + 0.6, y + b.height, 0.7, { color: '#a9b8ae', surface: 'corrugated', id, outline: true });
    }

    // Front (+z) and right (+x) faces are the ones the camera sees.
    const doorW = b.door === 'roller' ? Math.min(3.2, w * 0.4) : 1.3;
    const doorH = b.door === 'roller' ? Math.min(3, floorHeight * 0.8) : 2.25;
    const doorX = doorAt(b);
    if (b.door !== 'none') this.boxAt(doorX - doorW / 2 - 0.12, z1, doorX + doorW / 2 + 0.12, z1 + 0.08, y, doorH + 0.14, { color: '#e6d5b8', id });
    if (b.door !== 'none') this.boxAt(doorX - doorW / 2, z1, doorX + doorW / 2, z1 + 0.13, y, doorH, { color: b.doorColor, surface: b.door === 'roller' ? 'tiles' : 'plain', id });

    for (let s = 0; s < storeys; s++) {
      const sill = y + s * floorHeight + Math.max(1, floorHeight * 0.36), wh = Math.min(1.35, floorHeight * 0.36);
      for (let i = 0; i < b.windows; i++) {
        const wx = x0 + (w * (i + 0.5)) / b.windows;
        if (s === 0 && b.door !== 'none' && Math.abs(wx - doorX) < doorW / 2 + 0.7) continue;
        this.windowOn('z', wx, z1, sill, wh, b, id);
      }
      const sideWindows = Math.max(2, Math.round((z1 - z0) / 3));
      for (let i = 0; i < sideWindows; i++) this.windowOn('x', z0 + ((z1 - z0) * (i + 0.5)) / sideWindows, x1, sill, wh, b, id);
    }
    if (b.awning) this.awning(x0 + 0.3, x1 - 0.3, z1, Math.min(3, floorHeight * 0.76), 1.5, [b.awning, '#f0e2bd'], id + 1);
    if (b.sign) this.sign(x0 + w * 0.5, z1, Math.min(b.height - 0.5, floorHeight * 0.76 + 0.35), Math.min(w * 0.6, 5), b.sign, id + 2);
    this.solid(x0, z0, x1, z1, y, y + total, id);
  }

  /** Factory roof: slopes with a glazed upright on the side the camera sees. */
  private sawtooth(b: Building, id: number, wall: FaceStyle): void {
    const [x0, z0] = b.min, [x1, z1] = b.max, low = (b.base ?? 0) + b.height, high = low + b.rise;
    const teeth = Math.max(1, Math.round((x1 - x0) / 5)), step = (x1 - x0) / teeth;
    const p = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
    for (let i = 0; i < teeth; i++) {
      const a = x0 + i * step, c = a + step;
      this.m.face([p(a, low, z0), p(a, low, z1), p(c, high, z1), p(c, high, z0)], { color: b.roofColor, surface: 'corrugated', id, outline: true });
      this.m.face([p(c, high, z0), p(c, high, z1), p(c, low, z1), p(c, low, z0)], { color: b.lit ? '#d9b061' : '#4a7286', surface: 'glass', id, emissive: b.lit ? 0.6 : 0 });
      this.m.face([p(a, low, z1), p(c, low, z1), p(c, high, z1)], wall);
      this.m.face([p(c, low, z0), p(a, low, z0), p(c, high, z0)], wall);
    }
  }

  /** Painted board with a few blocks for lettering, so it reads as a sign without being real words. */
  private sign(x: number, face: number, y: number, width: number, color: string, id: number): void {
    this.boxAt(x - width / 2, face, x + width / 2, face + 0.18, y, 0.75, { color, id, outline: true });
    let at = x - width / 2 + 0.3;
    while (at < x + width / 2 - 0.45) {
      const w = this.rng.range(0.18, 0.42), h = this.rng.range(0.22, 0.4);
      this.boxAt(at, face + 0.18, at + w, face + 0.21, y + 0.18, h, { color: '#f3ead0', id });
      at += w + 0.14;
    }
  }

  windowOn(axis: 'x' | 'z', along: number, face: number, sill: number, h: number, b: Building, id: number): void {
    // Homes and shops that keep late hours light up first. The brightness carries when, for the shader to read.
    const busy = b.lit === true && this.rng.next() < 0.6, from = quirk(along + face, sill * 7 + face) * (busy ? 0.9 : 1.9), lit = from < 0.98;
    const glass: FaceStyle = lit ? { color: WARM, surface: 'glass', emissive: 0.5 + from / 2, id } : { color: '#35586f', surface: 'glass', id };
    const frame: FaceStyle = { color: '#e6d5b8', id };
    const put = (half: number, y: number, height: number, out: number, style: FaceStyle): void =>
      axis === 'z' ? this.boxAt(along - half, face, along + half, face + out, y, height, style) : this.boxAt(face, along - half, face + out, along + half, y, height, style);
    put(0.55, sill - 0.12, h + 0.24, 0.06, frame);
    put(0.42, sill, h, 0.09, glass);
    put(0.62, sill - 0.2, 0.12, 0.2, frame);
    if (axis === 'z' && lit) this.halos.push({ position: { x: along, y: sill + h / 2, z: face + 0.3 }, size: 26, color: WARM, opacity: 0.22, with: 'windows', from });
  }

  /** Striped cloth sloping away from a wall. */
  awning(x0: number, x1: number, z: number, y: number, depth: number, colors: string[], id: number): void {
    const stripes = Math.max(4, Math.round((x1 - x0) / 0.55)), step = (x1 - x0) / stripes;
    for (let i = 0; i < stripes; i++) {
      const a = x0 + i * step, c = a + step, color = colors[i % 2] as string, drop = 0.55, hem = 0.24;
      const style: FaceStyle = { color, id, outline: true };
      this.m.face([{ x: a, y: y - drop, z: z + depth }, { x: c, y: y - drop, z: z + depth }, { x: c, y, z }, { x: a, y, z }], style);
      this.m.face([{ x: a, y: y - drop - hem, z: z + depth }, { x: c, y: y - drop - hem, z: z + depth }, { x: c, y: y - drop, z: z + depth }, { x: a, y: y - drop, z: z + depth }], style);
    }
    this.m.face([{ x: x1, y: y - 0.55, z: z + depth }, { x: x1, y: y - 0.55, z }, { x: x1, y, z }], { color: colors[0] as string, id, outline: true });
  }

  stall(s: Stall): void {
    this.begin(...s.at);
    const [x, z] = s.at, [w, d] = s.size, id = this.newId();
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    this.boxAt(x0, z0, x1, z1, 0, 0.95, { color: s.color, surface: 'planks', id, outline: true, grounding: 0.4, top: { color: '#d9b98a' } });
    for (const px of [x0 + 0.06, x1 - 0.06]) for (const pz of [z0 + 0.06, z1 - 0.06]) this.boxAt(px - 0.05, pz - 0.05, px + 0.05, pz + 0.05, 0.95, 1.35, { color: '#5b4438', id });
    const kettles = ['#c9d6cc', '#cf4f3c', '#e9a52c'];
    kettles.forEach((color, i) => this.m.cylinder({ x: x0 + 0.5 + i * 0.75, y: 0.95, z: z + 0.2 }, 0.17, 0.12, 0.3, 6, { color, id: this.newId(), outline: true }));
    this.awning(x0 - 0.3, x1 + 0.3, z0 - 0.35, 2.75, d + 0.8, s.awning, this.newId());
    this.solid(x0, z0, x1, z1, 0, 0.95);
    if (s.lit !== false) this.lamps.push({ position: { x, y: 1.9, z: z + 0.2 }, radius: 4.5, color: '#ffb45c', from: 0.05 });
    this.halos.push({ position: { x, y: 1.75, z: z1 }, size: 34, color: '#ffb45c', opacity: 0.35, with: 'lamps', from: 0.05 });
  }
}
