import { CITY } from '../data/city';
import type { Pair } from '../world/Kit';
import type { Stop } from '../ai/PavementGraph';
import type { Mark, Stage } from './Stage';

interface Kitchen {
  name: string;
  at: Pair;
}

const T = (CITY.sides as unknown as { tiffins?: { orders: number; find: [number, number]; speed: number; spare: number; pay: number; perHundred: number; tip: number; thanks: string[]; late: string; kitchens: Kitchen[] } }).tiffins;
const REACH = 2.6, DOOR = 2.4;

/** Hot lunches to people who live up too many stairs. On foot or on anything with wheels, but the last steps are hers. */
export class Tiffins {
  /** How many lunches have arrived warm. */
  delivered = 0;
  private orders: { door: Stop; pay: number }[] = [];
  private left = 0;
  private allowed = 1;
  private round = 0;

  constructor(private readonly stage: Stage) {}

  get running(): boolean {
    return this.orders.length > 0;
  }

  get here(): Kitchen | null {
    const { stage } = this;
    return this.running || stage.ride ? null : T?.kitchens.find((k) => stage.away(...k.at) < REACH) ?? null;
  }

  start(from: Kitchen): boolean {
    if (!T) return false;
    const { stage, stage: { world: { rng, life } } } = this, [x, z] = from.at, [least, most] = T.find, orders: typeof this.orders = [];
    const within = (reach: number): Stop[] => life.pavements.near(x, z, reach).filter((s) => s.door && s.y < 0.3 && Math.hypot(s.x - x, s.z - z) > least);
    // Where doors are few, the round goes further.
    let doors = within(most);
    for (let more = 1.25; doors.length < T.orders * 3 && more <= 2; more += 0.25) doors = within(most * more);
    let far = 0, before: Pair = [x, z];
    for (let i = 0; i < 40 && orders.length < T.orders && doors.length > 0; i++) {
      const door = rng.pick(doors);
      if (orders.some((o) => Math.hypot(o.door.x - door.x, o.door.z - door.z) < 30)) continue;
      const leg = Math.hypot(door.x - before[0], door.z - before[1]);
      far += leg;
      before = [door.x, door.z];
      orders.push({ door, pay: Math.round(T.pay + (leg / 100) * T.perHundred) });
    }
    if (orders.length === 0) return false;
    this.orders = orders;
    this.round = 0;
    this.left = this.allowed = (far * 1.35) / T.speed + T.spare * orders.length;
    stage.news(`${orders.length} lunches. They were hot a minute ago`);
    return true;
  }

  stop(): void {
    this.orders = [];
  }

  step(dt: number): void {
    const { stage } = this, next = this.orders[0];
    if (!next || !T) return;
    this.left -= dt;
    if (this.left <= 0) {
      stage.news(T.late);
      this.stop();
      return;
    }
    if (stage.ride || stage.away(next.door.x, next.door.z) > DOOR) return;
    const pay = Math.round(next.pay * (1 + T.tip * (this.left / this.allowed)));
    this.orders.shift();
    this.delivered++;
    this.round += pay;
    stage.pay(pay, 'Lunch');
    stage.news(this.orders.length > 0 ? stage.world.rng.pick(T.thanks) : `All delivered. Rs ${this.round} for the round`);
  }

  objective(): { title: string; text: string; note: string } | null {
    return this.running ? { title: 'Lunch round', text: 'Carry the next lunch to the door', note: `${this.orders.length} left` } : null;
  }

  marks(): Mark[] {
    const next = this.orders[0];
    return next ? [this.stage.mark(next.door.x, next.door.z, 'fare', 'Lunch', 1.5)] : [];
  }

  get kitchens(): Mark[] {
    return (T?.kitchens ?? []).map((k) => this.stage.mark(...k.at, 'food', k.name, 1.4, false));
  }

  clock(): { name: string; left: number; share: number } | null {
    return this.running ? { name: 'Still warm', left: this.left, share: this.left / this.allowed } : null;
  }
}
