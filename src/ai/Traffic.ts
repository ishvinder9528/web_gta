import type { EventBus } from '../core/EventBus';
import { approach, clamp, wrapAngle, type Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import cfg from '../data/traffic.json';
import type { Damage } from '../vehicles/Damage';
import type { Vehicle, VehicleControls } from '../vehicles/Vehicle';
import type { Junction } from '../world/town/RoadGraph';
import { spot, type Connector, type Lane, type LaneGraph, type Segment } from './LaneGraph';
import type { Disc } from './Obstacles';
import { leftOf, type Spot } from './Path';
import type { Signals } from './Signals';

const D = cfg.driver, POP = cfg.population;
const SAMPLE = 1.5;
const MOST_SAMPLES = 48;
/** How far drivers look for people coming the other way before they pull out. */
const PASSING_VIEW = 70;
/** Each driver thinks again every few steps; steering is worked out on every step. */
const THINK_EVERY = 3;
/** A claim held this long by someone who is not moving no longer counts. */
const PATIENCE = 25;
/** Seconds after which a driver standing about for no reason counts as an obstacle. */
const GIVEN_UP = 8;
const NARROW_MODELS = new Set(POP.narrowModels);

/** What is in the way, seen along the road ahead. */
interface Sight {
  /** Clear distance from the front bumper. */
  gap: number;
  /** Its speed along our way. */
  speed: number;
  disc: Disc | null;
}

/** One pooled vehicle and, while it has one, its driver. */
export interface Car {
  readonly vehicle: Vehicle;
  /** `free` waits out of sight, `driven` has a driver of its own, `left` stands where its driver left it. */
  state: 'free' | 'driven' | 'left';
  /** Row of the outfit table its driver wears. */
  outfit: number;
  /** The way ahead. The first entry is where it is now. */
  route: Segment[];
  /** Distance along the first entry. */
  s: number;
  target: number;
  /** Metres to the left of the line it would normally follow, now and wanted. */
  shift: number;
  shiftGoal: number;
  /** Turn it has the right to make. */
  granted: Connector | null;
  asking: Connector | null;
  /** Seconds spent asking, standing still, and pushing without moving. */
  waiting: number;
  still: number;
  stuck: number;
  /** Seconds standing still with nothing to wait for. */
  idle: number;
  reversing: number;
  /** Presses on through whatever holds it up, to undo a knot. */
  pushing: number;
  /** Creeps forward so that people in the way step aside. */
  nudging: number;
  panic: number;
  honkIn: number;
  blocker: Disc | null;
  controls: VehicleControls;
  /** The player has used it, so it stays put. */
  kept: boolean;
  /** It stands outside a house of hers, and stays there for good. */
  stored: boolean;
  alone: number;
  /** The last stop a bus called at, and seconds spent with its doors open. */
  called: string;
  doors: number;
}

const HOLD: VehicleControls = { throttle: 0, brake: 0, steer: 0, handbrake: true };

/** Everyday drivers: they keep to their lane, queue, obey the lights and get out of each other's way. */
export class Traffic {
  readonly cars: Car[];
  private readonly byVehicle = new Map<object, Car>();
  private readonly byId = new Map<number, Car>();
  private readonly claims = new Map<Junction, Car[]>();
  /** Where buses call, along each lane. */
  private readonly calls = new Map<Lane, number[]>();
  private readonly look = {
    n: 0, x: new Float32Array(MOST_SAMPLES), z: new Float32Array(MOST_SAMPLES), tx: new Float32Array(MOST_SAMPLES), tz: new Float32Array(MOST_SAMPLES),
  };
  private readonly at: Spot = spot();
  /** Share of the usual traffic that is about. */
  share = 1;
  /** Share of those who are out at this hour. */
  crowd = 1;
  private tick = 0;
  private spawnIn = 0;
  /** Everything taking up room at the moment, so nothing appears on top of it. */
  private standing: readonly Disc[] = [];

  constructor(
    readonly graph: LaneGraph, private readonly signals: Signals, pool: readonly Vehicle[], private readonly damage: Damage,
    private readonly events: EventBus, private readonly rng: Rng, private readonly outfits: number,
    /** The most vehicles in use at once. */
    public most = POP.active,
  ) {
    this.cars = pool.map((vehicle) => ({
      vehicle, state: 'free', outfit: 0, route: [], s: 0, target: 0, shift: 0, shiftGoal: 0, granted: null, asking: null,
      waiting: 0, still: 0, stuck: 0, idle: 0, reversing: 0, pushing: 0, nudging: 0, panic: 0, honkIn: 0, blocker: null, controls: HOLD, kept: false, stored: false, alone: 0, called: '', doors: 0,
    }));
    for (const car of this.cars) {
      this.byVehicle.set(car.vehicle, car);
      this.byId.set(car.vehicle.id, car);
    }
    events.on('vehicle:entered', ({ id }) => {
      const car = this.byId.get(id);
      if (!car) return;
      for (const c of this.cars) c.kept = false;
      car.kept = true;
      if (car.state === 'driven') this.abandon(car, 'robbed');
    });
    events.on('vehicle:exploded', ({ id, x, z }) => {
      const car = this.byId.get(id);
      if (car?.state === 'driven') this.leave(car);
      this.alarm(x, z, D.panicRange);
    });
    events.on('vehicle:stage', ({ id, stage }) => {
      const car = this.byId.get(id);
      if (stage === 'burning' && car?.state === 'driven') this.abandon(car, 'fire');
    });
    events.on('vehicle:impact', ({ id, force }) => {
      const car = this.byId.get(id);
      if (car?.state === 'driven' && force > 5) car.panic = Math.max(car.panic, 4);
    });
  }

  /** Buses stop here for whoever is waiting. */
  callAt(lane: Lane, s: number): void {
    this.calls.set(lane, [...(this.calls.get(lane) ?? []), s]);
  }

  /** The most a bus may do on its way to the next stop. Nobody else cares about those. */
  private forStop(car: Car, lane: Lane | null, braking: number, dt: number): number {
    if (!lane || car.panic > 0 || car.vehicle.spec.id !== 'bus') return Infinity;
    const stop = this.calls.get(lane)?.find((s) => s > car.s - 2.5), name = `${lane.id}:${stop}`;
    if (stop === undefined || car.called === name) return Infinity;
    const left = stop - car.s;
    if (left > 1.3 || car.vehicle.speed > 0.7) return Math.sqrt(2 * braking * Math.max(0, left - 0.4));
    if (car.doors === 0) this.events.emit('bus:stopped', { x: car.vehicle.current.position.x, z: car.vehicle.current.position.z });
    car.doors += dt;
    if (car.doors < D.busSeconds) return 0;
    car.doors = 0;
    car.called = name;
    return Infinity;
  }

  get active(): number {
    return this.cars.reduce((n, c) => n + (c.state === 'free' ? 0 : 1), 0);
  }

  carOf(vehicle: object): Car | undefined {
    return this.byVehicle.get(vehicle);
  }

  /** Frightens every driver within `range` of a place. */
  alarm(x: number, z: number, range: number): void {
    for (const car of this.cars) {
      const p = car.vehicle.current.position;
      if (car.state === 'driven' && Math.hypot(p.x - x, p.z - z) < range) car.panic = this.rng.range(D.panicSeconds[0] as number, D.panicSeconds[1] as number);
    }
  }

  /** What the vehicle's own driver does with the pedals. Null when nobody is at the wheel. */
  controlsFor(vehicle: Vehicle): VehicleControls | null {
    const car = this.byVehicle.get(vehicle);
    return car?.state === 'driven' ? car.controls : null;
  }

  /** `here` is the player and `eye` the middle of the view. Nothing appears or goes within sight of the eye. */
  step(dt: number, here: Vec3, eye: Vec3, discs: readonly Disc[]): void {
    this.tick++;
    this.standing = discs;
    this.population(dt, here, eye);
    this.cars.forEach((car, i) => {
      if (car.state !== 'driven') return;
      this.follow(car);
      if ((this.tick + i) % THINK_EVERY === 0) this.think(car, dt * THINK_EVERY, discs);
      if (car.state === 'driven') this.steer(car, dt);
    });
  }

  /** Fills the streets around a place at once, in plain sight. For the start of a game. */
  populate(here: Vec3, clear = 16): void {
    for (let i = 0; i < 400 && this.active < this.wanted(here); i++) this.spawn(here, here, clear);
  }

  /** Sends everyone away, apart from anything the player has used. */
  clear(): void {
    for (const car of this.cars) if (car.state !== 'free' && !car.kept && !car.stored) this.free(car);
  }

  /** Takes one vehicle off the street, whoever left it there. */
  takeAway(vehicle: Vehicle): void {
    const car = this.byVehicle.get(vehicle);
    if (car && car.state !== 'free') this.free(car);
  }

  /** Stands a vehicle of some model outside a house, for good. Null when every one of them is out. */
  hire(model: string, [x, z]: readonly [number, number], heading: number): Vehicle | null {
    const of = this.cars.filter((c) => c.vehicle.spec.id === model && !c.kept && !c.stored), car = of.find((c) => c.state === 'free') ?? of.find((c) => c.state === 'left');
    if (!car) return null;
    this.leave(car);
    car.stored = true;
    this.damage.mend(car.vehicle);
    car.vehicle.renew();
    car.vehicle.place({ x, y: 0, z }, heading);
    return car.vehicle;
  }

  // Coming and going

  private wanted(here: Vec3): number {
    return Math.min(this.most * this.share * this.crowd, Math.floor(this.graph.spotsNear(here.x, here.z, POP.spawnTo).length / 5));
  }

  private population(dt: number, here: Vec3, eye: Vec3): void {
    for (const car of this.cars) {
      if (car.state === 'free' || car.kept || car.stored) continue;
      const p = car.vehicle.current.position, unseen = Math.hypot(p.x - eye.x, p.z - eye.z) > POP.spawnFrom;
      car.alone = car.state === 'left' ? car.alone + dt : 0;
      const far = Math.hypot(p.x - here.x, p.z - here.z) > POP.despawnBeyond;
      const useless = unseen && (car.alone > POP.forgetSeconds || car.still > 40 || car.stuck > D.stuckSeconds || car.vehicle.wrecked);
      if ((far && unseen) || useless || p.y < -1) this.free(car);
    }
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return;
    this.spawnIn = 0.2;
    if (this.active < this.wanted(here)) this.spawn(here, eye, POP.spawnFrom);
  }

  private spawn(here: Vec3, eye: Vec3, clear: number): void {
    const places = this.graph.spotsNear(here.x, here.z, POP.spawnTo).filter((s) => Math.hypot(s.x - eye.x, s.z - eye.z) > clear);
    const free = this.cars.filter((c) => c.state === 'free');
    if (places.length === 0 || free.length === 0) return;
    for (let i = 0; i < 6; i++) {
      const place = this.rng.pick(places), car = this.rng.pick(free), { lane, s } = place;
      if (this.rng.next() > lane.rule.weight / 3 || !fits(car, lane)) continue;
      const crowded = this.cars.some((c) => {
        const p = c.vehicle.current.position;
        return c.state !== 'free' && Math.hypot(p.x - place.x, p.z - place.z) < POP.gap;
      });
      if (crowded || this.standing.some((d) => Math.hypot(d.x - place.x, d.z - place.z) < 5)) continue;
      const p = lane.path.at(s, this.at), speed = lane.speed * 0.8;
      this.damage.mend(car.vehicle);
      car.vehicle.place({ x: p.x, y: p.y, z: p.z }, Math.atan2(p.tx, p.tz));
      car.vehicle.wake(true);
      car.vehicle.shove({ x: p.tx * speed, y: 0, z: p.tz * speed }, { x: 0, y: 0, z: 0 });
      Object.assign(car, {
        state: 'driven', outfit: this.rng.int(0, this.outfits - 1), route: [lane], s, target: speed, shift: 0, shiftGoal: 0, granted: null, asking: null,
        waiting: 0, still: 0, stuck: 0, idle: 0, reversing: 0, pushing: 0, nudging: 0, panic: 0, honkIn: 0, blocker: null, kept: false, alone: 0, called: '', doors: 0,
      } satisfies Partial<Car>);
      this.extend(car);
      return;
    }
  }

  private free(car: Car): void {
    this.leave(car);
    car.state = 'free';
    car.vehicle.place({ x: 5000 + car.vehicle.id * 12, y: 0, z: 5000 }, 0);
    car.vehicle.wake(false);
  }

  /** The driver is gone. The vehicle stays. */
  private leave(car: Car): void {
    this.release(car);
    car.state = 'left';
    car.route = [];
    car.asking = car.blocker = null;
    car.panic = car.alone = car.still = car.stuck = car.idle = 0;
  }

  private abandon(car: Car, why: 'robbed' | 'fire'): void {
    const v = car.vehicle, p = v.current.position, h = v.heading, side = v.spec.size.width / 2 + 0.7;
    this.leave(car);
    // Out of the door away from whoever is at the driver's side.
    this.events.emit('driver:out', { x: p.x + Math.cos(h) * side, y: p.y, z: p.z - Math.sin(h) * side, heading: h, outfit: car.outfit, why });
  }

  // Finding the way

  private extend(car: Car): void {
    while (car.route.length < 4) {
      const last = car.route[car.route.length - 1] as Segment;
      car.route.push(last.kind === 'connector' ? last.to : this.choose(car, last));
    }
  }

  private choose(car: Car, lane: Lane): Connector {
    const free = lane.exits.filter((e) => !this.graph.closed.has(e.to.edge)), ways = free.length > 0 ? free : lane.exits;
    const open = ways.filter((e) => fits(car, e.to)), list = open.length > 0 ? open : ways;
    const weight = (e: Connector): number => e.to.rule.weight * (e.path.length > 0 && Math.abs(turnOf(e)) < 0.5 ? 1.7 : 1);
    let left = this.rng.next() * list.reduce((sum, e) => sum + weight(e), 0);
    return list.find((e) => (left -= weight(e)) < 0) ?? (list[0] as Connector);
  }

  /** Works out how far along it is, and moves on to the next piece of road. */
  private follow(car: Car): void {
    const p = car.vehicle.current.position;
    let here = car.route[0] as Segment;
    car.s = here.path.nearest(p.x, p.z, car.s - 3, car.s + 6);
    while (car.s >= here.path.length - 0.05) {
      car.route.shift();
      this.extend(car);
      here = car.route[0] as Segment;
      car.s = here.path.nearest(p.x, p.z, 0, 6);
      if (car.s < 0.1) break;
    }
    // The junction is free again once the tail is out of it.
    if (car.granted && here.kind === 'lane' && here === car.granted.to && car.s > car.vehicle.spec.size.length / 2 + 1) this.release(car);
  }

  private spotAhead(car: Car, distance: number): Spot {
    let s = car.s + distance;
    for (const part of car.route) {
      if (s <= part.path.length) return part.path.at(s, this.at);
      s -= part.path.length;
    }
    const last = car.route[car.route.length - 1] as Segment;
    return last.path.at(last.path.length, this.at);
  }

  // Deciding

  private think(car: Car, dt: number, discs: readonly Disc[]): void {
    const v = car.vehicle, speed = v.speed, half = v.spec.size.length / 2, here = car.route[0] as Segment, panicked = car.panic > 0;
    car.panic = Math.max(0, car.panic - dt);
    car.pushing = Math.max(0, car.pushing - dt);
    car.nudging = Math.max(0, car.nudging - dt);
    car.still = speed < 0.4 ? car.still + dt : 0;
    const braking = panicked ? D.hardBraking * 0.7 : D.braking;
    let target = this.roadSpeed(car, speed, panicked ? D.panicSpeed : 1);

    // The junction ahead.
    const lane = here.kind === 'lane' ? here : null, turn = lane ? (car.route[1] as Connector) : null;
    let waitingForTurn = false;
    if (lane && turn) {
      const left = lane.stop - car.s - half;
      if (left > -1.5 || car.granted !== turn) {
        // Only the driver at the front of a queue has a say.
        const wanted = left < (speed * speed) / (2 * braking) + 9 && !this.cars.some((c) => c !== car && c.route[0] === lane && c.s > car.s && c.s < lane.stop);
        car.asking = wanted ? turn : null;
        if (wanted) this.ask(car, lane, turn, left, speed);
        if (car.granted !== turn) {
          target = Math.min(target, Math.sqrt(2 * braking * Math.max(0, left - 0.4)));
          waitingForTurn = left < 3;
        }
      } else car.asking = null;
    } else car.asking = null;
    car.waiting = car.asking && car.granted !== car.asking && speed < 1.5 ? car.waiting + dt : 0;

    target = Math.min(target, this.forStop(car, lane, braking, dt));

    // Whatever is on the road.
    this.lookAhead(car, clamp((speed * speed) / (2 * braking) + 12, 14, 50));
    const near = this.nearby(car, discs);
    let sight = this.scan(car, near, car.shiftGoal);
    // Someone on foot and a driver can each wait for the other to go first.
    if (sight.disc?.kind === 'person' && sight.gap < D.standoff + 1 && car.still > 4) car.nudging = 1.2;
    if (car.nudging > 0) {
      target = Math.min(target, 1.3);
      sight = this.scan(car, near.filter((d) => d.kind !== 'person'), car.shiftGoal);
    }
    if (car.pushing > 0) sight = { gap: Infinity, speed: 0, disc: null };
    car.blocker = sight.gap < standoff(sight.disc) + 2.5 && sight.speed < 0.6 ? sight.disc : null;
    target = Math.min(target, followSpeed(sight, braking, panicked ? D.headway * 0.4 : D.headway, standoff(sight.disc)));
    if (car.pushing > 0) target = Math.min(target, 2);
    car.idle = speed < 0.4 && !car.asking && !car.blocker ? car.idle + dt : 0;

    if (car.shiftGoal === 0) this.considerPassing(car, discs, sight);
    else {
      // Slowly until clear of its own lane, so the corner of the bonnet does not catch.
      const p = v.current.position, out = Math.abs(leftOf(this.spotAhead(car, 0), p.x, p.z) - car.shiftGoal);
      target = Math.min(target, out > 0.5 ? 2.6 : 4.5);
      if (this.clearBeside(car, near)) car.shiftGoal = 0;
    }
    this.untangle(car);
    this.honk(car, sight, waitingForTurn, dt);

    // Trying to move and getting nowhere: something is in the way that it cannot see round.
    const pushing = target > 1.2 && speed < 0.35;
    car.stuck = pushing ? car.stuck + dt : 0;
    // So is a car that pulled out to pass something and did not have the room to finish.
    const caught = car.shiftGoal !== 0 && car.blocker?.kind === 'vehicle' && car.still > 4;
    if ((car.stuck > D.stuckSeconds || caught) && car.reversing <= 0) {
      car.reversing = 1.4;
      car.stuck = car.still = 0;
    }
    if (car.reversing > 0 && this.closeBehind(car, discs)) car.reversing = 0;
    car.target = target;
  }

  /** The most the road itself allows: limits, bends and turns still to come. */
  private roadSpeed(car: Car, speed: number, boldness: number): number {
    const reach = (speed * speed) / (2 * D.braking) + 10;
    let best = Infinity, before = -car.s;
    for (const part of car.route) {
      if (before > reach) break;
      const limit = part.speed * (part.kind === 'connector' ? Math.sqrt(boldness) : boldness);
      best = Math.min(best, Math.sqrt(limit * limit + 2 * D.braking * Math.max(0, before)));
      if (part.kind === 'lane') for (let s = Math.max(0, car.s * (before < 0 ? 1 : 0)); s < part.path.length && before + s < reach; s += 3) {
        const bend = Math.abs(part.path.bend(s));
        if (bend < 0.012) continue;
        const corner = (D.corneringG * 9.81 * boldness) / bend;
        best = Math.min(best, Math.sqrt(corner + 2 * D.braking * Math.max(0, before + s)));
      }
      before += part.path.length;
    }
    return best;
  }

  /** Asks for the junction, and gives it back if the lights change while there is still room to stop. */
  private ask(car: Car, lane: Lane, turn: Connector, left: number, speed: number): void {
    const light = this.signals.light(turn.junction, lane.arm), calm = car.panic <= 0;
    if (car.granted === turn) {
      if (calm && light !== null && light !== 'green' && left > (speed * speed) / (2 * 6) + 0.5) this.release(car);
      return;
    }
    if (calm && light !== null && light !== 'green') return;
    const taken = this.claims.get(turn.junction) ?? [];
    if (taken.some((c) => c.granted && turn.conflicts.has(c.granted) && c.still < PATIENCE)) return;
    if (!this.roomBeyond(car, turn)) return;
    if (calm) for (const other of this.cars) {
      const theirs = other.asking;
      if (other === car || other.state !== 'driven' || !theirs || other.granted === theirs || !turn.conflicts.has(theirs)) continue;
      const l = this.signals.light(theirs.junction, theirs.from.arm);
      if (l !== null && l !== 'green') continue;
      // Whoever has stood longest goes first. Otherwise the bigger road does.
      if (other.waiting > Math.max(4, car.waiting)) return;
      if (l === null && theirs.from.edge.kind.width > lane.edge.kind.width && other.vehicle.speed > 3 && car.waiting < D.giveWaySeconds) return;
    }
    this.release(car);
    car.granted = turn;
    this.claims.set(turn.junction, [...(this.claims.get(turn.junction) ?? []), car]);
  }

  private release(car: Car): void {
    if (!car.granted) return;
    const j = car.granted.junction;
    this.claims.set(j, (this.claims.get(j) ?? []).filter((c) => c !== car));
    car.granted = null;
  }

  /** Room for the whole vehicle past the junction and its crossing, so queues never block a junction. */
  private roomBeyond(car: Car, turn: Connector): boolean {
    let room = turn.to.path.length;
    for (const other of this.cars) {
      if (other === car || other.state !== 'driven') continue;
      const length = other.vehicle.spec.size.length;
      // A car that is moving off now may still have to stop, so it earns only a little credit for its speed.
      if (other.route[0] === turn.to) room = Math.min(room, other.s - length / 2 + other.vehicle.speed * 1.2);
    }
    for (const other of this.cars) if (other !== car && other.granted?.to === turn.to && other.route[0] !== turn.to) room -= other.vehicle.spec.size.length + 2;
    return room > turn.to.clear + car.vehicle.spec.size.length + 1;
  }

  // Seeing

  private lookAhead(car: Car, distance: number): void {
    const l = this.look;
    l.n = Math.min(MOST_SAMPLES, Math.ceil(distance / SAMPLE) + 1);
    for (let i = 0; i < l.n; i++) {
      const p = this.spotAhead(car, i * SAMPLE);
      l.x[i] = p.x;
      l.z[i] = p.z;
      l.tx[i] = p.tx;
      l.tz[i] = p.tz;
    }
  }

  private nearby(car: Car, discs: readonly Disc[]): Disc[] {
    const p = car.vehicle.current.position, reach = this.look.n * SAMPLE + 4;
    return discs.filter((d) => d.owner !== car.vehicle && Math.abs(d.x - p.x) < reach && Math.abs(d.z - p.z) < reach && Math.abs(d.y - p.y) < 2.2);
  }

  /** Where a disc is along the way ahead and how far to the left of it. Null when it is behind or beyond. */
  private locate(d: Disc): { along: number; left: number; k: number } | null {
    const l = this.look;
    let k = 0, least = Infinity;
    for (let i = 0; i < l.n; i++) {
      const dx = d.x - (l.x[i] as number), dz = d.z - (l.z[i] as number), q = dx * dx + dz * dz;
      if (q < least) [least, k] = [q, i];
    }
    if (least > 100) return null;
    const dx = d.x - (l.x[k] as number), dz = d.z - (l.z[k] as number), tx = l.tx[k] as number, tz = l.tz[k] as number;
    return { along: k * SAMPLE + dx * tx + dz * tz, left: dx * tz - dz * tx, k };
  }

  /** What calls for the lowest speed from a vehicle keeping `shift` metres to the left of its line. */
  private scan(car: Car, near: readonly Disc[], shift: number): Sight {
    const { width, length } = car.vehicle.spec.size, best: Sight = { gap: Infinity, speed: 0, disc: null };
    let lowest = Infinity;
    for (const d of near) {
      const at = this.locate(d);
      if (!at || at.along + d.r < length / 2 - 0.4) continue;
      const tx = this.look.tx[at.k] as number, tz = this.look.tz[at.k] as number, side = d.vx * tz - d.vz * tx;
      // People and the player may be about to step or swing across. Other drivers keep to their lanes.
      const soon = d.kind === 'traffic' ? 0 : clamp(side * 1.1, -4, 4), off = at.left - shift;
      const low = Math.min(off, off + soon) - d.r, high = Math.max(off, off + soon) + d.r;
      const room = width / 2 + (shift !== 0 ? D.passingRoom : d.kind === 'person' || d.kind === 'player' ? D.personRoom : D.sideRoom);
      if (low > room || high < -room) continue;
      const gap = at.along - d.r - length / 2;
      const speed = Math.max(0, d.vx * tx + d.vz * tz);
      const allowed = followSpeed({ gap, speed, disc: d }, D.braking, D.headway, standoff(d));
      if (allowed > lowest || (allowed === lowest && gap >= best.gap)) continue;
      lowest = allowed;
      Object.assign(best, { gap, speed, disc: d });
    }
    return best;
  }

  // Getting past things that will not move

  private considerPassing(car: Car, discs: readonly Disc[], sight: Sight): void {
    const { disc } = sight, here = car.route[0] as Segment;
    if (!disc || sight.speed > 0.3 || disc.kind === 'person') return;
    // Something with nobody in it can be passed on the move. The player gets a moment to clear the road.
    if (disc.kind !== 'vehicle' && (sight.gap > 9 || car.still < D.passAfter)) return;
    if (disc.kind === 'player' && here.kind === 'lane' && this.signals.light(here.junction, here.arm) === 'red') return;
    const them = this.byVehicle.get(disc.owner);
    // A queue is not an obstacle, but a driver who has given up is.
    if (them?.state === 'driven' && them.idle < GIVEN_UP) return;
    const road = here.kind === 'lane' ? here : here.to, w = road.edge.kind.width, half = car.vehicle.spec.size.width / 2;
    let low = Infinity, high = -Infinity;
    this.lookAhead(car, PASSING_VIEW);
    const near = this.nearby(car, discs);
    for (const d of near) {
      const at = d.owner === disc.owner ? this.locate(d) : null;
      if (!at) continue;
      low = Math.min(low, at.left - d.r);
      high = Math.max(high, at.left + d.r);
    }
    // Nobody pulls out without room to pull in again before the queue ahead.
    if (!this.roomAfter(car, near, disc.owner)) return;
    const right = low - half - D.passingRoom - 0.12, left = high + half + D.passingRoom + 0.12;
    const middle = w * road.rule.offset;
    const options = [left <= w / 2 - middle - half - 0.1 ? left : null, right >= -w / 2 - middle + half + 0.1 ? right : null];
    for (const shift of options) {
      if (shift === null) continue;
      const ahead = this.scan(car, near, shift);
      if (ahead.gap < (car.still > 9 ? 6 : 17)) continue;
      // Someone coming the other way needs the space first. After a while, they are left to slow down.
      const clear = car.still > 10 ? PASSING_VIEW / 2 : PASSING_VIEW;
      if (near.some((d) => {
        const at = this.locate(d);
        return at && at.along > 0 && at.along < clear && Math.abs(at.left - shift) < half + d.r + D.passingRoom && d.vx * (this.look.tx[at.k] as number) + d.vz * (this.look.tz[at.k] as number) < -1;
      })) continue;
      car.shiftGoal = shift;
      return;
    }
  }

  /** Whether there is a gap in its own lane, long enough for it, just past something in the way. */
  private roomAfter(car: Car, near: readonly Disc[], owner: object): boolean {
    const { width, length } = car.vehicle.spec.size;
    let end = 0, next = Infinity;
    for (const d of near) if (d.owner === owner) end = Math.max(end, (this.locate(d)?.along ?? 0) + d.r);
    for (const d of near) {
      if (d.owner === owner || d.kind === 'person') continue;
      const at = this.locate(d);
      if (at && at.along > end && Math.abs(at.left) < width / 2 + d.r) next = Math.min(next, at.along - d.r);
    }
    return next - end > length + 4;
  }

  /** Whether it can move back over: nothing beside it, or just ahead, on its usual line. */
  private clearBeside(car: Car, near: readonly Disc[]): boolean {
    const { width, length } = car.vehicle.spec.size, at = this.spotAhead(car, 0), { x, z, tx, tz } = at;
    return !near.some((d) => {
      const along = (d.x - x) * tx + (d.z - z) * tz;
      return along > -length / 2 - d.r - 0.4 && along < length / 2 + d.r + 7 && Math.abs(leftOf({ x, y: 0, z, tx, tz }, d.x, d.z)) < width / 2 + d.r + D.sideRoom;
    });
  }

  private closeBehind(car: Car, discs: readonly Disc[]): boolean {
    const v = car.vehicle, { width, length } = v.spec.size, p = v.current.position, fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    return discs.some((d) => {
      if (d.owner === v || Math.abs(d.y - p.y) > 2.2) return false;
      const dx = d.x - p.x, dz = d.z - p.z, back = -(dx * fx + dz * fz) - length / 2 - d.r;
      return back > -length / 2 && back < 0.7 && Math.abs(dx * fz - dz * fx) < width / 2 + d.r;
    });
  }

  /** Drivers waiting for each other in a ring would wait for ever, so one pushes on and the next backs off. */
  private untangle(car: Car): void {
    if (car.still < 5 || car.pushing > 0) return;
    let next: Car | undefined = car, lowest = car.vehicle.id;
    for (let i = 0; i < 12; i++) {
      next = next?.blocker ? this.byVehicle.get(next.blocker.owner) : undefined;
      if (!next || next.state !== 'driven') return;
      lowest = Math.min(lowest, next.vehicle.id);
      if (next !== car) continue;
      const rival = car.blocker ? this.byVehicle.get(car.blocker.owner) : undefined;
      if (lowest === car.vehicle.id && rival) {
        car.pushing = 2.5;
        rival.reversing = 1.2;
      }
      return;
    }
  }

  private honk(car: Car, sight: Sight, waitingForTurn: boolean, dt: number): void {
    car.honkIn -= dt;
    const held = car.blocker !== null && !waitingForTurn && car.still > D.honkAfter;
    const them = sight.disc ? this.byVehicle.get(sight.disc.owner) : undefined;
    // Nobody honks at a queue that is only waiting for the lights.
    const patient = them?.state === 'driven' && them.still < 9;
    if (car.honkIn > 0 || (!(held && !patient) && !(car.panic > 0 && sight.gap < 6))) return;
    car.honkIn = this.rng.range(D.honkEvery[0] as number, D.honkEvery[1] as number);
    this.events.emit('vehicle:horn', { id: car.vehicle.id, ...car.vehicle.current.position });
  }

  // Driving

  private steer(car: Car, dt: number): void {
    const v = car.vehicle, speed = v.speed, p = v.current.position;
    car.shift = approach(car.shift, car.shiftGoal, dt * clamp(speed * 0.5, 0.2, 2));
    const goal = this.spotAhead(car, 3.2 + v.spec.size.length * 0.18 + speed * 0.36);
    // Aim for the wanted side, not the current one, or it would creep past too slowly to get round.
    const side = car.shiftGoal === 0 ? car.shift : car.shiftGoal;
    const turn = wrapAngle(Math.atan2(goal.x + goal.tz * side - p.x, goal.z - goal.tx * side - p.z) - v.heading);
    if (car.reversing > 0) {
      car.reversing -= dt;
      car.controls = { throttle: 0, brake: 0.55, steer: clamp(-turn * 2, -1, 1), handbrake: false };
      return;
    }
    const steer = clamp(turn * 2.4, -1, 1), over = v.forwardSpeed - car.target;
    if (car.target < 0.25 && speed < 0.9) car.controls = { ...HOLD, steer: speed < 0.1 ? 0 : steer };
    else if (over > 0.35 && v.forwardSpeed > 1.1) car.controls = { throttle: 0, brake: clamp(over / 3.5, 0.08, 1), steer, handbrake: false };
    else if (over > 0.35) car.controls = { ...HOLD, steer };
    else car.controls = { throttle: over < 0 ? clamp(-over / 3, 0.12, car.panic > 0 ? 1 : 0.6) : 0, brake: 0, steer, handbrake: false };
  }
}

/** Speed that still leaves room to stop behind what is ahead. */
function followSpeed({ gap, speed, disc }: Sight, braking: number, headway: number, stand: number): number {
  if (!disc) return Infinity;
  const room = gap - stand - speed * headway;
  return room > 0 ? Math.sqrt(speed * speed + 2 * braking * room) : gap < stand * 0.7 ? 0 : speed * 0.85;
}

/** Gap to leave when stopped. Anything that may need driving round gets enough to swing out. */
const standoff = (d: Disc | null): number => (d?.kind === 'vehicle' ? D.roomToPass : d?.kind === 'player' ? D.roomToPass * 0.7 : D.standoff);

const fits = (car: Car, lane: Lane): boolean => !lane.tight || NARROW_MODELS.has(car.vehicle.spec.id);

const a = spot(), b = spot();
/** How far a turn swings round, positive to the left. */
export function turnOf(c: Connector): number {
  c.path.at(0, a);
  c.path.at(c.path.length, b);
  return Math.atan2(a.tz * b.tx - a.tx * b.tz, a.tx * b.tx + a.tz * b.tz);
}
