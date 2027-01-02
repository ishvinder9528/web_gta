import type { StreetLife } from '../ai/StreetLife';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import { write } from '../core/Tongue';
import slang from '../data/delhi/slang.json';
import type { PixelPipeline } from '../render/PixelPipeline';

type Mood = 'passing' | 'road' | 'horn' | 'hit' | 'fear' | 'stall' | 'queue';

interface Bubble {
  root: HTMLElement;
  left: number;
  /** Follows whoever said it. */
  at: () => Readonly<Vec3> | null;
}

const MOST = 3, HEAD = 2.25;

/** What people in the street say, in the Hindi they say it in, over their heads. */
export class Banter {
  /** Off for players who want no words on the picture. */
  shown = true;
  private readonly bubbles: Bubble[];
  private readonly rng = new Rng(77);
  private readonly last = new Map<Mood, string>();
  private wait = 3;
  private hushed = 0;

  constructor(root: HTMLElement, private readonly life: StreetLife, private readonly pipeline: PixelPipeline, events: EventBus) {
    this.bubbles = Array.from({ length: MOST }, () => {
      const e = document.createElement('div');
      e.className = 'banter';
      e.hidden = true;
      // Street noise, which a screen reader would have to read over everything that matters.
      e.setAttribute('aria-hidden', 'true');
      root.prepend(e);
      return { root: e, left: 0, at: () => null };
    });
    events.on('person:hit', ({ id }) => this.person(id, 'hit'));
    events.on('vehicle:horn', ({ id, x, y, z }) => {
      if (this.hushed > 0 || this.rng.next() > 0.4) return;
      const car = life.traffic.cars.find((c) => c.vehicle.id === id);
      this.say('horn', () => car?.vehicle.current.position ?? { x, y, z });
    });
    for (const bad of ['shot:fired', 'vehicle:exploded'] as const) events.on(bad, () => {
      if (this.hushed > 0) return;
      const p = this.nearest(16);
      if (p) this.person(p.id, 'fear');
    });
  }

  update(dt: number, here: Readonly<Vec3>, speed: number, driving: boolean, quiet: boolean): void {
    this.here = here;
    this.hushed = Math.max(0, this.hushed - dt);
    this.wait -= dt;
    if (this.wait <= 0 && !quiet) {
      this.wait = this.rng.range(slang.every[0] as number, slang.every[1] as number);
      if (driving) {
        const p = speed > 9 ? this.nearest(9) : null;
        if (p) this.person(p.id, 'road');
      } else this.chatter();
    }
    for (const b of this.bubbles) {
      b.left -= dt;
      const at = b.left > 0 && !quiet && this.shown ? b.at() : null;
      b.root.hidden = at === null;
      if (!at) continue;
      const { x, y } = this.pipeline.over({ x: at.x, y: at.y + HEAD, z: at.z });
      b.root.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    }
  }

  private here: Readonly<Vec3> = { x: 0, y: 0, z: 0 };

  /** Somebody at a stall, in a queue, or only walking by. */
  private chatter(): void {
    const { here, rng } = this, folk = this.life.streets.plan.folk.filter((f) => Math.hypot(f.x - here.x, f.z - here.z) < slang.near);
    if (folk.length > 0 && rng.next() < 0.5) {
      const f = rng.pick(folk), queue = (this.life.streets.theatres ?? []).some((t) => Math.hypot(t.at[0] - f.x, t.at[1] - f.z) < 7);
      this.say(queue ? 'queue' : 'stall', () => ({ x: f.x, y: 0, z: f.z }));
      return;
    }
    const p = this.nearest(slang.near);
    if (p) this.person(p.id, 'passing');
  }

  private nearest(reach: number): { id: number } | null {
    const { here } = this, around = this.life.people.people.filter((p) => p.active && !p.officer && !p.out && Math.hypot(p.x - here.x, p.z - here.z) < reach);
    return around.length > 0 ? this.rng.pick(around) : null;
  }

  private person(id: number, mood: Mood): void {
    const p = this.life.people.people.find((q) => q.id === id);
    if (p && !p.officer && !p.out) this.say(mood, () => (p.active ? p : null));
  }

  private say(mood: Mood, at: Bubble['at']): void {
    const from = at();
    if (!from || Math.hypot(from.x - this.here.x, from.z - this.here.z) > 20) return;
    const b = this.bubbles.find((q) => q.left <= 0);
    if (!b) return;
    const list = slang[mood].filter((w) => w !== this.last.get(mood)), words = this.rng.pick(list);
    this.last.set(mood, words);
    write(b.root, words);
    b.at = at;
    b.left = slang.lasts;
    if (mood === 'horn' || mood === 'fear') this.hushed = 2.5;
  }
}
