import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import type { FxLayer } from '../render/Fx';
import type { Lamp } from '../render/PixelPipeline';
import type { LoosePart } from './BodyKit';
import type { Damage } from './Damage';
import type { Debris } from './Debris';
import type { SkidMarks } from './SkidMarks';
import { DAMAGE } from './VehicleData';
import type { VehicleView } from './VehicleView';

const FLAME = ['#ffe08a', '#ffc04a', '#ff8a32', '#e2502a'], SMOKE = ['#3a3d4c', '#4a4d5c', '#5c6070'], PALE = '#8d959c', SPARK = '#ffcf5a';
const FLASH_SECONDS = 0.35;
/** A wreck goes on smoking for this long. */
const SMOULDER = 24;

/** Everything you see when vehicles take damage: dents, parts, smoke, fire, blasts and their light. */
export class DamageView {
  /** Lights from fires and blasts, for the renderer. */
  readonly lights: Lamp[] = [];
  private readonly rng = new Rng(616);
  private readonly flashes: { at: Vec3; left: number }[] = [];
  /** Emission owed to each vehicle, so it looks the same whatever the step rate. */
  private readonly owed = new Map<VehicleView, number>();

  constructor(
    events: EventBus, private readonly views: readonly VehicleView[], private readonly damage: Damage,
    private readonly debris: Debris, private readonly fx: FxLayer, private readonly skids: SkidMarks,
    private readonly options: { flashes: boolean },
  ) {
    const find = (id: number): VehicleView | undefined => views.find((v) => v.vehicle.id === id);
    events.on('vehicle:impact', (e) => {
      const view = find(e.id), { stage } = view ? damage.of(view.vehicle) : { stage: 'sound' };
      fx.burst(e, Math.min(24, Math.round(4 + e.force * 2)), SPARK, 3.5, 3.5, 1.5);
      if (!view || view.vehicle.wrecked) return;
      if (e.force > DAMAGE.threshold) view.dent(e, { x: e.wayX, y: 0, z: e.wayZ }, e.force);
      // Once things are loose, every real knock costs another part.
      if (stage !== 'sound' && e.force > 4) this.shed(view, e);
    });
    events.on('vehicle:stage', ({ id, stage }) => {
      const view = find(id);
      if (view && stage !== 'sound') this.shed(view, view.point(0, 0.5, view.vehicle.spec.size.length / 2));
    });
    events.on('vehicle:exploded', ({ id, ...at }) => {
      const view = find(id);
      if (view) this.explode(view, at);
    });
    events.on('vehicle:renewed', ({ id }) => {
      const view = find(id);
      if (!view) return;
      debris.recall(view.partGeometries);
      view.restore();
    });
  }

  step(dt: number): void {
    this.lights.length = 0;
    for (const f of this.flashes) {
      f.left -= dt;
      if (f.left > 0) this.lights.push({ position: { ...f.at, y: f.at.y + 1.5 }, radius: 17 * (f.left / FLASH_SECONDS), color: '#ffb35a' });
    }
    while (this.flashes[0] && this.flashes[0].left <= 0) this.flashes.shift();
    for (const view of this.views) {
      if (!view.root.visible) continue;
      const c = this.damage.of(view.vehicle);
      if (c.stage !== 'smoking' && c.stage !== 'burning' && !(c.stage === 'wreck' && c.age < SMOULDER)) continue;
      const burning = c.stage === 'burning' || (c.stage === 'wreck' && c.age < 7);
      let owed = (this.owed.get(view) ?? 0) + dt * (burning ? 34 : c.stage === 'wreck' ? 5 : 11);
      const { length, height, width } = view.vehicle.spec.size, drift = view.vehicle.velocity;
      while (owed >= 1) {
        owed -= 1;
        const engine = view.point(this.rng.range(-0.3, 0.3) * width, height * 0.62, length * (burning ? this.rng.range(-0.2, 0.4) : 0.34));
        const along = { x: drift.x * 0.25, y: burning ? 2.1 : 1.1, z: drift.z * 0.25 };
        if (burning && this.rng.next() < 0.6) this.fx.puff(engine, along, this.rng.pick(FLAME), this.rng.range(5, 10), 0.42);
        else this.fx.puff({ ...engine, y: engine.y + (burning ? 0.5 : 0) }, along, burning || c.stage === 'wreck' ? this.rng.pick(SMOKE) : PALE, this.rng.range(7, 12), 1.1);
      }
      this.owed.set(view, owed);
      if (burning) this.lights.push({ position: view.point(0, height + 0.5, length * 0.2), radius: 7 + (this.options.flashes ? this.rng.range(0, 1.6) : 0.8), color: '#ff9a3c' });
    }
  }

  private shed(view: VehicleView, at: Vec3): void {
    const part = view.loosen(at);
    if (part) this.toss(view, part, 2.2, 2.6);
  }

  private toss(view: VehicleView, part: LoosePart, out: number, up: number, pose = view.vehicle.current): void {
    const v = view.vehicle.velocity, middle = view.point(part.centre.x, 0, part.centre.z), c = view.vehicle.current.position;
    const dx = middle.x - c.x + this.rng.range(-0.3, 0.3), dz = middle.z - c.z + this.rng.range(-0.3, 0.3), d = Math.hypot(dx, dz) || 1;
    const spin = (): number => this.rng.range(-4, 4);
    this.debris.spawn(part, pose, { x: v.x * 0.7 + (dx / d) * out, y: up * this.rng.range(0.7, 1.2), z: v.z * 0.7 + (dz / d) * out }, { x: spin(), y: spin(), z: spin() });
  }

  private explode(view: VehicleView, at: Vec3): void {
    const { rng, fx } = this, { vehicle } = view;
    this.debris.blast(at, DAMAGE.blastRadius, 9);
    const hubs = vehicle.wheels.filter((_, i) => i % 2 === 0);
    for (const part of view.wreck()) {
      const hub = part.round ? hubs.shift() : undefined;
      const pose = hub ? { position: view.point(hub.x, 0.4, hub.z), rotation: vehicle.current.rotation } : vehicle.current;
      this.toss(view, part, rng.range(4, 9), rng.range(6, 10), pose);
    }
    const { flashes } = this.options;
    if (flashes) this.flashes.push({ at, left: FLASH_SECONDS });
    fx.burst(at, 46, SPARK, 13, 11, 2, 14);
    // A bright heart, then a rolling ball of flame, then smoke that outlasts both.
    for (let i = 0; i < 46; i++) {
      const a = rng.range(0, Math.PI * 2), s = rng.range(0.5, 6.5), smoke = i > 26, heart = flashes && i < 8;
      const drift = { x: Math.cos(a) * s * (smoke ? 0.45 : 1), y: rng.range(0.5, smoke ? 4.5 : 5), z: Math.sin(a) * s * (smoke ? 0.45 : 1) };
      fx.puff(at, drift, heart ? '#fff3c4' : rng.pick(smoke ? SMOKE : FLAME), heart ? rng.range(18, 28) : rng.range(14, 30), heart ? 0.3 : smoke ? rng.range(1.3, 2.4) : rng.range(0.4, 0.8));
    }
    if (vehicle.spec.wheels) this.skids.scorch({ ...at, y: vehicle.current.position.y }, 2.1);
    else fx.burst(at, 40, '#cfeee6', 6, 9, 2.4);
  }
}
