import RAPIER from '@dimforge/rapier3d-compat';
import { CIVILIANS, OUTFITS } from '../characters/PeopleArt';
import { Combat, type FightIntent } from '../combat/Combat';
import { Pickups } from '../combat/Pickups';
import { Shots } from '../combat/Shots';
import { Smoke } from '../combat/Smoke';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { Police, type Suspect } from '../police/Police';
import data from '../data/police.json';
import type { Damage } from '../vehicles/Damage';
import type { Vehicle, VehicleControls } from '../vehicles/Vehicle';
import type { Streets } from '../world/Area';
import { CITY } from '../data/city';
import { holyAt } from '../world/town/Holy';
import type { Conditions } from '../world/Sky';
import { Bustle } from './Bustle';
import { LaneGraph } from './LaneGraph';
import { addPerson, addVehicle, type Disc } from './Obstacles';
import { PavementGraph } from './PavementGraph';
import { Pedestrians } from './Pedestrians';
import { Signals } from './Signals';
import { Traffic } from './Traffic';
import { Visitors } from './Visitors';

/** People and vehicles brought in by missions. They share the streets with everyone else. */
export interface Guests {
  controlsFor(vehicle: Vehicle): VehicleControls | null;
  /** What whoever is at the wheel wears. */
  driverOf(vehicle: Vehicle): number | null;
  readonly people: { id: string; x: number; y: number; z: number; heading: number; outfit: number; clip: 'idle' | 'talk' | 'walk' }[];
  addTo(discs: Disc[]): void;
  step(dt: number, here: Vec3, eye: Vec3, near: readonly Vehicle[], driven: Vehicle | null, discs: readonly Disc[]): void;
}

/** Everyone in town who is not the player. Works without anything being drawn. */
export class StreetLife {
  readonly signals: Signals;
  readonly traffic: Traffic;
  readonly people: Pedestrians;
  readonly police: Police;
  readonly shots: Shots;
  readonly smoke = new Smoke();
  readonly combat: Combat;
  readonly pickups: Pickups;
  readonly visitors: Visitors;
  /** Cows, weddings, cricket and festivals, in a city that has them. */
  readonly bustle: Bustle | null = null;
  /** The hour and the day, told by whoever keeps the clock. */
  clock = { hour: 12, day: 0 };
  guests: Guests | null = null;
  readonly lanes: LaneGraph;
  readonly pavements: PavementGraph;
  private readonly discs: Disc[] = [];

  constructor(
    readonly streets: Streets, readonly physics: PhysicsWorld, events: EventBus, damage: Damage,
    pool: readonly Vehicle[], patrol: readonly Vehicle[], private readonly suspect: Suspect,
    waterAt: (x: number, z: number) => number | null, seed: number,
  ) {
    const { roads, map, plan } = streets, { player } = suspect, lanes = new LaneGraph(roads), pavements = new PavementGraph(roads, map, plan, streets.footBridges);
    this.lanes = lanes;
    this.pavements = pavements;
    this.signals = new Signals(roads);
    this.traffic = new Traffic(lanes, this.signals, pool, damage, events, new Rng(seed + 11), CIVILIANS);
    const sees = (from: Vec3, to: Vec3): boolean => {
      const d = Math.hypot(to.x - from.x, to.z - from.z);
      return d < 0.5 || (!this.smoke.hides(from, to) && physics.ray(from, { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d }, d, undefined, RAPIER.QueryFilterFlags.ONLY_FIXED) === null);
    };
    this.people = new Pedestrians(pavements, this.signals, OUTFITS, CIVILIANS, events, new Rng(seed + 12), sees, (push) => {
      if (!player.invulnerable) player.throwBy(push);
    }, undefined, data.units.officerPool);
    this.shots = new Shots(physics, events, new Rng(seed + 14), player, suspect.health, damage, this.people, streets.holy);
    this.combat = new Combat(physics, events, player, this.people, this.traffic, damage, this.shots, this.smoke, streets.holy);
    this.people.haven = (x, z) => holyAt(streets.holy, x, z) !== null;
    this.pickups = new Pickups(events, this.combat.arsenal, (x, z) => pavements.heightAt(x, z, 0));
    this.police = new Police({ streets, lanes, pavements, people: this.people, traffic: this.traffic, physics, events, damage, shots: this.shots, smoke: this.smoke, rng: new Rng(seed + 13), waterAt }, patrol, suspect);
    this.visitors = new Visitors(streets.sights, physics, map, new Rng(seed + 16), (v) => this.people.join(v, player.position));
    if (CITY.look) this.bustle = new Bustle(streets, physics, lanes, pavements, this.traffic, events, new Rng(seed + 17), (at) => this.people.join(at, { x: at.x - 2, z: at.z - 2 }));
    for (const bad of ['shot:fired', 'vehicle:exploded', 'crime:committed'] as const) events.on(bad, ({ x, z }) => this.visitors.scare(x, z));
    events.on('driver:out', ({ x, z, why }) => {
      if (why === 'robbed') events.emit('crime:committed', { kind: 'carTheft', x, z });
    });
    events.on('player:released', () => this.restart(player.position));
  }

  /** Everyone gone, and a fresh crowd around a new place. */
  restart(here: Vec3): void {
    this.police.clear();
    this.pickups.clear();
    this.combat.arsenal.current = null;
    this.traffic.clear();
    this.people.clear();
    this.visitors.clear();
    this.bustle?.clear();
    this.populate(here);
  }

  /** The ground at a place on dry land, off the bridges. */
  heightAt(x: number, z: number): number {
    return this.pavements.heightAt(x, z, 0);
  }

  populate(here: Vec3): void {
    this.traffic.populate(here);
    this.people.populate(here, this.traffic.cars.filter((c) => c.state !== 'free').map((c) => c.vehicle));
  }

  /** What whoever is at the wheel does with the pedals. Null when nobody is. */
  controlsFor(vehicle: Vehicle): VehicleControls | null {
    return this.traffic.controlsFor(vehicle) ?? this.police.controlsFor(vehicle) ?? this.guests?.controlsFor(vehicle) ?? null;
  }

  /** Zoya's side of a fight. Call before she moves. */
  fight(dt: number, intent: FightIntent, able: boolean, near: readonly Vehicle[]): void {
    this.combat.hunted = this.police.heat.tier > 0;
    this.combat.step(dt, intent, able, near);
  }

  /** `eye` is the middle of the view, `near` the vehicles that are awake. */
  step(dt: number, eye: Vec3, near: readonly Vehicle[], driven: Vehicle | null, { rain, sight, crowd, traffic }: Conditions): void {
    const { discs, police } = this, { player } = this.suspect, here = driven?.current.position ?? player.position;
    this.signals.time += dt;
    this.people.rain = rain;
    this.people.sight = police.sight = sight;
    this.people.crowd = crowd;
    this.traffic.crowd = traffic;
    discs.length = 0;
    for (const v of near) addVehicle(discs, v, v === driven ? 'player' : this.traffic.carOf(v)?.state === 'driven' || police.controlsFor(v) || this.guests?.controlsFor(v) ? 'traffic' : 'vehicle');
    this.people.addTo(discs);
    this.guests?.addTo(discs);
    this.bustle?.addTo(discs);
    if (!driven) addPerson(discs, player, player.position, player.velocity.x, player.velocity.z, 0.35, 'player');
    police.wary = this.combat.threatening;
    police.step(dt, here, eye, near, driven, discs);
    this.guests?.step(dt, here, eye, near, driven, discs);
    this.traffic.step(dt, here, eye, discs);
    const { velocity } = driven ?? player;
    this.people.step(dt, here, eye, { x: here.x, y: here.y, z: here.z, vx: velocity.x, vz: velocity.z, onFoot: driven === null && player.state !== 'swim', vehicle: driven }, near);
    this.visitors.step(dt, { here, onFoot: driven === null, menacing: this.combat.arsenal.current !== null, crowd, rain, vehicles: near });
    this.bustle?.step(dt, { here, eye, onFoot: driven === null, near, rain, ...this.clock });
    this.shots.step(dt, driven, near);
    this.smoke.step(dt);
    this.pickups.step(dt, driven ? null : player.position);
  }
}
