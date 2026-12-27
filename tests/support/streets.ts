import { StreetLife } from '../../src/ai/StreetLife';
import { patrolPool, trafficPool } from '../../src/ai/TrafficPool';
import type { Car } from '../../src/ai/Traffic';
import { PlayerController, type PlayerIntent } from '../../src/characters/PlayerController';
import { Zoya } from '../../src/characters/Zoya';
import { EventBus } from '../../src/core/EventBus';
import { NO_FIGHT, type FightIntent } from '../../src/combat/Combat';
import type { Vec3 } from '../../src/core/math';
import { Rng } from '../../src/core/Rng';
import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { createVehicle } from '../../src/vehicles/Boat';
import { Damage } from '../../src/vehicles/Damage';
import { Driving } from '../../src/vehicles/Driving';
import { NO_CONTROLS, type Vehicle, type VehicleControls } from '../../src/vehicles/Vehicle';
import { vehicleSpec } from '../../src/vehicles/VehicleData';
import { Adventure } from '../../src/missions/Adventure';
import { missionPool } from '../../src/missions/Fleet';
import type { SaveData } from '../../src/save/Save';
import { FAIR, Sky, type Conditions } from '../../src/world/Sky';
import type { Town } from '../../src/world/town/Town';
import { DT } from './driving';
import { surroundings } from './town';

export const STILL: PlayerIntent = { x: 0, z: 0, sprint: false, roll: false };

/** The living town with nothing drawn: the same systems, in the same order, as the game itself. */
export class LiveTown {
  readonly events = new EventBus();
  readonly vehicles: Vehicle[] = [];
  readonly life: StreetLife;
  readonly player: PlayerController;
  readonly driving: Driving;
  readonly damage: Damage;
  readonly zoya: Zoya;
  readonly sky: Sky;
  /** Missions, side jobs and shops. Only there when asked for. */
  adventure: Adventure | null = null;
  readonly saves: SaveData[] = [];
  private readonly guests: Vehicle[];
  private near: Vehicle[] = [];
  rain = 0;
  conditions: Partial<Conditions> = {};
  time = 0;
  intent: PlayerIntent = STILL;
  /** What she does with her hands. */
  fight: FightIntent = NO_FIGHT;
  /** What the player does at the wheel. */
  controls: VehicleControls = NO_CONTROLS;
  readonly hits: { id: number; x: number; z: number; force: number; at: number }[] = [];

  constructor(readonly physics: PhysicsWorld, readonly town: Town, at: Vec3, parked: { model: string; x: number; z: number; heading: number }[] = [], seed = 5) {
    const around = surroundings(town);
    physics.focus(at.x, at.z);
    for (const { model, x, z, heading } of parked) {
      const spec = vehicleSpec(model);
      this.vehicles.push(createVehicle(physics, spec, { ...spec.tuning }, around, this.events, { x, y: 0, z }, heading, this.vehicles.length));
    }
    const pool = trafficPool(physics, around, this.events, new Rng(seed), 100, (spec) => ({ ...spec.tuning }));
    const patrol = patrolPool(physics, around, this.events, 200, (spec) => ({ ...spec.tuning }));
    this.guests = missionPool(physics, around, this.events, 300, (spec) => ({ ...spec.tuning }));
    this.vehicles.push(...pool, ...patrol, ...this.guests);
    this.sky = new Sky(seed, this.events);
    this.sky.held = true;
    this.player = new PlayerController(physics, { waterSurfaceAt: town.waterSurfaceAt, wetnessAt: () => 1 }, this.events, at);
    this.driving = new Driving(physics, this.player, this.events);
    this.damage = new Damage(physics, this.events, this.vehicles);
    this.zoya = new Zoya(physics, this.events, this.player, this.driving, this.damage, town.washing ?? []);
    if (!town.streets) throw new Error('This town has no streets');
    this.life = new StreetLife(town.streets, physics, this.events, this.damage, pool, patrol, this.zoya, town.waterSurfaceAt, seed);
    this.events.on('vehicle:impact', ({ id, x, z, force }) => this.hits.push({ id, x, z, force, at: this.time }));
    physics.step();
  }

  /** Opens the shops and brings in everyone with a name. */
  withStory(): Adventure {
    const { physics, events, player, driving, zoya, damage, life, sky, vehicles, town } = this, paint = new Map<Vehicle, string>();
    this.adventure = new Adventure({ physics, events, player, driving, zoya, damage, life, sky, vehicles, waterAt: town.waterSurfaceAt, rng: new Rng(8) }, this.guests, town.map, {
      colorOf: (v) => paint.get(v) ?? v.spec.colors[0] as string, repaint: (v, color) => paint.set(v, color),
    }, (data) => this.saves.push(data));
    physics.step();
    return this.adventure;
  }

  get here(): Vec3 {
    return (this.driving.vehicle?.current ?? this.player).position;
  }

  get driven(): Car[] {
    return this.life.traffic.cars.filter((c) => c.state === 'driven');
  }

  get walkers() {
    return this.life.people.people.filter((p) => p.active);
  }

  run(seconds: number, each?: () => void | boolean): void {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const { here } = this, mine = this.driving.vehicle;
      this.physics.focus(here.x, here.z);
      this.life.fight(DT, this.fight, !mine && !this.zoya.fate, this.near);
      if (this.adventure?.menu) return;
      if (!mine) this.player.step(this.zoya.fate ? STILL : this.intent, DT);
      const near = this.near = this.vehicles.filter((v) => v.wake(v === mine || Math.hypot(v.current.position.x - here.x, v.current.position.z - here.z) < 90));
      this.life.step(DT, here, near, mine, { ...FAIR, ...this.conditions, rain: this.rain });
      for (const v of near) v.step(v === mine ? (this.adventure?.held ? { ...NO_CONTROLS, handbrake: true } : this.controls) : this.life.controlsFor(v) ?? { ...NO_CONTROLS, handbrake: true }, DT);
      this.physics.step();
      for (const v of near) v.afterStep();
      this.zoya.step(DT, near);
      this.life.police.barriers.afterStep();
      this.damage.step(DT, (v) => near.includes(v));
      this.time += DT;
      if (each?.()) return;
    }
  }
}


