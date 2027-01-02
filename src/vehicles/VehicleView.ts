import { Group, Mesh, Quaternion, Vector3, type BufferGeometry, type RawShaderMaterial } from 'three';
import { clamp, damp, hexToRgb, lerp, type Vec3 } from '../core/math';
import { LAYER } from '../render/PixelPipeline';
import type { LoosePart, VehicleGeometry } from './BodyKit';
import { Dents } from './Dents';
import { GRAVITY, rotate, type Vehicle } from './Vehicle';
import { COMMON, DAMAGE } from './VehicleData';

interface Fitted {
  part: LoosePart;
  meshes: Group;
  dents: Dents;
  on: boolean;
}

/** Draws one vehicle, blending between the last two physics steps, and shows its damage. */
export class VehicleView {
  readonly root = new Group();
  readonly shown: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly visible: Mesh[] = [];
  private readonly brake: Mesh;
  private readonly wheels: Group[];
  private readonly wheel: LoosePart | null;
  private readonly body: Dents;
  private readonly fitted: Fitted[];
  private readonly from = new Quaternion();
  private readonly to = new Quaternion();
  private readonly spinning = new Quaternion();
  private lean = 0;
  /** Somebody from the street is at the wheel. */
  manned = false;
  private hero = false;
  private readonly crew: Mesh | null;
  private readonly people: VehicleGeometry['crew'];

  constructor(readonly vehicle: Vehicle, geometry: VehicleGeometry, public color: string, private readonly surface: RawShaderMaterial, private readonly shadow: RawShaderMaterial) {
    this.piece(this.root, geometry.body, true);
    this.body = new Dents(geometry.body);
    this.brake = this.piece(this.root, geometry.brakeLights, false);
    const { wheel } = geometry;
    this.wheel = wheel;
    this.wheels = wheel ? vehicle.wheels.map(() => {
      const hub = new Group();
      this.piece(hub, wheel.geometry, true);
      this.root.add(hub);
      return hub;
    }) : [];
    this.fitted = geometry.parts.map((part) => {
      const meshes = new Group();
      this.piece(meshes, part.geometry, true);
      this.root.add(meshes);
      return { part, meshes, dents: new Dents(part.geometry), on: true };
    });
    this.people = geometry.crew;
    this.crew = geometry.crew && this.piece(this.root, geometry.crew.street, false);
    this.setHero(false);
  }

  /** The vehicle being driven goes in the hero layer, so it glides as smoothly as the camera. */
  setHero(hero: boolean): void {
    this.hero = hero;
    if (this.crew && this.people) this.crew.geometry = hero ? this.people.zoya : this.people.street;
    for (const mesh of this.visible) mesh.layers.set(hero ? LAYER.hero : LAYER.sprite);
  }

  /** A new coat of paint. */
  repaint(color: string): void {
    const bytes = (hex: string): number[] => hexToRgb(hex).map((c) => Math.round(c * 255));
    for (const d of [this.body, ...this.fitted.map((f) => f.dents)]) d.repaint(bytes(this.color), bytes(color));
    this.color = color;
  }

  update(alpha: number, dt: number): void {
    const { previous: a, current: b, spec } = this.vehicle;
    this.shown.x = lerp(a.position.x, b.position.x, alpha);
    this.shown.y = lerp(a.position.y, b.position.y, alpha);
    this.shown.z = lerp(a.position.z, b.position.z, alpha);
    this.root.position.set(this.shown.x, this.shown.y, this.shown.z);
    this.from.set(a.rotation.x, a.rotation.y, a.rotation.z, a.rotation.w);
    this.to.set(b.rotation.x, b.rotation.y, b.rotation.z, b.rotation.w);
    this.root.quaternion.slerpQuaternions(this.from, this.to, alpha);
    // Two wheels lean into the turn. The physics body stays upright.
    if (this.wheels.length === 2) {
      const wanted = this.vehicle.wrecked ? 0 : clamp(Math.atan((this.vehicle.turnRate * this.vehicle.speed) / (GRAVITY * COMMON.gravityScale)), -0.6, 0.6);
      this.lean = damp(this.lean, wanted, 9, dt);
      this.root.quaternion.multiply(this.spinning.setFromAxisAngle(Z, -this.lean));
    }
    this.brake.visible = this.vehicle.braking;
    if (this.crew) this.crew.visible = this.hero || (this.manned && !this.vehicle.wrecked);
    if (!spec.wheels) return;
    const { radius } = spec.wheels;
    this.vehicle.wheels.forEach((w, i) => {
      const hub = this.wheels[i] as Group;
      hub.position.set(w.x, radius + w.lift, w.z);
      hub.quaternion.setFromAxisAngle(Y, w.front ? this.vehicle.steerAngle : 0);
      hub.quaternion.multiply(this.spinning.setFromAxisAngle(X, w.spin));
    });
  }

  /** World position of a point given in the vehicle's own space, as last drawn. */
  point(x: number, y: number, z: number): Vec3 {
    const p = new Vector3(x, y, z).applyQuaternion(this.root.quaternion).add(this.root.position);
    return { x: p.x, y: p.y, z: p.z };
  }

  /** Bends the bodywork where it was hit. `at` and `way` are in world space, `way` pointing at the obstacle. */
  dent(at: Vec3, way: Vec3, force: number): void {
    const depth = Math.min(DAMAGE.dentMax, force * DAMAGE.dentPerMetre), radius = 0.55 + force * 0.05;
    const p = this.toLocal(at), l = this.turnLocal({ x: -way.x, y: 0, z: -way.z });
    this.body.press(p, l, depth, radius);
    for (const f of this.fitted) if (f.on) f.dents.press(p, l, depth, radius);
  }

  /** Takes off the part nearest to a point. Returns it, or null when nothing is left. */
  loosen(at: Vec3): LoosePart | null {
    const p = this.toLocal(at);
    let best: Fitted | null = null, least = Infinity;
    for (const f of this.fitted) {
      const { centre: c, half: h } = f.part;
      const d = Math.hypot(Math.max(0, Math.abs(p.x - c.x) - h.x), Math.max(0, Math.abs(p.y - c.y) - h.y), Math.max(0, Math.abs(p.z - c.z) - h.z));
      if (f.on && d < least) [least, best] = [d, f];
    }
    if (!best) return null;
    best.on = best.meshes.visible = false;
    return best.part;
  }

  /** Burnt-out shell. Returns everything that flies off, wheels included. */
  wreck(): LoosePart[] {
    const off = this.fitted.filter((f) => f.on).map((f) => f.part);
    for (const f of this.fitted) f.on = f.meshes.visible = false;
    this.body.scorch();
    this.wheels.forEach((hub, i) => {
      hub.visible = false;
      const w = this.vehicle.wheels[i];
      // Half of the wheels go flying. The rest are under the shell.
      if (w && this.wheel && i % 2 === 0) off.push({ ...this.wheel, centre: { x: 0, y: 0, z: 0 } });
    });
    return off;
  }

  restore(): void {
    this.body.restore();
    for (const f of this.fitted) {
      f.dents.restore();
      f.on = f.meshes.visible = true;
    }
    for (const hub of this.wheels) hub.visible = true;
  }

  /** Geometry of every part that can come off, wheels aside. */
  get partGeometries(): Set<BufferGeometry> {
    return new Set(this.fitted.map((f) => f.part.geometry));
  }

  private toLocal(p: Vec3): Vec3 {
    const c = this.vehicle.current.position;
    return this.turnLocal({ x: p.x - c.x, y: p.y - c.y, z: p.z - c.z });
  }

  private turnLocal(p: Vec3): Vec3 {
    const q = this.vehicle.current.rotation;
    return rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, p);
  }

  private piece(parent: Group, g: BufferGeometry, casts: boolean): Mesh {
    const mesh = new Mesh(g, this.surface);
    mesh.frustumCulled = false;
    this.visible.push(mesh);
    parent.add(mesh);
    if (casts) {
      // A twin on the shadow layer, because the vehicle itself may be drawn in the hero layer.
      const twin = new Mesh(g, this.shadow);
      twin.frustumCulled = false;
      twin.layers.set(LAYER.spriteShadow);
      parent.add(twin);
    }
    return mesh;
  }
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
