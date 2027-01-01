import { CITY } from '../data/city';
import menu from '../data/delhi/tapris.json';
import type { Stall } from '../world/town/Bazaar';
import { stallArea } from '../world/town/StallPlanner';
import type { Stage } from './Stage';

interface Treat {
  text: string;
  price: number;
  /** Health it gives back. */
  mend: number;
  lines: string[];
}

const MENU = menu as Record<string, Treat | undefined>;
/** From the edge of the ground it stands on. */
const REACH = 1.5;
/** Nobody drinks two at once. */
const WAIT = 4;

/** Everything at the roadside that she can stop for: tea, fruit, a haircut, a cow. */
export class Tapris {
  private readonly stalls: readonly Stall[];
  private served = 0;
  private wait = 0;

  constructor(private readonly stage: Stage) {
    this.stalls = CITY.look ? (stage.world.life?.streets.plan.stalls ?? []).filter((s) => MENU[s.kind]) : [];
  }

  step(dt: number): void {
    this.wait = Math.max(0, this.wait - dt);
  }

  get here(): Treat | null {
    const { stage } = this;
    if (stage.ride || this.wait > 0) return null;
    let best: Stall | null = null, least = REACH;
    for (const s of this.stalls) {
      const { min, max } = stallArea(s), { x, z } = stage.world.zoya.here;
      const away = Math.hypot(Math.max(min[0] - x, 0, x - max[0]), Math.max(min[1] - z, 0, z - max[1]));
      if (away < least) [best, least] = [s, away];
    }
    return (best && MENU[best.kind]) ?? null;
  }

  prompt(t: Treat): string {
    return t.price > 0 ? `${t.text}, Rs ${t.price}` : t.text;
  }

  take(t: Treat): void {
    const { stage } = this, { zoya, events } = stage.world;
    this.wait = WAIT;
    if (zoya.cash < t.price) {
      stage.news('Not even enough for this. He writes your name in a book.');
      return;
    }
    if (t.price > 0) {
      zoya.cash -= t.price;
      events.emit('cash:spent', { amount: t.price, what: t.text });
    }
    zoya.health.mend(t.mend);
    stage.news(t.lines[this.served++ % t.lines.length] as string);
  }
}
