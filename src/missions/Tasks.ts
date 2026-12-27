import { clamp } from '../core/math';
import { AS_BUILT, type Vehicle } from '../vehicles/Vehicle';
import type { Pair } from '../world/Kit';
import { gapBetween, type Fleet, type Hand } from './Fleet';
import {
  castMember, RULES, type BoardStep, type ChaseStep, type CollectStep, type DefendStep, type DeliverStep, type EscapeStep, type GoStep, type ItemKind, type SignalStep, type SteerStep, type Step,
  type TalkStep, type UseStep,
} from './MissionData';
import type { Mark, Meter, Stage } from './Stage';

/** Nothing yet, finished, or the reason it cannot be done any more. */
export type Outcome = null | 'done' | { failed: string };

/** One step of a mission while it is under way. */
export interface Task {
  step(dt: number): Outcome;
  marks(): Mark[];
  meters?(): Meter[];
  /** More to the objective, such as how many are left. */
  note?(): string;
  /** What the interact button would do here, if anything. */
  prompt?(): string;
  act?(): void;
  /** Things to pick up. */
  items?(): { kind: ItemKind; x: number; z: number }[];
}

/** Slow enough to count as having stopped. */
const STOPPED = 0.8;
const PICK_UP = 1.5;
const ALONGSIDE = 1.5;
/** Old Pim's truck is stronger than it looks. */
const TRUCK_PULL = 0.5, LURCH = 5;
const SLOWS_BEYOND = 30, WAITS_BEYOND = 45, GONE_BEYOND = 75;
/** A little slower than her boat, so a clean line loses them and a clumsy one does not. */
const LAUNCH_TOP = 14.8;

class Go implements Task {
  constructor(private readonly s: GoStep, private readonly stage: Stage) {}

  step(): Outcome {
    const { at: [x, z], radius, by } = this.s;
    return this.stage.away(x, z) < radius && this.stage.travels(by) ? 'done' : null;
  }

  marks(): Mark[] {
    return [this.stage.mark(...this.s.at, 'goal', this.s.text, Math.min(this.s.radius, 6))];
  }
}

class TalkTo implements Task {
  private begun = false;

  constructor(private readonly s: TalkStep, private readonly stage: Stage) {}

  private get at(): Pair {
    return castMember(this.s.who).at ?? [0, 0];
  }

  step(): Outcome {
    return this.begun && this.stage.talk.quiet ? 'done' : null;
  }

  marks(): Mark[] {
    return this.begun ? [] : [this.stage.mark(...this.at, 'goal', castMember(this.s.who).name)];
  }

  prompt(): string {
    return !this.begun && this.stage.away(...this.at) < 2.8 && this.stage.travels('foot') ? `Talk to ${castMember(this.s.who).name}` : '';
  }

  act(): void {
    this.begun = true;
    this.stage.talk.say(this.s.lines);
  }
}

class Board implements Task {
  private readonly vehicle: Vehicle;

  constructor({ vehicle }: BoardStep, private readonly stage: Stage) {
    this.vehicle = stage.fleet.get(vehicle).vehicle;
  }

  step(): Outcome {
    if (this.vehicle.wrecked) return { failed: `The ${this.vehicle.spec.name} is scrap.` };
    return this.stage.ride === this.vehicle ? 'done' : null;
  }

  marks(): Mark[] {
    const { x, z } = this.vehicle.current.position;
    return [this.stage.mark(x, z, 'goal', this.vehicle.spec.name, 2.4)];
  }
}

class Collect implements Task {
  private readonly left: { kind: ItemKind; name: string; at: Pair }[];

  constructor(private readonly s: CollectStep, private readonly stage: Stage) {
    this.left = [...s.items];
  }

  step(): Outcome {
    const { stage } = this;
    for (const item of [...this.left]) {
      const [x, z] = item.at;
      if (!stage.travels('foot') || stage.away(x, z) > PICK_UP) continue;
      this.left.splice(this.left.indexOf(item), 1);
      stage.world.events.emit('item:taken', { x, y: stage.heightAt(x, z), z, name: item.name });
      stage.news(`Found: ${item.name}`);
    }
    return this.left.length === 0 ? 'done' : null;
  }

  /** The nearest one has the arrow. */
  marks(): Mark[] {
    const nearest = [...this.left].sort((a, b) => this.stage.away(...a.at) - this.stage.away(...b.at))[0];
    return this.left.map((i) => this.stage.mark(...i.at, 'item', i.name, 1.4, i === nearest));
  }

  note(): string {
    return `${this.s.items.length - this.left.length} of ${this.s.items.length}`;
  }

  items(): { kind: ItemKind; x: number; z: number }[] {
    return this.left.map(({ kind, at: [x, z] }) => ({ kind, x, z }));
  }
}

class Use implements Task {
  /** Seconds of work done, or null before it has begun. */
  private done: number | null = null;

  constructor(private readonly s: UseStep, private readonly stage: Stage) {}

  private get at(): Pair {
    const p = this.s.vehicle ? this.stage.fleet.get(this.s.vehicle).vehicle.current.position : null;
    return p ? [p.x, p.z] : this.s.at ?? [0, 0];
  }

  private get ready(): boolean {
    const { stage, s } = this;
    return stage.travels(s.by ?? 'foot') && stage.away(...this.at) < s.radius && (stage.ride?.speed ?? 0) < STOPPED * 2;
  }

  step(dt: number): Outcome {
    if (this.done === null) return null;
    this.done = this.ready ? this.done + dt : null;
    return this.done !== null && this.done >= this.s.seconds ? 'done' : null;
  }

  marks(): Mark[] {
    return [this.stage.mark(...this.at, 'goal', this.s.text, Math.min(this.s.radius, 5))];
  }

  meters(): Meter[] {
    return this.done === null ? [] : [{ name: this.s.label, value: this.done / this.s.seconds, good: true }];
  }

  prompt(): string {
    return this.done === null && this.ready ? this.s.label : '';
  }

  act(): void {
    this.done = 0;
  }
}

class Deliver implements Task {
  private readonly vehicle: Vehicle;

  constructor(private readonly s: DeliverStep, private readonly stage: Stage) {
    this.vehicle = stage.fleet.get(s.vehicle).vehicle;
  }

  step(): Outcome {
    const { s: { at: [x, z], radius }, vehicle: v } = this, p = v.current.position;
    if (v.wrecked) return { failed: `The ${v.spec.name} is scrap, and so is the delivery.` };
    return this.stage.ride === v && Math.hypot(p.x - x, p.z - z) < radius && v.speed < STOPPED ? 'done' : null;
  }

  marks(): Mark[] {
    const { x, z } = this.vehicle.current.position;
    return this.stage.ride === this.vehicle ? [this.stage.mark(...this.s.at, 'goal', this.s.text, 5)] : [this.stage.mark(x, z, 'goal', this.vehicle.spec.name, 2.4)];
  }
}

/** A hidden van, and a meter that rises as she gets closer. There is no mark: finding it is the point. */
class Signal implements Task {
  private readonly hand: Hand;
  private readonly hide: SignalStep['hides'][number];
  private time = 0;
  private hinted = false;

  constructor(private readonly s: SignalStep, private readonly stage: Stage) {
    this.hide = stage.world.rng.pick(s.hides);
    stage.clear(...this.hide.at, 3);
    this.hand = stage.fleet.place({ vehicle: s.vehicle, ...this.hide });
    this.hand.vehicle.locked = true;
  }

  private get distance(): number {
    const { x, z } = this.hand.vehicle.current.position;
    return this.stage.away(x, z);
  }

  step(dt: number): Outcome {
    this.time += dt;
    if (!this.hinted && this.time > 75) {
      this.hinted = true;
      this.stage.talk.say([{ who: 'biju', text: `My other aerial says ${this.hide.near}.` }]);
    }
    return this.distance < this.s.reach ? 'done' : null;
  }

  marks(): Mark[] {
    return [];
  }

  meters(): Meter[] {
    const noise = Math.sin(this.time * 7.3) * 0.02 + Math.sin(this.time * 17.1) * 0.014;
    return [{ name: 'Signal', value: clamp(Math.max(0, 1 - this.distance / this.s.range) ** 1.25 + noise, 0.02, 1), good: true }];
  }
}

class Chase implements Task {
  private readonly vehicle: Vehicle;
  private lost = 0;

  constructor(private readonly s: ChaseStep, private readonly stage: Stage) {
    const { fleet } = stage, { vehicle } = fleet.get(s.vehicle), p = vehicle.current.position;
    this.vehicle = vehicle;
    const away = ([x, z]: Pair): number => Math.hypot(x - p.x, z - p.z), first = s.route.reduce((best, q, i) => (away(q) < away(s.route[best] as Pair) ? i : best), 0);
    fleet.send(s.vehicle, { kind: 'route', points: s.route, next: first, top: s.top, loop: true, bold: 0.9, done: false }, true);
  }

  step(dt: number): Outcome {
    if (this.stage.fleet.beaten(this.s.vehicle)) return 'done';
    const { x, z } = this.vehicle.current.position;
    this.lost = this.stage.away(x, z) > this.s.lose ? this.lost + dt : 0;
    return this.lost > RULES.awaySeconds ? { failed: 'The van got away. The breathing sounds even smugger now.' } : null;
  }

  marks(): Mark[] {
    const { x, z } = this.vehicle.current.position;
    return [this.stage.mark(x, z, 'goal', 'Jammer van', 0)];
  }

  meters(): Meter[] {
    return [{ name: 'Van', value: strength(this.stage, this.vehicle), good: false }];
  }

  note(): string {
    return this.lost > 1 ? 'It is getting away' : '';
  }
}

/** How much a foe can still take, from 1 down to the point where it gives up. */
const strength = (stage: Stage, v: Vehicle): number => clamp((stage.world.damage.of(v).health - 42) / 58, 0, 1);

/** Sees a vehicle along a road while jeeps come at it in waves. */
class Defend implements Task {
  private readonly truck: Hand;
  private readonly order: { next: number; done: boolean; top: number };
  private readonly length: number;
  private readonly waves: DefendStep['waves'];
  private load = 1;
  private apart = 0;
  private still = 0;
  /** How far off she was a step ago. */
  private away = 0;

  constructor(private readonly s: DefendStep, private readonly stage: Stage) {
    const order = { kind: 'route' as const, points: s.route, next: 0, top: s.top, loop: false, bold: 0.8, done: false, pushy: true };
    this.truck = stage.fleet.send(s.vehicle, order);
    this.truck.vehicle.fittings = { ...AS_BUILT, engine: TRUCK_PULL };
    this.order = order;
    this.length = this.remaining;
    this.waves = [...s.waves];
  }

  private get remaining(): number {
    const { x, z } = this.truck.vehicle.current.position;
    let at: Pair = [x, z], sum = 0;
    for (const p of this.s.route.slice(this.order.next)) {
      sum += Math.hypot(p[0] - at[0], p[1] - at[1]);
      at = p;
    }
    return sum;
  }

  step(dt: number): Outcome {
    const { stage, truck: { vehicle: v } } = this, { fleet } = stage, p = v.current.position;
    if (v.wrecked) return { failed: 'The truck has burnt out. Pim walked home, unaware.' };
    if (p.y < -0.6) return { failed: 'The truck is in the marsh, with the frogs.' };
    if (this.order.done) return 'done';
    const away = stage.away(p.x, p.z);
    // Pim cannot hear trouble, but he does look in the mirror.
    this.order.top = away > WAITS_BEYOND ? 0 : this.s.top * (away > SLOWS_BEYOND ? 0.5 : 1);
    // On her way back is not leaving, however long the way is.
    const far = away > WAITS_BEYOND, back = away < this.away - dt * 2;
    this.away = away;
    if (!far) this.apart = 0;
    // Held up just out of reach is half as bad as gone.
    else if (!back) this.apart += away > GONE_BEYOND ? dt : dt / 2;
    this.free(dt);
    if (this.apart > RULES.escortSeconds) return { failed: 'You left the truck on its own. Dace did not.' };
    const wave = this.waves[0];
    if (wave && 1 - this.remaining / this.length >= wave.from) {
      this.waves.shift();
      for (let i = 0; i < wave.jeeps; i++) this.sendJeep(v);
    }
    let shoving = 0;
    for (const { id, vehicle, order } of fleet.hands) if (id.startsWith('jeep') && order && fleet.awake(id) && gapBetween(vehicle, v) < 0.8) shoving++;
    // While he waits for her they only pester him: she could do nothing about it. Left in peace, he patches it up.
    if (shoving === 0) this.load = Math.min(1, this.load + RULES.patchUp * dt);
    else if (!far) this.load -= shoving * RULES.axleWear * dt;
    return this.load <= 0 ? { failed: 'The jeeps broke the truck\'s axle.' } : null;
  }

  /** Caught on a post or a wreck, it lurches back towards its lane. */
  private free(dt: number): void {
    const { vehicle: v } = this.truck, p = v.current.position;
    this.still = v.speed < 1 && this.order.top > 0 ? this.still + dt : 0;
    if (this.still < 2.5) return;
    this.still = 0;
    const lane = this.stage.world.life.lanes.spotsNear(p.x, p.z, 14).map((s) => ({ ...s, ahead: (s.x - p.x) * Math.sin(v.heading) + (s.z - p.z) * Math.cos(v.heading), off: Math.hypot(s.x - p.x, s.z - p.z) })).filter((s) => s.ahead > 4).sort((a, b) => a.off - b.off)[0];
    if (lane) v.shove({ x: ((lane.x - p.x) / lane.off) * LURCH, y: 1, z: ((lane.z - p.z) / lane.off) * LURCH }, { x: 0, y: 0, z: 0 });
  }

  /** Comes up from behind, out of sight, along the road the truck is on. */
  private sendJeep(target: Vehicle): void {
    const { fleet, world: { life, rng } } = this.stage, p = target.current.position, h = target.heading, eye = this.stage.here;
    const free = fleet.hands.find((o) => o.id.startsWith('jeep') && (!o.out || ((!o.order || !fleet.awake(o.id)) && Math.hypot(o.vehicle.current.position.x - eye.x, o.vehicle.current.position.z - eye.z) > 50)));
    const spots = life.lanes.spotsNear(p.x, p.z, 84).filter((s) => !s.lane.rule.narrow && Math.hypot(s.x - eye.x, s.z - eye.z) > 48 && Math.hypot(s.x - p.x, s.z - p.z) > 18);
    const behind = spots.filter((s) => (s.x - p.x) * Math.sin(h) + (s.z - p.z) * Math.cos(h) < 0), list = behind.length > 0 ? behind : spots;
    if (!free || list.length === 0) return;
    const { lane, s } = rng.pick(list), at = lane.path.at(s, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
    // Pointing the way it has to go, whichever side of the road that is.
    const way = Math.sign(at.tx * (p.x - at.x) + at.tz * (p.z - at.z)) || 1;
    this.stage.clear(at.x, at.z, 2);
    fleet.place({ vehicle: free.id, at: [at.x, at.z], heading: Math.atan2(at.tx * way, at.tz * way) });
    free.vehicle.shove({ x: at.tx * way * 11, y: at.y, z: at.tz * way * 11 }, { x: 0, y: 0, z: 0 });
    fleet.send(free.id, { kind: 'ram', target, top: 17.5 }, true);
  }

  marks(): Mark[] {
    const { x, z } = this.truck.vehicle.current.position, { fleet } = this.stage;
    const jeeps = fleet.hands.filter((o) => o.foe && o.order).map(({ vehicle: { current: { position: q } } }) => this.stage.mark(q.x, q.z, 'race', 'Jeep', 0, false));
    return [this.stage.mark(x, z, 'goal', 'Truck', 0), ...jeeps];
  }

  meters(): Meter[] {
    return [{ name: 'Truck', value: Math.max(0, this.load), good: true }, { name: 'Way home', value: clamp(1 - this.remaining / this.length, 0, 1), good: true }];
  }

  note(): string {
    return this.apart > 1 ? `Back to the truck! ${Math.ceil(RULES.escortSeconds - this.apart)}` : '';
  }
}

/** Shared by the two steps in which launches are after her boat. */
abstract class AtSea {
  private boarded = 0;
  private ashore = 0;
  protected readonly boat: Vehicle;

  constructor(vehicle: string, protected readonly stage: Stage) {
    this.boat = stage.fleet.get(vehicle).vehicle;
  }

  protected get fleet(): Fleet {
    return this.stage.fleet;
  }

  protected get launches(): Hand[] {
    return this.fleet.hands.filter((h) => h.order?.kind === 'hunt');
  }

  protected trouble(dt: number): Outcome {
    const { boat, stage } = this;
    if (boat.wrecked) return { failed: 'The boat is at the bottom, with the ledgers.' };
    this.ashore = stage.ride === boat ? 0 : this.ashore + dt;
    if (this.ashore > RULES.awaySeconds) return { failed: 'You left the boat, and Dace has it back.' };
    const close = this.launches.filter((h) => this.fleet.awake(h.id) && gapBetween(h.vehicle, boat) < ALONGSIDE).length;
    this.boarded = clamp(this.boarded + (close > 0 ? close * 0.24 : -0.12) * dt, 0, 1);
    return this.boarded >= 1 ? { failed: 'The harbour patrol climbed aboard. They were very wet about it.' } : null;
  }

  meters(): Meter[] {
    const list = [{ name: 'Hull', value: this.stage.world.damage.of(this.boat).health / 100, good: true }];
    return this.boarded > 0 ? [...list, { name: 'Being boarded', value: this.boarded, good: false }] : list;
  }

  note(): string {
    return this.ashore > 0 ? 'Get back in the boat' : '';
  }
}

class Steer extends AtSea implements Task {
  private next = 0;
  private readonly waiting: SteerStep['hunters'];

  constructor(private readonly s: SteerStep, stage: Stage) {
    super(s.vehicle, stage);
    this.waiting = [...s.hunters];
  }

  step(dt: number): Outcome {
    const { stage, s: { gates, radius } } = this, gate = gates[this.next] as Pair;
    for (const h of this.waiting.filter((w) => w.from <= this.next)) {
      this.waiting.splice(this.waiting.indexOf(h), 1);
      stage.clear(...h.at, 4);
      this.fleet.place(h);
      this.fleet.send(h.vehicle, { kind: 'hunt', top: LAUNCH_TOP });
    }
    if (stage.ride === this.boat && stage.away(...gate) < radius) {
      this.next++;
      stage.world.events.emit('gate:passed', { x: gate[0], z: gate[1], last: this.next === gates.length });
      if (this.next === gates.length) return 'done';
    }
    return this.trouble(dt);
  }

  marks(): Mark[] {
    return this.s.gates.slice(this.next, this.next + 2).map((g, i) => this.stage.mark(...g, 'gate', 'Channel', i ? 3 : 6, i === 0));
  }

  override note(): string {
    return super.note() || `${this.next} of ${this.s.gates.length}`;
  }
}

class Escape extends AtSea implements Task {
  private clear = 0;

  constructor(private readonly s: EscapeStep, stage: Stage) {
    super(s.vehicle, stage);
  }

  step(dt: number): Outcome {
    const { beyond, seconds } = this.s;
    const close = this.launches.some(({ vehicle: { current: { position: p } } }) => this.stage.away(p.x, p.z) < beyond);
    this.clear = close ? 0 : this.clear + dt;
    if (this.clear < seconds) return this.trouble(dt);
    for (const h of this.launches) this.fleet.retire(h.id);
    return 'done';
  }

  marks(): Mark[] {
    return [this.stage.mark(...this.s.at, 'gate', 'Up the river', 6)];
  }
}

export function begin(s: Step, stage: Stage): Task {
  switch (s.do) {
    case 'go': return new Go(s, stage);
    case 'talk': return new TalkTo(s, stage);
    case 'board': return new Board(s, stage);
    case 'collect': return new Collect(s, stage);
    case 'use': return new Use(s, stage);
    case 'deliver': return new Deliver(s, stage);
    case 'signal': return new Signal(s, stage);
    case 'chase': return new Chase(s, stage);
    case 'defend': return new Defend(s, stage);
    case 'steer': return new Steer(s, stage);
    case 'escape': return new Escape(s, stage);
  }
}
