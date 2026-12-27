import type { LaneGraph } from '../ai/LaneGraph';
import { addVehicle, type Disc } from '../ai/Obstacles';
import { outfitNamed } from '../characters/PeopleArt';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { PatrolBoat } from '../police/PatrolBoat';
import { PatrolCar } from '../police/PatrolCar';
import { createVehicle } from '../vehicles/Boat';
import type { Damage } from '../vehicles/Damage';
import { AS_BUILT, NO_CONTROLS, type Vehicle, type VehicleControls, type VehicleSurroundings } from '../vehicles/Vehicle';
import { vehicleSpec, type Tuning, type VehicleSpec } from '../vehicles/VehicleData';
import type { Pair } from '../world/Kit';
import type { GroundMap } from '../world/town/GroundMap';
import { FLEET, RULES, type Standing } from './MissionData';

/** What a driver has been told to do. */
export type Order =
  | { kind: 'route'; points: readonly Pair[]; next: number; top: number; loop: boolean; /** Cornering, compared with the police. */ bold: number; done: boolean; /** Pushes past the player and other mission vehicles instead of waiting for them. */ pushy?: boolean }
  /** Runs into another vehicle for as long as it can. */
  | { kind: 'ram'; target: Vehicle; top: number }
  /** Boats only: comes alongside the player. */
  | { kind: 'hunt'; top: number };

/** One vehicle that belongs to the missions. */
export interface Hand {
  readonly id: string;
  readonly vehicle: Vehicle;
  readonly outfit: number;
  readonly car: PatrolCar | null;
  readonly boat: PatrolBoat | null;
  order: Order | null;
  /** Somewhere in town, and not in store. */
  out: boolean;
  /** No longer wanted. It goes as soon as nobody can see it. */
  leaving: boolean;
  /** The player may knock it out of action by ramming it. */
  foe: boolean;
  /** Given up by its driver, and easily pushed aside. */
  loose: boolean;
  /** Seconds before another ram counts, and before its driver has his wits back. */
  shielded: number;
  dazed: number;
  /** Seconds it has been pushing against what it is after. */
  shoving: number;
}

/** A gate counts as reached this far from its middle. */
const REACHED = 11;
const STORE = 5000;

/** Vehicles for missions, waiting out of sight like the rest of the traffic. */
export function missionPool(
  physics: PhysicsWorld, surroundings: VehicleSurroundings, events: EventBus, firstId: number, tuningOf: (spec: VehicleSpec) => Tuning,
): Vehicle[] {
  return FLEET.map(({ model }, i) => {
    const id = firstId + i, spec = vehicleSpec(model), v = createVehicle(physics, spec, tuningOf(spec), surroundings, events, { x: STORE + id * 12, y: 0, z: STORE }, 0, id);
    v.wake(false);
    return v;
  });
}

/** Clear distance between two vehicles, negative while they touch. */
export function gapBetween(a: Vehicle, b: Vehicle): number {
  const p: Disc[] = [], q: Disc[] = [];
  addVehicle(p, a, 'vehicle');
  addVehicle(q, b, 'vehicle');
  return Math.min(...p.flatMap((d) => q.map((e) => Math.hypot(d.x - e.x, d.z - e.z) - d.r - e.r)));
}

/** Drives every vehicle a mission or a race brings along. */
export class Fleet {
  readonly hands: readonly Hand[];
  private near: readonly Vehicle[] = [];
  private driven: Vehicle | null = null;

  constructor(
    pool: readonly Vehicle[], lanes: LaneGraph, map: GroundMap, physics: PhysicsWorld, events: EventBus, private readonly damage: Damage,
    private readonly waterAt: (x: number, z: number) => number | null,
  ) {
    this.hands = FLEET.map(({ id, driver }, i) => {
      const vehicle = pool[i] as Vehicle, land = vehicle.spec.wheels !== null;
      return {
        id, vehicle, outfit: driver ? outfitNamed(driver) : 0, car: land ? new PatrolCar(vehicle, lanes, map, physics) : null, boat: land ? null : new PatrolBoat(vehicle, waterAt, physics),
        order: null, out: false, leaving: false, foe: false, loose: false, shielded: 0, dazed: 0, shoving: 0,
      };
    });
    events.on('vehicle:impact', ({ id, force }) => this.rammed(id, force));
  }

  get(id: string): Hand {
    const hand = this.hands.find((h) => h.id === id);
    if (!hand) throw new Error(`No mission vehicle called "${id}"`);
    return hand;
  }

  of(vehicle: Vehicle | null): Hand | undefined {
    return vehicle ? this.hands.find((h) => h.vehicle === vehicle) : undefined;
  }

  /** Stands a vehicle somewhere, as good as new. */
  place({ vehicle: id, at: [x, z], heading }: Standing): Hand {
    const hand = this.get(id), v = hand.vehicle, water = v.spec.wheels ? null : this.waterAt(x, z);
    this.damage.mend(v);
    v.fittings = AS_BUILT;
    v.place({ x, y: water === null ? 0 : water - 0.5, z }, heading);
    v.wake(true);
    (hand.car ?? hand.boat)?.reset();
    Object.assign(hand, { order: null, out: true, leaving: false, foe: false, loose: false, shielded: 0, dazed: 0, shoving: 0 } satisfies Partial<Hand>);
    v.locked = false;
    return hand;
  }

  /** Puts a driver in, who does what he is told until something stops him. */
  send(id: string, order: Order, foe = false): Hand {
    const hand = this.get(id);
    Object.assign(hand, { order, foe, loose: false, leaving: false });
    hand.vehicle.locked = true;
    if (hand.car) hand.car.bold = order.kind === 'route' ? order.bold : 1;
    return hand;
  }

  /** Not needed any more. The driver stops, and the vehicle goes when nobody is looking. */
  retire(id: string): void {
    const hand = this.get(id);
    if (!hand.out) return;
    Object.assign(hand, { order: null, leaving: true, foe: false });
    hand.vehicle.locked = false;
  }

  retireAll(): void {
    for (const { id } of this.hands) this.retire(id);
  }

  /** Back into store at once. */
  store(id: string): void {
    const { vehicle } = this.get(id);
    Object.assign(this.get(id), { order: null, out: false, leaving: false, foe: false });
    this.damage.mend(vehicle);
    vehicle.locked = false;
    vehicle.place({ x: STORE + vehicle.id * 12, y: 0, z: STORE }, 0);
    vehicle.wake(false);
  }

  storeAll(): void {
    for (const h of this.hands) if (h.out && h.vehicle !== this.driven) this.store(h.id);
  }

  /** Too badly damaged to go on. */
  beaten(id: string): boolean {
    const { vehicle } = this.get(id), { stage } = this.damage.of(vehicle);
    return stage === 'smoking' || stage === 'burning' || stage === 'wreck';
  }

  awake(id: string): boolean {
    return this.near.includes(this.get(id).vehicle);
  }

  controlsFor(vehicle: Vehicle): VehicleControls | null {
    const hand = this.of(vehicle);
    if (hand?.order) return (hand.car ?? hand.boat)?.controls ?? null;
    return hand?.loose ? NO_CONTROLS : null;
  }

  driverOf(vehicle: Vehicle): number | null {
    const hand = this.of(vehicle);
    return hand?.order ? hand.outfit : null;
  }

  step(dt: number, here: Vec3, eye: Vec3, near: readonly Vehicle[], driven: Vehicle | null, discs: readonly Disc[]): void {
    this.near = near;
    this.driven = driven;
    this.damage.braced = driven && this.hands.some((h) => h.foe && h.out && gapBetween(driven, h.vehicle) < 3) ? driven : null;
    for (const hand of this.hands) {
      if (!hand.out || hand.vehicle === driven) continue;
      hand.shielded = Math.max(0, hand.shielded - dt);
      hand.dazed = Math.max(0, hand.dazed - dt);
      // Bumper to bumper there is no room for a run-up, so pushing has to count as well.
      if (hand.foe && driven && driven.speed > 4 && this.damage.of(hand.vehicle).health > RULES.ramFloor && gapBetween(driven, hand.vehicle) < 0.4) this.damage.hurt(hand.vehicle, RULES.pushHurt * dt);
      const p = hand.vehicle.current.position;
      if (hand.leaving && Math.hypot(p.x - eye.x, p.z - eye.z) > 50) this.store(hand.id);
      if (!hand.order || !near.includes(hand.vehicle)) continue;
      if (this.beaten(hand.id)) {
        // The driver has had enough, and leaves it where it is.
        // A jeep is left out of gear: with its brakes on, two of them would wall off the road.
        hand.loose = hand.order.kind === 'ram';
        hand.order = null;
        hand.vehicle.locked = false;
      } else if (hand.dazed > 0) hand.car?.halt();
      else this.follow(hand, hand.order, here, driven, discs, dt);
    }
  }

  private follow(hand: Hand, order: Order, here: Vec3, driven: Vehicle | null, discs: readonly Disc[], dt: number): void {
    const { vehicle, car, boat } = hand, p = vehicle.current.position;
    if (order.kind === 'hunt') {
      if (!boat) return;
      boat.top = order.top;
      boat.drive(here.x, here.z, 1, driven?.speed ?? 0, dt);
      return;
    }
    if (!car) return;
    if (order.kind === 'ram') {
      // Hits, falls back, and comes again. Leaning on it for good would give nobody a chance.
      hand.shoving = Math.max(0, hand.shoving + (gapBetween(vehicle, order.target) < 1 ? dt : -dt * 0.5));
      if (hand.shoving > RULES.shoveSeconds) [hand.shoving, hand.dazed] = [0, RULES.fallBackSeconds];
      const { position: q } = order.target.current, { velocity: v } = order.target;
      car.drive({ x: q.x, z: q.z, vx: v.x, vz: v.z, hold: 0, top: order.top, quarry: order.target, ram: true }, discs, dt);
      return;
    }
    const last = !order.loop && order.next === order.points.length - 1, [x, z] = order.points[order.next] as Pair, dx = x - p.x, dz = z - p.z, away = Math.hypot(dx, dz) || 1;
    if (away < (last ? 6 : REACHED)) {
      if (last) order.done = true;
      else order.next = (order.next + 1) % order.points.length;
    }
    if (order.done) {
      car.halt();
      return;
    }
    // Only the last place is one to stop at. The rest are passed at full speed.
    const pace = last ? 0 : order.top;
    car.drive({ x, z, vx: (dx / away) * pace, vz: (dz / away) * pace, hold: last ? 3 : 0, top: order.top, quarry: null, ram: false }, this.inTheWay(vehicle, order.pushy === true, driven, discs), dt);
  }

  /**
   * What a driver has to mind. Of those it shares the road with, only the ones in front: two side by
   * side that both wait for the other would never get anywhere.
   */
  private inTheWay(v: Vehicle, pushy: boolean, driven: Vehicle | null, discs: readonly Disc[]): Disc[] {
    const p = v.current.position, sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    return discs.filter((d) => (d.owner !== driven && !this.hands.some((h) => h.vehicle === d.owner)) || (!pushy && (d.x - p.x) * sin + (d.z - p.z) * cos > v.spec.size.length / 2));
  }

  /** A good knock from the player does far more to one of these than to anybody else. */
  private rammed(id: number, force: number): void {
    const { driven } = this;
    if (!driven || force < RULES.ramFrom) return;
    for (const hand of this.hands) {
      if (!hand.foe || !hand.out || hand.shielded > 0 || (id !== driven.id && id !== hand.vehicle.id) || gapBetween(driven, hand.vehicle) > 1) continue;
      hand.shielded = 1;
      hand.dazed = hand.order?.kind === 'ram' ? 2 : 0;
      this.damage.hurt(hand.vehicle, Math.max(0, Math.min(RULES.ramHurt, this.damage.of(hand.vehicle).health - RULES.ramFloor)));
    }
  }
}
