import RAPIER from '@dimforge/rapier3d-compat';
import type { LaneGraph } from '../ai/LaneGraph';
import type { Disc } from '../ai/Obstacles';
import type { PavementGraph } from '../ai/PavementGraph';
import type { Pedestrians, Person } from '../ai/Pedestrians';
import type { Traffic } from '../ai/Traffic';
import type { Health } from '../characters/Health';
import { UNIFORM } from '../characters/PeopleArt';
import type { PlayerController } from '../characters/PlayerController';
import type { Shots } from '../combat/Shots';
import type { Smoke } from '../combat/Smoke';
import type { CrimeKind, EventBus } from '../core/EventBus';
import { clamp, wrapAngle, type Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import data from '../data/police.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Damage } from '../vehicles/Damage';
import type { Vehicle, VehicleControls } from '../vehicles/Vehicle';
import type { Streets } from '../world/Area';
import { Barriers } from './Barriers';
import { Constables } from './Constables';
import { Heat } from './Heat';
import { PatrolBoat } from './PatrolBoat';
import { PatrolCar } from './PatrolCar';
import { holyAt } from '../world/town/Holy';
import { findBlock } from './Roadblock';

const U = data.units, S = data.sight, J = data.jeep, O = data.officer, B = data.boat;
const FIXED = RAPIER.QueryFilterFlags.ONLY_FIXED;
/** They keep hold of where she is for this long after losing sight of her, so a lamp post does not hide her. */
const MEMORY = 1.2;
/** How close another vehicle has to be to count as what she just hit. */
const TOUCHING = 5;

/** `left` stands empty in the street; `taken` has been driven off by the player. */
export type Job = 'free' | 'chase' | 'block' | 'leave' | 'left' | 'taken';

export interface Unit {
  readonly vehicle: Vehicle;
  readonly car: PatrolCar | null;
  readonly boat: PatrolBoat | null;
  job: Job;
  /** Officers who can still get out. The driver never does. */
  crew: number;
  goal: { x: number; z: number } | null;
  goalIn: number;
  shotIn: number;
}

/** Zoya, as far as the police are concerned. */
export interface Suspect {
  player: PlayerController;
  health: Health;
  readonly coat: number;
  /** Gets her out of whatever she is driving. */
  pullOut(): void;
  /** Whether an officer has a hand on her. */
  held: boolean;
}

interface Setting {
  streets: Streets;
  lanes: LaneGraph;
  pavements: PavementGraph;
  people: Pedestrians;
  traffic: Traffic;
  physics: PhysicsWorld;
  events: EventBus;
  damage: Damage;
  shots: Shots;
  smoke: Smoke;
  rng: Rng;
  waterAt(x: number, z: number): number | null;
}

/** Decides how the police answer: who is sent, where they look, and what they are allowed to do. */
export class Police {
  readonly heat = new Heat();
  readonly units: Unit[];
  readonly shots: Shots;
  readonly barriers: Barriers;
  /** 0 to 1: how nearly she is under arrest, or out of her vehicle. */
  hold = 0;
  /** She has a gun out. */
  wary = false;
  /** Someone has paid them to look the other way. They still notice what happens to one of their own. */
  paid = false;
  /** Some officer knows exactly where she is. */
  spotted = false;
  /** She is in a holy place. They may watch the gates, but not go in, shoot or lay a hand on her. */
  private haven = false;
  private readonly constables: Constables;
  private readonly byVehicle = new Map<object, Unit>();
  private tier = 0;
  private tick = 0;
  private lost = Infinity;
  private sendIn = 0;
  private readonly nextIn = { foot: 0, cars: 0, boats: 0 };
  private blockIn = 4;
  private block: { units: Unit[]; x: number; z: number; left: number } | null = null;
  private driven: Vehicle | null = null;
  private drivenSpeed = 0;
  private crimeIn = 0;
  private volley = 0;
  /** Vehicles she drove or hit lately, and how long ago. */
  private readonly touched = new Map<number, number>();
  private near: readonly Vehicle[] = [];

  constructor(private readonly at: Setting, patrol: readonly Vehicle[], private readonly suspect: Suspect) {
    const { streets, lanes, pavements, people, physics, events, shots, rng } = at;
    this.units = patrol.map((vehicle) => ({
      vehicle, car: vehicle.spec.wheels ? new PatrolCar(vehicle, lanes, streets.map, physics) : null, boat: vehicle.spec.wheels ? null : new PatrolBoat(vehicle, at.waterAt, physics),
      job: 'free', crew: 0, goal: null, goalIn: 0, shotIn: 1,
    }));
    for (const u of this.units) this.byVehicle.set(u.vehicle, u);
    this.shots = shots;
    this.barriers = new Barriers(physics, streets.roads, lanes);
    this.constables = new Constables(people, pavements, physics, rng, (p) => this.sees({ x: p.x, y: p.y + 1.5, z: p.z }), (from) => this.fire(from), (x, z) => holyAt(streets.holy, x, z, 0.6) !== null);
    events.on('crime:reported', ({ kind, x, z }) => { if (!this.paid) this.heat.report(kind, x, z); });
    events.on('crime:committed', ({ kind, x, z }) => {
      if (kind === 'officerHurt' || (!this.paid && this.witnessed(x, z))) this.heat.report(kind, x, z);
    });
    for (const over of ['player:arrested', 'player:down'] as const) events.on(over, () => this.standDown());
    events.on('vehicle:entered', ({ id }) => this.carTaken(id));
    events.on('vehicle:left', ({ id }) => {
      this.touched.set(id, 0);
      const unit = this.units.find((u) => u.vehicle.id === id);
      if (unit) unit.job = 'left';
    });
    events.on('vehicle:impact', ({ id, force }) => {
      if (id === this.driven?.id) this.crashed(force);
    });
    events.on('vehicle:stage', ({ id, stage }) => {
      const unit = stage === 'burning' ? this.units.find((u) => u.vehicle.id === id) : undefined;
      if (unit) this.bailOut(unit);
    });
    events.on('vehicle:exploded', ({ id, x, z }) => {
      const unit = this.units.find((u) => u.vehicle.id === id);
      if (unit && unit.job !== 'taken') unit.job = 'left';
      const by = this.shots.holed.get(id);
      if (by === 'zoya' || (by !== 'police' && (this.touched.has(id) || id === this.driven?.id))) events.emit('crime:committed', { kind: 'explosion', x, z });
    });
  }

  /** Pedals for a police vehicle with someone at the wheel. */
  controlsFor(vehicle: Vehicle): VehicleControls | null {
    const u = this.byVehicle.get(vehicle);
    return u && (u.job === 'chase' || u.job === 'leave') ? (u.car ?? u.boat)?.controls ?? null : null;
  }

  /** Whether a police vehicle has a driver, and so counts as moving traffic to everyone else. */
  manned(vehicle: Vehicle): boolean {
    const job = this.byVehicle.get(vehicle)?.job;
    return job === 'chase' || job === 'leave' || job === 'block';
  }

  /** `here` is the player, `eye` the middle of the view and `near` the vehicles that are awake. Call before people move. */
  step(dt: number, here: Vec3, eye: Vec3, near: readonly Vehicle[], driven: Vehicle | null, discs: Disc[]): void {
    const { heat } = this;
    this.tick++;
    this.near = near;
    this.driven = driven;
    this.crimeIn = Math.max(0, this.crimeIn - dt);
    this.volley -= dt;
    for (const what of ['foot', 'cars', 'boats'] as const) this.nextIn[what] -= dt;
    for (const [id, ago] of this.touched) if (ago > 20) this.touched.delete(id);
      else this.touched.set(id, ago + dt);
    heat.look = { coat: this.suspect.coat, vehicle: driven?.id ?? null };
    this.haven = holyAt(this.at.streets.holy, here.x, here.z) !== null;
    const pace = this.haven ? 0 : driven ? driven.speed : this.suspect.player.speed;
    this.lookOut(dt, here);
    heat.step(dt, this.spotted, pace > 4);
    if (heat.tier !== this.tier) this.changeTier();
    this.arrest(dt, driven);
    this.suspect.held = this.hold > 0;
    this.sendIn -= dt;
    if (this.sendIn <= 0) {
      this.sendIn = 0.5;
      this.recall(here, eye);
      this.send(here, eye);
    }
    this.constables.orders = {
      tier: this.tier, haven: this.haven, gun: this.wary, spotted: this.spotted, known: heat.known, since: heat.unseen,
      vehicle: driven ? { x: here.x, z: here.z, half: driven.spec.size.width / 2, speed: driven.speed } : null,
    };
    this.drive(dt, here, driven, discs);
    this.watchBlock(dt, here, eye, driven, discs);
    this.barriers.step(dt, discs);
    this.barriers.addTo(discs);
    this.drivenSpeed = driven?.speed ?? 0;
  }

  /** They have got her, one way or another. */
  private standDown(): void {
    this.heat.clear();
    this.spotted = false;
    this.hold = 0;
    this.suspect.held = false;
    this.lost = Infinity;
    this.shots.clear();
  }

  /** Whether the lamps on a police vehicle are flashing. */
  beaconOf(vehicle: Vehicle): boolean {
    const job = this.byVehicle.get(vehicle)?.job;
    return (job === 'chase' || job === 'block') && !vehicle.wrecked;
  }

  /** Everyone goes home. For a fresh start after an arrest. */
  clear(): void {
    this.standDown();
    this.block = null;
    this.barriers.clearTrestles();
    for (const u of this.units) this.free(u);
    for (const p of this.at.people.officers) this.at.people.removeOfficer(p);
    this.changeTier();
  }

  private changeTier(): void {
    const was = this.tier, { people, traffic, events } = this.at, shut = this.heat.tier >= data.lockdown.from;
    this.tier = this.heat.tier;
    if (this.tier > 0 !== was > 0) this.constables.report(this.tier > 0);
    this.barriers.closed = shut;
    people.share = shut ? data.lockdown.people : 1;
    traffic.share = shut ? data.lockdown.traffic : 1;
    if (this.tier !== was) events.emit('heat:tier', { tier: this.tier, was });
  }

  // Seeing

  /** Whether anyone can see her, checked ten times a second. */
  private lookOut(dt: number, here: Vec3): void {
    const { heat } = this;
    this.lost += dt;
    if (heat.value > 0 && this.tick % 6 === 0 && this.inView(here)) this.lost = 0;
    this.spotted = heat.value > 0 && this.lost < MEMORY;
    if (this.spotted) heat.seenAt(here.x, here.z);
  }

  /** Share of the usual distance they can see, for the hour and the weather. */
  sight = 1;

  /** Everyone who is looking: where from, which way, and how far. Maps draw their view from this too. */
  *watchers(): Generator<{ x: number; y: number; z: number; heading: number; range: number; cone: number; near: number }> {
    for (const p of this.at.people.officers) if (!['tumble', 'down', 'reel'].includes(p.mood)) yield { x: p.x, y: p.y + 1.5, z: p.z, heading: p.heading, ...S.foot };
    for (const u of this.units) if (this.manned(u.vehicle) && !u.vehicle.wrecked && this.near.includes(u.vehicle)) {
      const p = u.vehicle.current.position;
      yield { x: p.x, y: p.y + 1.6, z: p.z, heading: u.vehicle.heading, ...S.vehicle };
    }
  }

  /** Share of their range at which they would know her. In different clothes she has to come much closer before anyone is sure. */
  get sightShare(): number {
    return (this.heat.disguised && !this.spotted ? S.disguised : 1) * this.sight;
  }

  private inView(here: Vec3): boolean {
    const share = this.sightShare;
    for (const w of this.watchers()) {
      const dx = here.x - w.x, dz = here.z - w.z, d = Math.hypot(dx, dz);
      if (d > w.range * share) continue;
      if (d > w.near * share && Math.abs(wrapAngle(Math.atan2(dx, dz) - w.heading)) > (w.cone * Math.PI) / 180) continue;
      if (this.sees(w)) return true;
    }
    return false;
  }

  /** Nothing solid between a place and her. */
  private sees(from: Vec3): boolean {
    const p = (this.driven?.current ?? this.suspect.player).position, to = { x: p.x, y: p.y + 1.2, z: p.z };
    const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    return d < 0.5 || (!this.at.smoke.hides(from, to) && this.at.physics.ray(from, { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d }, d - 0.3, undefined, FIXED) === null);
  }

  private witnessed(x: number, z: number): boolean {
    for (const w of this.watchers()) if (Math.hypot(w.x - x, w.z - z) < S.crimeRange * this.sight && this.sees(w)) return true;
    return false;
  }

  // Crimes only the police rules know about

  private crashed(force: number): void {
    const v = this.driven;
    if (!v || force < 5) return;
    const p = v.current.position;
    const hit = this.near.find((o) => o !== v && Math.hypot(o.current.position.x - p.x, o.current.position.z - p.z) < TOUCHING + (o.spec.size.length - 4) / 2);
    if (!hit) return;
    this.touched.set(hit.id, 0);
    if (this.crimeIn > 0) return;
    let kind: CrimeKind | null = null;
    // Once they are ramming her, a collision proves nothing.
    if (this.manned(hit)) kind = this.tier < J.ramFrom && this.drivenSpeed > hit.speed ? 'policeRammed' : null;
    else if (this.at.traffic.carOf(hit)?.state === 'driven' && this.drivenSpeed > 5) kind = 'ramming';
    if (!kind) return;
    this.crimeIn = 1.5;
    this.at.events.emit('crime:committed', { kind, x: p.x, z: p.z });
  }

  private carTaken(id: number): void {
    const unit = this.units.find((u) => u.vehicle.id === id);
    if (!unit) return;
    const { x, z } = unit.vehicle.current.position, out = this.bailOut(unit);
    unit.job = 'taken';
    if (!out) return;
    this.at.events.emit('crime:committed', { kind: 'officerHurt', x, z });
  }

  /** The driver gets out in a hurry and leaves it standing. False if there was none. */
  private bailOut(unit: Unit): boolean {
    const v = unit.vehicle, p = v.current.position, side = v.spec.size.width / 2 + 0.7;
    if (!this.manned(v) || !unit.car) return false;
    unit.job = 'left';
    this.at.people.addOfficer(p.x + Math.cos(v.heading) * side, p.y, p.z - Math.sin(v.heading) * side, UNIFORM.constable, false, true);
    return true;
  }

  // Arrest

  private arrest(dt: number, driven: Vehicle | null): void {
    const hands = this.constables.holding, { player, health } = this.suspect;
    this.constables.holding = 0;
    if (hands === 0 || player.invulnerable || health.down) {
      this.hold = player.invulnerable ? 0 : Math.max(0, this.hold - dt * 0.8);
      return;
    }
    this.hold += (dt * Math.min(2, hands)) / (driven ? O.pullSeconds : O.arrestSeconds);
    if (this.hold < 1) return;
    this.hold = 0.2;
    if (driven) {
      this.suspect.pullOut();
      this.at.events.emit('player:pulled', {});
    } else this.at.events.emit('player:arrested', { tier: this.tier });
  }

  private fire(from: Vec3, ignore = 0): void {
    // They take turns, so a crowd of officers is frightening but not a firing squad.
    if (this.volley > 0 || this.haven) return;
    const { player } = this.suspect, body = this.driven?.current.position ?? player.position, v = this.driven?.velocity ?? player.velocity;
    const t = Math.hypot(body.x - from.x, body.z - from.z) / data.shot.speed;
    // Aims a little ahead of a runner, but not far enough to be unfair.
    this.volley = data.shot.between;
    this.shots.fire(from, { x: body.x + v.x * t * 0.7, y: body.y + (this.driven ? 0.7 : 1), z: body.z + v.z * t * 0.7 }, ignore, Math.hypot(v.x, v.z));
    this.at.people.scare(from.x, from.z, 18);
    this.at.traffic.alarm(from.x, from.z, 22);
  }

  // Sending people

  private count(job: Job, cars: boolean): number {
    return this.units.reduce((n, u) => n + (u.job === job && (u.car !== null) === cars ? 1 : 0), 0);
  }

  private send(here: Vec3, eye: Vec3): void {
    const { tier, at: { people } } = this, officers = people.officers.filter((p) => !p.out).length;
    if (tier === 0) {
      if (people.most > 8 && officers < U.beat) this.sendOfficer(here, eye, false);
      return;
    }
    // Reinforcements come to where she was seen. Once the trail is cold there is nobody left to call.
    if (this.heat.unseen > U.freshSeconds) return;
    const due = (what: keyof Police['nextIn'], wanted: boolean, go: () => boolean): void => {
      // One at a time, so knocking a jeep out of the chase buys some breathing space.
      if (wanted && this.nextIn[what] <= 0 && go()) this.nextIn[what] = U.everySeconds;
    };
    due('foot', officers < (U.foot[tier] as number), () => this.sendOfficer(here, eye, true));
    due('cars', this.count('chase', true) < (U.jeeps[tier] as number), () => this.sendCar(here, eye));
    due('boats', this.count('chase', false) < (U.boats[tier] as number), () => this.sendBoat(here, eye));
  }

  private sendOfficer(here: Vec3, eye: Vec3, onDuty: boolean): boolean {
    const places = this.at.pavements.near(here.x, here.z, onDuty ? 62 : U.spawnTo).filter((s) => !s.door && Math.hypot(s.x - eye.x, s.z - eye.z) > (onDuty ? 36 : U.spawnFrom));
    if (places.length === 0) return false;
    const { x, y, z } = this.at.rng.pick(places), armed = this.tier >= O.armedFrom;
    return this.at.people.addOfficer(x, y, z, armed ? UNIFORM.armed : UNIFORM.constable, armed, onDuty) !== null;
  }

  private sendCar(here: Vec3, eye: Vec3): boolean {
    const u = this.units.find((o) => o.job === 'free' && o.car), { rng, lanes } = this.at;
    const places = lanes.spotsNear(here.x, here.z, U.carsWithin).filter((s) => !s.lane.rule.narrow && !lanes.closed.has(s.lane.edge) && Math.hypot(s.x - eye.x, s.z - eye.z) > U.spawnFrom && !this.occupied(s.x, s.z, 7));
    if (!u || places.length === 0) return false;
    const { lane, s } = rng.pick(places), p = lane.path.at(s, { x: 0, y: 0, z: 0, tx: 0, tz: 1 });
    this.place(u, p, Math.atan2(p.tx, p.tz), 'chase');
    u.vehicle.shove({ x: p.tx * 8, y: 0, z: p.tz * 8 }, { x: 0, y: 0, z: 0 });
    u.crew = this.tier >= O.armedFrom ? 2 : 1;
    return true;
  }

  private sendBoat(here: Vec3, eye: Vec3): boolean {
    const u = this.units.find((o) => o.job === 'free' && o.boat), { rng, waterAt } = this.at;
    if (!u) return false;
    for (let i = 0; i < 12; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(U.spawnFrom, U.spawnTo), x = here.x + Math.cos(a) * d, z = here.z + Math.sin(a) * d;
      const afloat = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dz]) => waterAt(x + (dx as number), z + (dz as number)) !== null);
      if (!afloat || Math.hypot(x - eye.x, z - eye.z) < U.spawnFrom || this.occupied(x, z, 8) || !this.withinMap(x, z)) continue;
      this.place(u, { x, y: (waterAt(x, z) as number) - 0.5, z }, Math.atan2(here.x - x, here.z - z), 'chase');
      return true;
    }
    return false;
  }

  private withinMap(x: number, z: number): boolean {
    const { min, max } = this.at.streets.map.bounds;
    return x > min[0] + 90 && x < max[0] - 90 && z > min[1] + 90 && z < max[1] - 90;
  }

  private occupied(x: number, z: number, reach: number): boolean {
    return this.near.some((v) => Math.hypot(v.current.position.x - x, v.current.position.z - z) < reach);
  }

  private place(u: Unit, at: Vec3, heading: number, job: Job): void {
    this.at.damage.mend(u.vehicle);
    u.vehicle.place(at, heading);
    u.vehicle.wake(true);
    (u.car ?? u.boat)?.reset();
    Object.assign(u, { job, crew: 0, goal: null, goalIn: 0, shotIn: 1.5 });
  }

  private free(u: Unit): void {
    if (u.vehicle === this.driven) return;
    u.job = 'free';
    u.vehicle.place({ x: 5000 + u.vehicle.id * 12, y: 0, z: 5000 }, 0);
    u.vehicle.wake(false);
  }

  /** Takes back anyone out of sight who is too far off to matter, or not needed any more. */
  private recall(here: Vec3, eye: Vec3): void {
    const { people } = this.at, spare = this.count('chase', true) - (U.jeeps[this.tier] as number), boats = this.count('chase', false) - (U.boats[this.tier] as number);
    const gone = (x: number, z: number): boolean => Math.hypot(x - eye.x, z - eye.z) > U.spawnFrom;
    let extra = people.officers.length - (this.tier === 0 ? U.beat : 99);
    for (const p of people.officers) {
      if (!gone(p.x, p.z) || (!p.out && Math.hypot(p.x - here.x, p.z - here.z) < U.recallBeyond && extra <= 0)) continue;
      extra--;
      this.constables.forget(p);
      people.removeOfficer(p);
    }
    // The furthest away are the first to be stood down.
    const away = (u: Unit): number => Math.hypot(u.vehicle.current.position.x - here.x, u.vehicle.current.position.z - here.z);
    const chasing = this.units.filter((u) => u.job === 'chase').sort((a, b) => away(b) - away(a));
    chasing.filter((u) => u.car).slice(0, Math.max(0, spare)).forEach((u) => { u.job = 'leave'; });
    chasing.filter((u) => u.boat).slice(0, Math.max(0, boats)).forEach((u) => { u.job = 'leave'; });
    for (const u of this.units) {
      if (u.job === 'free' || u.vehicle === this.driven) continue;
      const { x, z } = u.vehicle.current.position;
      if (!gone(x, z)) continue;
      if (away(u) > U.recallBeyond || u.job === 'leave' || (u.vehicle.wrecked && u.job !== 'taken')) this.free(u);
    }
  }

  // Driving

  private drive(dt: number, here: Vec3, driven: Vehicle | null, discs: readonly Disc[]): void {
    let place = 0;
    const v = driven?.velocity ?? this.suspect.player.velocity;
    for (const u of this.units) {
      if (u.vehicle.wrecked && (u.job === 'chase' || u.job === 'leave')) u.job = 'left';
      if ((u.job !== 'chase' && u.job !== 'leave') || !this.near.includes(u.vehicle)) continue;
      const hunting = u.job === 'chase' && this.spotted && !this.haven, p = u.vehicle.current.position;
      if (!hunting) this.pickGoal(u, dt);
      const goal = hunting ? here : (u.goal ?? { x: p.x, z: p.z });
      if (u.boat) {
        this.sail(u, u.boat, goal, hunting, driven, dt);
        continue;
      }
      if (!u.car) continue;
      const top = hunting ? (J.topByTier[this.tier] as number) : u.job === 'leave' ? 10 : 12;
      u.car.drive({
        x: goal.x, z: goal.z, vx: hunting && driven ? v.x : 0, vz: hunting && driven ? v.z : 0,
        // Each one keeps a little further back than the last, so they do not pile into each other.
        hold: hunting ? (driven ? J.holdCar : J.holdFoot) + place * 3.5 : 4, top,
        quarry: hunting ? (driven ?? this.suspect.player) : null, ram: hunting && driven !== null && driven.speed > 3 && this.tier >= J.ramFrom,
      }, discs, dt);
      if (hunting) place++;
      this.dismount(u, here, driven, hunting);
    }
  }

  /** A partner gets out to finish the job on foot, once she has stopped or left her vehicle. */
  private dismount(u: Unit, here: Vec3, driven: Vehicle | null, hunting: boolean): void {
    const { position: p } = u.vehicle.current, v = u.vehicle;
    if (!hunting || u.crew === 0 || this.at.people.officers.length >= U.crowd || v.speed > 1.5 || (driven && driven.speed > 3) || Math.hypot(p.x - here.x, p.z - here.z) > J.dismountWithin) return;
    const side = v.spec.size.width / 2 + 0.6, armed = this.tier >= O.armedFrom;
    for (const way of [1, -1]) {
      const x = p.x + Math.cos(v.heading) * side * way, z = p.z - Math.sin(v.heading) * side * way;
      if (!this.at.pavements.open(x, z)) continue;
      if (this.at.people.addOfficer(x, p.y, z, armed ? UNIFORM.armed : UNIFORM.constable, armed, true)) u.crew--;
      return;
    }
  }

  /** Somewhere to look while she is out of sight, or a way out of the district. */
  private pickGoal(u: Unit, dt: number): void {
    const { rng, lanes } = this.at, p = u.vehicle.current.position, known = this.heat.known;
    u.goalIn -= dt;
    if (u.goal && u.goalIn > 0 && Math.hypot(u.goal.x - p.x, u.goal.z - p.z) > 9) return;
    const first = !u.goal && u.job === 'chase';
    u.goalIn = 12;
    const middle = u.job === 'chase' && known ? known : p, reach = u.job === 'leave' ? 90 : first ? 12 : clamp(14 + this.heat.unseen * 1.5, 14, 60);
    const a = rng.range(0, Math.PI * 2), d = u.job === 'leave' ? reach : rng.range(0, reach);
    if (u.boat) {
      u.goal = { x: middle.x + Math.cos(a) * d, z: middle.z + Math.sin(a) * d };
      return;
    }
    const spots = lanes.spotsNear(middle.x + Math.cos(a) * d, middle.z + Math.sin(a) * d, 30).filter((s) => !s.lane.rule.narrow);
    const spot = spots.length > 0 ? rng.pick(spots) : null;
    u.goal = spot ? { x: spot.x, z: spot.z } : { x: middle.x, z: middle.z };
  }

  private sail(u: Unit, boat: PatrolBoat, goal: { x: number; z: number }, hunting: boolean, driven: Vehicle | null, dt: number): void {
    const p = u.vehicle.current.position, d = Math.hypot(goal.x - p.x, goal.z - p.z), pace = driven?.speed ?? 0;
    // Another boat gets run into. Someone on the bank gets shot at.
    boat.drive(goal.x, goal.z, hunting && driven?.spec.wheels === null ? 1 : B.hold, hunting ? pace : 0, dt);
    if (!hunting || d > B.shootRange || !this.sees({ x: p.x, y: p.y + 1.6, z: p.z })) return;
    u.shotIn -= dt;
    if (u.shotIn > 0) return;
    u.shotIn = this.at.rng.range(O.shotEvery[0] as number, O.shotEvery[1] as number) * 1.3;
    this.fire({ x: p.x, y: p.y + 1.7, z: p.z }, 1.2);
  }

  // Roadblocks

  private watchBlock(dt: number, here: Vec3, eye: Vec3, driven: Vehicle | null, discs: readonly Disc[]): void {
    const R = data.roadblock, { block } = this;
    if (block) {
      block.left -= dt;
      const far = Math.hypot(block.x - here.x, block.z - here.z);
      if ((block.left > 0 && far < 105 && this.tier > 0) || Math.hypot(block.x - eye.x, block.z - eye.z) < 30) return;
      for (const u of block.units) if (u.job === 'block') u.job = this.tier >= 2 ? 'chase' : 'leave';
      this.barriers.clearTrestles();
      this.block = null;
      this.blockIn = R.every;
      return;
    }
    if (this.tier < R.from || !driven?.spec.wheels || driven.speed < 6 || !this.spotted) return;
    this.blockIn -= dt;
    if (this.blockIn > 0) return;
    this.blockIn = 1;
    const units = this.units.filter((u) => u.job === 'free' && u.car).slice(0, 2);
    const spot = units.length === 2 ? findBlock(this.at.lanes, driven, eye, R.ahead as [number, number], U.spawnFrom, discs) : null;
    if (!spot) return;
    const { x, y, z, tx, tz, width, pavement } = spot, heading = Math.atan2(tx, tz);
    const beside = (side: number, on = 0): Vec3 => ({ x: x + tz * side + tx * on, y, z: z - tx * side + tz * on });
    // Two jeeps across the road, trestles on the pavements, and an armed officer behind each end.
    units.forEach((u, i) => this.place(u, beside((i ? -1 : 1) * width * 0.26, i ? 1 : -1), heading + Math.PI / 2 + (i ? 0.3 : -0.3), 'block'));
    if (pavement > 0) for (const side of [1, -1]) this.barriers.stand({ ...beside(side * (width / 2 + pavement / 2)), y: y + 0.16 }, heading);
    for (const side of [1, -1]) {
      const p = beside(side * (width / 2 - 0.6), 4);
      this.at.people.addOfficer(p.x, p.y, p.z, UNIFORM.armed, true, true);
    }
    this.block = { units, x, z, left: R.seconds };
  }

  /** The uniform of whoever is at the wheel, for vehicles that show their driver. */
  driverOf(vehicle: Vehicle): number | null {
    return this.controlsFor(vehicle) ? UNIFORM.constable : null;
  }

  /** People who are after her right now. */
  get hunters(): Person[] {
    return this.at.people.officers.filter((p) => p.mood === 'duty');
  }
}
