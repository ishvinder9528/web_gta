import type { Actor } from '../ai/Gatherings';
import type { StreetLife } from '../ai/StreetLife';
import { hexToRgb, lerp, type Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import type { EventBus } from '../core/EventBus';
import cfg from '../data/delhi/bustle.json';
import type { FxLayer } from '../render/Fx';
import type { PixelPipeline } from '../render/PixelPipeline';
import { Stock } from '../render/Stock';
import type { Plot } from './town/PlotPlanner';
import { BULBS, BUSTLE_DESIGNS, POWDERS } from './BustleArt';

const REACH = 46, CELL = 32;
/** Buildings this far towards the viewer may be see-through, and lights on them would hang in the air. */
const NEARER = 20;
const FLAG_EVERY = 9;

/** Shows the animals, the games, the processions and the festivals. */
export class BustleView {
  private readonly stock: Stock<string>;
  private readonly plots = new Map<string, Plot[]>();
  private readonly splashes: { x: number; z: number; color: number; size: number }[] = [];
  private readonly rng = new Rng(777);
  private rocketIn = 1;
  private powderIn = 1;
  private readonly rockets: { x: number; y: number; z: number; left: number; color: string }[] = [];

  constructor(private readonly life: StreetLife, pipeline: PixelPipeline, private readonly events: EventBus) {
    this.stock = new Stock(pipeline, BUSTLE_DESIGNS, 61600);
    for (const p of life.streets.plan.plots) {
      const key = `${Math.floor(p.min[0] / CELL)},${Math.floor(p.min[1] / CELL)}`;
      this.plots.set(key, [...(this.plots.get(key) ?? []), p]);
    }
  }

  update(alpha: number, dt: number, focus: Vec3, hero: Vec3, time: number, dark: number, wind: number, fx: FxLayer): void {
    const { bustle } = this.life, { stock } = this, seen = (x: number, z: number): boolean => Math.hypot(x - focus.x, z - focus.z) < REACH;
    if (!bustle) return;
    for (const a of bustle.animals.all) {
      if (!seen(a.x, a.z)) continue;
      const moving = Math.hypot(a.x - a.px, a.z - a.pz) > 1e-4, step = Math.floor(a.stride / (a.kind === 'cow' ? 0.42 : 0.3)) % 2 ? 'a' : 'b', pose = moving ? step : a.lying ? 'lie' : 'stand';
      stock.put(a.kind === 'monkey' ? `monkey${moving ? step : 'stand'}` : `${a.kind}${a.coat}${pose}`, { x: lerp(a.px, a.x, alpha), y: a.y, z: lerp(a.pz, a.z, alpha) }, a.heading);
    }
    for (const a of bustle.actors) if (a.holds && seen(a.x, a.z)) this.hold(a, alpha, dark, fx);
    for (const g of bustle.games) if (seen(g.ground.at[0], g.ground.at[1])) stock.put('ball', g.ball);
    this.kites(focus, time, wind);
    const { festival } = bustle;
    if (festival === 'diwali') this.diwali(focus, hero, time, dt, fx);
    if (festival === 'holi') this.holi(dt, fx, seen);
    else this.splashes.length = 0;
    if (festival === 'republic') this.flags(seen);
    stock.show();
  }

  private hold(a: Actor, alpha: number, dark: number, fx: FxLayer): void {
    const at = { x: lerp(a.px, a.x, alpha), y: lerp(a.py, a.y, alpha), z: lerp(a.pz, a.z, alpha) };
    if (a.holds) this.stock.put(a.holds, at, a.heading);
    if (a.holds === 'lampPole' && dark > 0.2) fx.glints.push({ p: { ...at, y: at.y + 2.3 }, color: hexToRgb('#ffe2a0'), size: 52, opacity: 0.5 });
  }

  /** Flown from roofs, so the string goes down behind something. */
  private kites(focus: Vec3, time: number, wind: number): void {
    const { rainMost, most } = cfg.kites;
    if (this.life.people.rain > rainMost) return;
    for (let i = 0; i < most; i++) {
      // Each belongs to one place, so they stay behind when she drives on.
      const cell = 46, cx = Math.floor(focus.x / cell) + (i % 3) - 1, cz = Math.floor(focus.z / cell) + Math.floor(i / 3) - 1, seed = Math.abs(Math.sin(cx * 12.99 + cz * 78.2)) * 1000;
      if (seed % 1 < 0.45) continue;
      const x = (cx + (seed % 7) / 7) * cell, z = (cz + (seed % 11) / 11) * cell, t = time * (0.5 + wind * 0.12) + seed;
      const at = { x: x + Math.sin(t * 0.7) * 2.4, y: 11.5 + Math.sin(t * 1.13) * 1.3, z: z + Math.cos(t * 0.53) * 2.2 };
      this.stock.put(`kite${Math.floor(seed) % 4}`, at, Math.sin(t) * 0.5 + 0.8, 1, Math.sin(t * 1.9) * 0.25 - 0.3);
    }
  }

  private *near(focus: Vec3, reach: number): Generator<Plot> {
    const cell = (v: number): number => Math.floor(v / CELL);
    for (let i = cell(focus.x - reach); i <= cell(focus.x + reach); i++) for (let j = cell(focus.z - reach); j <= cell(focus.z + reach); j++) yield* this.plots.get(`${i},${j}`) ?? [];
  }

  /** Strings of lights along the roofs, clay lamps along the doorsteps, and a good deal of noise. */
  private diwali(focus: Vec3, hero: Vec3, time: number, dt: number, fx: FxLayer): void {
    for (const { building: { min: [x0, z0], max: [x1, z1], height } } of this.near(focus, 40)) {
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, toViewer = (mx - hero.x + mz - hero.z) * Math.SQRT1_2, beside = Math.abs(mx - hero.x - mz + hero.z) * Math.SQRT1_2;
      if (toViewer > 0 && toViewer < NEARER && beside < 7) continue;
      const y = height + 0.06, lit = (n: number): boolean => Math.sin(time * 2.4 + n * 1.3 + x0) > -0.6;
      let n = 0;
      for (let x = x0 + 0.3; x < x1; x += 0.95) if (lit(n++)) this.stock.put(`bulb${n % BULBS.length}`, { x, y: y - Math.abs(Math.sin(n * 0.9)) * 0.28, z: z1 + 0.34 });
      for (let z = z0 + 0.3; z < z1; z += 0.95) if (lit(n++)) this.stock.put(`bulb${n % BULBS.length}`, { x: x1 + 0.34, y: y - Math.abs(Math.sin(n * 0.9)) * 0.28, z });
      for (let x = x0 + 0.5; x < x1 - 0.3; x += 1.5) this.stock.put('diya', { x, y: 0.17, z: z1 + 0.75 });
      fx.glints.push({ p: { x: mx, y: 0.5, z: z1 + 0.5 }, color: hexToRgb('#ffb04a'), size: 90, opacity: 0.34 }, { p: { x: x1, y, z: z1 }, color: hexToRgb(BULBS[Math.floor(x0) & 3] ?? '#ffd27a'), size: 74, opacity: 0.4 }, { p: { x: x0, y, z: z1 }, color: hexToRgb('#ffd27a'), size: 60, opacity: 0.35 });
    }
    this.rocketIn -= dt;
    if (this.rocketIn <= 0 && dt > 0) {
      this.rocketIn = this.rng.range(0.5, 2.2);
      const turn = this.rng.range(0, 6.3), far = this.rng.range(6, 24);
      this.rockets.push({ x: focus.x + Math.sin(turn) * far, y: 2, z: focus.z + Math.cos(turn) * far, left: this.rng.range(0.7, 1.1), color: this.rng.pick(['#ffd27a', '#ff6a8a', '#7ae8a0', '#8ab8ff', '#ffffff']) });
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i] as (typeof this.rockets)[number];
      r.left -= dt;
      r.y += 13 * dt;
      fx.burst(r, 1, '#ffcf7a', 0.5, 0.3, 2, 2);
      if (r.left > 0) continue;
      this.rockets.splice(i, 1);
      fx.burst({ x: r.x, y: r.y, z: r.z }, 46, r.color, 9, 5, 3, 7);
      fx.burst({ x: r.x, y: r.y, z: r.z }, 18, '#ffffff', 5, 6, 2, 7);
      this.events.emit('place:noise', { name: 'cracker', x: r.x, z: r.z });
    }
  }

  /** Clouds of colour over anyone who stands still, and the ground to show for it. */
  private holi(dt: number, fx: FxLayer, seen: (x: number, z: number) => boolean): void {
    this.powderIn -= dt;
    if (this.powderIn <= 0 && dt > 0) {
      this.powderIn = this.rng.range(0.15, 0.5);
      const people = this.life.people.people.filter((p) => p.active && seen(p.x, p.z) && p.mood !== 'flee' && p.mood !== 'down');
      if (people.length > 0) {
        const p = this.rng.pick(people), color = this.rng.int(0, POWDERS.length - 1), turn = this.rng.range(0, 6.3);
        for (let i = 0; i < 5; i++) fx.puff({ x: p.x, y: p.y + 0.9, z: p.z }, { x: Math.sin(turn) * 0.7, y: 0.5, z: Math.cos(turn) * 0.7 }, POWDERS[color] as string, 11, 1.3);
        this.splashes.push({ x: p.x + Math.sin(turn) * 0.5, z: p.z + Math.cos(turn) * 0.5, color, size: this.rng.range(0.5, 1.1) });
        if (this.splashes.length > 220) this.splashes.shift();
      }
    }
    for (const s of this.splashes) if (seen(s.x, s.z)) this.stock.put(`powder${s.color}`, { x: s.x, y: this.life.heightAt(s.x, s.z) + 0.012, z: s.z }, s.x * 7, s.size);
  }

  private flags(seen: (x: number, z: number) => boolean): void {
    const { from: [x1, z] , to: [x0] } = cfg.parade as unknown as { from: [number, number]; to: [number, number] };
    for (let x = x0; x <= x1; x += FLAG_EVERY) for (const side of [-1, 1]) if (seen(x, z + side * 7)) this.stock.put('pennon', { x, y: 0, z: z + side * 7 });
  }
}
