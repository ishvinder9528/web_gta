import { CITY } from '../data/city';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Pair } from '../world/Kit';
import type { Order } from './Fleet';
import type { Mark, Stage } from './Stage';

const R = CITY.sides.races;
export interface RaceSpec {
  id: string;
  name: string;
  fee: number;
  prizes: number[];
  start: Pair;
  heading: number;
  /** Highest speed of each rival. */
  tops: number[];
  gates: Pair[];
}
export const RACES = R.list as unknown as RaceSpec[];
const RIVALS = ['rival1', 'rival2', 'rival3'];
/** Metres between the middles of two rivals, at the least, when they come back into the world. */
const APART = 2.5;
/** Share of its top speed that a rival keeps up while it is too far away to be simulated. */
const UNSEEN = 0.86;
/** Speed at which it comes back into the world. */
const ROLLING = 8;
/** Seconds a rival may hardly move before it gives way, and before it is helped on; and how far off it must be for that. */
const WEDGED = 2, STALLED = 6, OUT_OF_SIGHT = 50;

interface Rival {
  id: string;
  order: Extract<Order, { kind: 'route' }>;
  /** Metres it has still to go to its next gate, while out of the player's world. */
  ghost: number;
  /** Seconds it has been standing still. */
  still: number;
  finished: boolean;
}

interface Running {
  spec: RaceSpec;
  car: Vehicle;
  /** Counts down to the start, and up from there. */
  time: number;
  gate: number;
  rivals: Rival[];
  /** Seconds out of the car. */
  out: number;
}

/** Three street races against three drivers who should know better. */
export class Races {
  running: Running | null = null;
  /** Best finishing place and time in each race. */
  readonly best: Record<string, { place: number; seconds: number }> = {};

  constructor(private readonly stage: Stage) {
    const { events } = stage.world;
    for (const over of ['player:arrested', 'player:down'] as const) events.on(over, () => this.stop());
    events.on('vehicle:exploded', ({ id }) => { if (id === this.running?.car.id) this.stop(); });
  }

  /** The race whose start she is waiting at. */
  get here(): RaceSpec | null {
    const { ride } = this.stage;
    if (this.running || !ride?.spec.wheels || ride.speed > 3) return null;
    return RACES.find((r) => this.stage.away(...r.start) < 8) ?? null;
  }

  /** Held on the line until the flag drops. */
  get held(): boolean {
    return this.running !== null && this.running.time < 0;
  }

  start(spec: RaceSpec): boolean {
    const { stage } = this, { ride } = stage, { zoya, events } = stage.world;
    if (!ride || zoya.cash < spec.fee) {
      stage.news(`It costs Rs ${spec.fee} to enter`);
      return false;
    }
    zoya.cash -= spec.fee;
    events.emit('cash:spent', { amount: spec.fee, what: spec.name });
    const [x, z] = spec.start, f: Pair = [Math.sin(spec.heading), Math.cos(spec.heading)], side: Pair = [f[1], -f[0]];
    // Two by two, with her at the back on the left.
    const slot = (row: number, across: number): Pair => [x - f[0] * row * R.grid + side[0] * across, z - f[1] * row * R.grid + side[1] * across];
    stage.clear(x - f[0] * 4, z - f[1] * 4, 12, ride);
    ride.place({ x: slot(1, 2)[0], y: 0, z: slot(1, 2)[1] }, spec.heading);
    const rivals = RIVALS.map((id, i): Rival => {
      stage.fleet.place({ vehicle: id, at: slot(i === 2 ? 1 : 0, i === 0 ? 2 : -2), heading: spec.heading });
      return { id, order: { kind: 'route', points: spec.gates, next: 0, top: spec.tops[i] as number, loop: false, bold: 1.15, done: false }, ghost: 0, still: 0, finished: false };
    });
    this.running = { spec, car: ride, time: -R.countdown, gate: 0, rivals, out: 0 };
    return true;
  }

  stop(why = ''): void {
    if (!this.running) return;
    this.running = null;
    for (const id of RIVALS) this.stage.fleet.retire(id);
    if (why) this.stage.news(why);
  }

  /** Her place so far, counting from 1. */
  get place(): number {
    const { running, stage } = this;
    if (!running) return 0;
    const toGo = (next: number, x: number, z: number): number => {
      const g = running.spec.gates[Math.min(next, running.spec.gates.length - 1)] as Pair;
      return -next * 10000 + Math.hypot(g[0] - x, g[1] - z);
    };
    const { x, z } = running.car.current.position, mine = toGo(running.gate, x, z);
    return 1 + running.rivals.filter((r) => {
      const p = stage.fleet.get(r.id).vehicle.current.position;
      return r.finished || toGo(r.order.next, p.x, p.z) < mine;
    }).length;
  }

  step(dt: number): void {
    const { running, stage } = this;
    if (!running) return;
    const before = Math.ceil(-running.time), { spec } = running;
    running.time += dt;
    const left = Math.ceil(-running.time);
    if (running.time < 0) {
      if (left !== before || running.time - dt <= -R.countdown) stage.world.events.emit('race:count', { left });
      return;
    }
    if (running.time - dt < 0) {
      stage.world.events.emit('race:count', { left: 0 });
      for (const r of running.rivals) stage.fleet.send(r.id, r.order);
    }
    for (const r of running.rivals) this.drive(r, spec, dt);
    running.out = stage.ride === running.car ? 0 : running.out + dt;
    if (running.out > R.leftSeconds || running.car.wrecked) return this.stop('Out of the race');
    const gate = spec.gates[running.gate] as Pair;
    if (stage.ride !== running.car || stage.away(...gate) > R.gateRadius) return;
    const last = running.gate === spec.gates.length - 1;
    stage.world.events.emit('gate:passed', { x: gate[0], z: gate[1], last });
    if (last) this.finish(running);
    else running.gate++;
  }

  objective(): { title: string; text: string; note: string } | null {
    const { running } = this;
    if (!running) return null;
    return { title: running.spec.name, text: running.out > 0 ? 'Get back in the car' : `Place ${this.place} of ${RIVALS.length + 1}`, note: `Gate ${running.gate + 1} of ${running.spec.gates.length}` };
  }

  marks(): Mark[] {
    const { running, stage } = this;
    if (!running) return [];
    return running.spec.gates.slice(running.gate, running.gate + 2).map((g, i) => stage.mark(...g, 'gate', 'Gate', i ? 3 : 6, i === 0));
  }

  /** Rivals far away are only moved from gate to gate, because the world around them does not exist. */
  private drive(r: Rival, spec: RaceSpec, dt: number): void {
    const { fleet } = this.stage, hand = fleet.get(r.id), { vehicle } = hand;
    if (r.finished) return;
    if (r.order.done) {
      r.finished = true;
      return;
    }
    const gate = spec.gates[r.order.next] as Pair, after = spec.gates[r.order.next + 1], p = vehicle.current.position;
    const was = r.still;
    r.still = vehicle.speed < 1.8 ? r.still + dt : 0;
    // Two of them locked together at a corner: they let go one after the other.
    if (was < WEDGED && r.still >= WEDGED) hand.dazed = 0.6 + RIVALS.indexOf(r.id) * 1.2;
    if (fleet.awake(r.id) && (r.still < STALLED || this.stage.away(p.x, p.z) < OUT_OF_SIGHT)) {
      if (r.ghost > 0) this.keepApart(r);
      r.ghost = 0;
      return;
    }
    if (r.ghost === 0) r.ghost = Math.hypot(gate[0] - p.x, gate[1] - p.z) * 1.1 + 1;
    r.ghost -= r.order.top * UNSEEN * dt;
    if (r.ghost > 0) return;
    r.ghost = 0;
    if (!after) {
      r.order.done = true;
      return;
    }
    // One behind the other on the way in, so that no two are ever put in the same place.
    const from = spec.gates[r.order.next - 1] ?? spec.start, d = Math.hypot(gate[0] - from[0], gate[1] - from[1]) || 1, dx = (gate[0] - from[0]) / d, dz = (gate[1] - from[1]) / d, back = RIVALS.indexOf(r.id) * R.grid;
    vehicle.place({ x: gate[0] - dx * back, y: 0, z: gate[1] - dz * back }, Math.atan2(dx, dz));
    vehicle.shove({ x: dx * ROLLING, y: 0, z: dz * ROLLING }, { x: 0, y: 0, z: 0 });
    hand.car?.reset();
    r.order.next++;
  }

  /** They all leave the simulated world at the same spot, so two can wake up there inside each other. The later one drops back. */
  private keepApart(r: Rival): void {
    const { fleet } = this.stage, { vehicle } = fleet.get(r.id), { heading, speed } = vehicle, fx = Math.sin(heading), fz = Math.cos(heading);
    const others = RIVALS.filter((id) => id !== r.id).map((id) => fleet.get(id).vehicle.current.position), { x, y, z } = vehicle.current.position;
    const taken = (back: number): boolean => others.some((q) => Math.hypot(q.x - x + fx * back, q.z - z + fz * back) < APART);
    let back = 0;
    while (taken(back) && back < R.grid * RIVALS.length) back += R.grid;
    if (back === 0) return;
    vehicle.place({ x: x - fx * back, y, z: z - fz * back }, heading);
    vehicle.shove({ x: fx * speed, y: 0, z: fz * speed }, { x: 0, y: 0, z: 0 });
  }

  private finish(running: Running): void {
    const { stage } = this, { spec, time } = running, place = 1 + running.rivals.filter((r) => r.finished).length, was = this.best[spec.id];
    const again = was !== undefined && was.place <= place, prize = Math.round((spec.prizes[place - 1] ?? 0) * (again ? 0.5 : 1));
    this.best[spec.id] = { place: Math.min(place, was?.place ?? 9), seconds: Math.min(time, was?.seconds ?? Infinity) };
    this.stop();
    if (prize > 0) stage.pay(prize, spec.name);
    stage.news(`${['First', 'Second', 'Third', 'Last'][place - 1]} in ${spec.name}, ${time.toFixed(1)} s${prize > 0 ? `. Rs ${prize}` : '. No prize for that'}`);
  }
}
