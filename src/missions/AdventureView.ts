import { InstancedMesh, Matrix4, Quaternion, Vector3, type RawShaderMaterial, type Scene } from 'three';
import type { EventBus } from '../core/EventBus';
import { hexToRgb, type Vec3 } from '../core/math';
import type { FxLayer } from '../render/Fx';
import { MeshBuilder, type BoxStyle } from '../render/MeshBuilder';
import { LAYER, type PixelPipeline } from '../render/PixelPipeline';
import { SpriteBatch } from '../render/SpriteBatch';
import type { VehicleView } from '../vehicles/VehicleView';
import type { Adventure } from './Adventure';
import { drawItems, ITEM_COLORS } from './ItemArt';
import { LANTERNS } from './Lanterns';
import type { ItemKind } from './MissionData';
import { MARK_COLORS, markColors, type MarkColors } from './MarkColors';
import type { MarkKind } from './Stage';

const MOST = 24, MOST_ITEMS = 40;
const MARK_IDS = 63000, ITEM_IDS = 63500;
/** Further than this from the middle of the view is off screen. */
const REACH = 46;
const SPARK = '#ffe7a0', STEAM = '#dde2d6';
const BIG = 3;

/** Marks over places that matter, things to pick up, and what is loaded on board. */
export class AdventureView {
  private readonly art = drawItems();
  private readonly items: SpriteBatch;
  private readonly signs = new Map<MarkKind, InstancedMesh>();
  private readonly rings: { small: InstancedMesh; large: InstancedMesh }[];
  private readonly kinds = Object.keys(MARK_COLORS) as MarkKind[];
  private readonly matrix = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private steam = 0;
  private colors: MarkColors = MARK_COLORS;

  constructor(private readonly adventure: Adventure, private readonly views: readonly VehicleView[], { scene, shared, instancedSurface, fx }: PixelPipeline, events: EventBus) {
    this.items = new SpriteBatch(MOST_ITEMS, this.art.atlas, [ITEM_COLORS], shared, 1.2, false);
    this.items.mesh.layers.set(LAYER.sprite);
    this.items.shadow.layers.set(LAYER.spriteShadow);
    scene.add(this.items.mesh, this.items.shadow);
    this.kinds.forEach((kind, i) => this.signs.set(kind, instances(scene, instancedSurface, sign(kind, MARK_IDS + i, this.colors[kind]))));
    this.rings = this.kinds.map((kind) => ({ small: instances(scene, instancedSurface, ring(this.colors[kind], 0.14)), large: instances(scene, instancedSurface, ring(this.colors[kind], 0.06)) }));
    events.on('item:taken', ({ x, y, z }) => fx.burst({ x, y: y + 0.6, z }, 16, SPARK, 2, 3, 2, 5));
    events.on('gate:passed', () => {
      const { x, y, z } = adventure.here;
      fx.burst({ x, y: y + 1.6, z }, 14, this.colors.gate, 3.4, 2.4, 2, 5);
    });
  }

  /** Paints every mark again, for eyes that mix up the usual colours. */
  recolor(safe: boolean): void {
    const colors = markColors(safe);
    if (colors === this.colors) return;
    this.colors = colors;
    const swap = (mesh: InstancedMesh | undefined, m: MeshBuilder): void => {
      mesh?.geometry.dispose();
      if (mesh) mesh.geometry = m.build();
    };
    this.kinds.forEach((kind, i) => {
      swap(this.signs.get(kind), sign(kind, MARK_IDS + i, colors[kind]));
      swap(this.rings[i]?.small, ring(colors[kind], 0.14));
      swap(this.rings[i]?.large, ring(colors[kind], 0.06));
    });
  }

  /** Call after the street view, which starts the list of glints afresh. */
  update(focus: Vec3, dt: number, time: number, fx: FxLayer): void {
    const { adventure } = this, near = (x: number, z: number): boolean => Math.hypot(x - focus.x, z - focus.z) < REACH;
    const counts = new Map<InstancedMesh, number>(), put = (mesh: InstancedMesh | undefined, at: Vec3, turn: number, size: number, flat = false): void => {
      const n = mesh ? counts.get(mesh) ?? 0 : MOST;
      if (!mesh || n >= MOST) return;
      this.matrix.compose(this.p.set(at.x, at.y, at.z), this.q.setFromAxisAngle(Y, turn), this.s.set(size, flat ? 1 : size, size));
      mesh.setMatrixAt(n, this.matrix);
      counts.set(mesh, n + 1);
    };
    for (const m of adventure.marks) {
      if (!near(m.x, m.z)) continue;
      const bob = Math.sin(time * 3.2 + m.x) * 0.12, high = m.kind === 'item' ? 1.5 : 2.6, { small, large } = this.rings[this.kinds.indexOf(m.kind)] as { small: InstancedMesh; large: InstancedMesh };
      put(this.signs.get(m.kind), { x: m.x, y: m.y + high + bob, z: m.z }, m.kind === 'race' || m.kind === 'house' ? Math.PI / 4 : time * 1.6, m.main ? 1 : 0.8);
      if (m.radius > 0) put(m.radius > BIG ? large : small, { x: m.x, y: m.y + 0.06, z: m.z }, 0, m.radius * (m.main ? 1 + Math.sin(time * 3.2) * 0.03 : 1), true);
    }
    for (const mesh of [...this.signs.values(), ...this.rings.flatMap((r) => [r.small, r.large])]) {
      mesh.count = counts.get(mesh) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.lay(near, dt, time, fx);
  }

  private lay(near: (x: number, z: number) => boolean, dt: number, time: number, fx: FxLayer): void {
    const { adventure } = this, { load } = adventure.missions;
    let n = 0;
    const put = (kind: ItemKind, at: Vec3, turn: number): void => {
      if (n < MOST_ITEMS) this.items.set(n, at.x, at.y, at.z, this.art.frame(kind, turn), 0, ITEM_IDS + n++);
    };
    LANTERNS.forEach(([x, z], i) => {
      if (adventure.lanterns.found.has(i) || !near(x, z)) return;
      const y = adventure.heightAt(x, z);
      put('lantern', { x, y, z }, i);
      fx.glints.push({ p: { x, y: y + 0.45, z }, color: hexToRgb('#ffb04a'), size: 46 + Math.round(Math.sin(time * 5 + i) * 3), opacity: 0.6 });
    });
    for (const { id, at: [x, z] } of adventure.relics.all) {
      if (adventure.relics.found.has(id) || !near(x, z)) continue;
      const y = adventure.heightAt(x, z);
      put('keepsake', { x, y: y + 0.1, z }, 0);
      fx.glints.push({ p: { x, y: y + 0.4, z }, color: hexToRgb('#8ae8ff'), size: 34 + Math.round(Math.sin(time * 4) * 3), opacity: 0.5 });
    }
    if (adventure.photos.flash > 0.2) fx.glints.push({ p: { ...adventure.here, y: adventure.here.y + 1.4 }, color: hexToRgb('#ffffff'), size: 150, opacity: 0.8 });
    for (const { kind, x, z } of adventure.items) {
      if (!near(x, z)) continue;
      const y = adventure.heightAt(x, z);
      put(kind, { x, y: y + 0.12 + Math.sin(time * 3 + x) * 0.06, z }, Math.floor(time * 6));
      fx.glints.push({ p: { x, y: y + 0.5, z }, color: hexToRgb(SPARK), size: 34, opacity: 0.35 });
    }
    const view = load && this.views.find((v) => v.vehicle === adventure.fleet.get(load.vehicle).vehicle);
    if (load && view?.root.visible && !view.vehicle.wrecked) {
      const top = load.kind === 'urn' ? view.vehicle.spec.size.height - 0.02 : 0.72, spots = load.kind === 'urn' ? [[0.3, -0.75], [-0.3, -0.75]] : [[0.42, -1.75], [-0.42, -1.75], [0, -1.1]];
      for (const [x, z] of spots) put(load.kind, view.point(x as number, top, z as number), 0);
      this.steam += dt * 7;
      if (load.kind === 'urn' && this.steam > 1) {
        this.steam = 0;
        fx.puff(view.point(0, top + 0.8, -0.75), { x: 0, y: 0.7, z: 0 }, STEAM, 4, 0.8);
      }
    }
    this.items.count = n;
  }
}

const Y = new Vector3(0, 1, 0);

function instances(scene: Scene, material: RawShaderMaterial, m: MeshBuilder): InstancedMesh {
  const mesh = new InstancedMesh(m.build(), material, MOST);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.layers.set(LAYER.sprite);
  scene.add(mesh);
  return mesh;
}

/** Floats over a place. */
function sign(kind: MarkKind, id: number, color: string): MeshBuilder {
  const m = new MeshBuilder(), lit: BoxStyle = { color, id, emissive: 0.8, outline: true }, dark: BoxStyle = { ...lit, color: '#1c4a54', emissive: 0.4 };
  const base = { x: 0, y: 0, z: 0 };
  switch (kind) {
    case 'story':
      m.box({ ...base, y: 0.68 }, 0.34, 0.8, 0.34, lit);
      m.box(base, 0.34, 0.3, 0.34, lit);
      break;
    case 'goal':
    case 'item':
      m.cylinder(base, 0.02, kind === 'item' ? 0.32 : 0.5, kind === 'item' ? 0.5 : 0.85, 4, lit);
      break;
    case 'gate':
      m.cylinder(base, 0.02, 0.5, 0.6, 4, lit);
      m.cylinder({ ...base, y: 0.75 }, 0.02, 0.5, 0.6, 4, lit);
      break;
    case 'shop':
      m.cylinder(base, 0.42, 0.42, 0.2, 8, dark);
      m.cylinder({ ...base, y: 0.2 }, 0.42, 0.42, 0.42, 8, lit);
      break;
    case 'house':
      m.box(base, 0.75, 0.45, 0.75, dark);
      m.cylinder({ ...base, y: 0.45 }, 0.68, 0.02, 0.5, 4, lit);
      break;
    case 'race':
      m.box({ ...base, y: -0.3 }, 0.1, 1.5, 0.1, dark);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) m.box({ x: 0.15 + i * 0.22, y: 0.52 + j * 0.22, z: 0 }, 0.22, 0.22, 0.08, (i + j) % 2 ? lit : { ...lit, color: '#f3ead0' });
      break;
    case 'pin':
      m.cylinder(base, 0.02, 0.36, 0.7, 6, lit);
      m.cylinder({ ...base, y: 0.7 }, 0.36, 0.2, 0.25, 6, lit);
      break;
    case 'metro':
      for (const x of [-0.34, 0.34]) m.box({ ...base, x }, 0.18, 0.9, 0.18, lit);
      for (const x of [-0.16, 0.16]) m.box({ ...base, x, y: 0.42 }, 0.16, 0.4, 0.16, lit);
      break;
    case 'food':
      for (let i = 0; i < 3; i++) m.cylinder({ ...base, y: i * 0.28 }, 0.32, 0.32, 0.24, 10, i % 2 ? dark : lit);
      m.box({ ...base, y: 0.84 }, 0.4, 0.08, 0.08, lit);
      break;
    case 'cinema':
      // A clapperboard, half open.
      m.box({ ...base, y: 0 }, 0.95, 0.6, 0.12, lit);
      for (let i = 0; i < 4; i++) m.box({ ...base, x: -0.36 + i * 0.24, y: 0.66 + i * 0.05 }, 0.24, 0.16, 0.12, i % 2 ? lit : dark);
      break;
    case 'fare':
      m.cylinder(base, 0.02, 0.4, 0.45, 6, lit);
      m.cylinder({ ...base, y: 0.45 }, 0.4, 0.02, 0.45, 6, lit);
      break;
  }
  return m;
}

/** A dashed circle one metre in radius, `width` across. */
function ring(color: string, width: number): MeshBuilder {
  const m = new MeshBuilder(), parts = 32;
  for (let i = 0; i < parts; i++) {
    if (i % 4 === 3) continue;
    const at = (k: number, r: number): Vec3 => ({ x: Math.sin((k / parts) * Math.PI * 2) * r, y: 0, z: Math.cos((k / parts) * Math.PI * 2) * r });
    m.face([at(i, 1 - width), at(i, 1), at(i + 1, 1), at(i + 1, 1 - width)], { color, emissive: 0.85 });
  }
  return m;
}
