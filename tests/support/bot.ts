import { addVehicle, type Disc } from '../../src/ai/Obstacles';
import { clamp, wrapAngle } from '../../src/core/math';
import type { Adventure } from '../../src/missions/Adventure';
import { castMember } from '../../src/missions/MissionData';
import type { Vehicle, VehicleControls } from '../../src/vehicles/Vehicle';
import { NO_CONTROLS } from '../../src/vehicles/Vehicle';
import { PatrolBoat } from '../../src/police/PatrolBoat';
import { PatrolCar } from '../../src/police/PatrolCar';
import { DT } from './driving';
import type { LiveTown } from './streets';

const HOLD: VehicleControls = { ...NO_CONTROLS, handbrake: true };

export interface Style {
  /** How close to come before stopping. */
  hold?: number;
  top?: number;
  bold?: number;
  /** Hardest it brakes, 0 to 1. */
  brake?: number;
  limit?: number;
  until?: () => boolean;
}

/** Plays the game through the same controls as a person: it drives, presses the button and chooses from menus. */
export class Bot {
  private car: PatrolCar | null = null;
  private boat: PatrolBoat | null = null;
  private stuck = 0;
  private reversing = 0;

  constructor(readonly live: LiveTown, readonly game: Adventure) {}

  /** Walking there is tested elsewhere, so this only stands her at a place. */
  put(x: number, z: number): void {
    const { live, game } = this;
    if (live.driving.vehicle) live.driving.eject();
    live.physics.focus(x, z);
    live.physics.step();
    live.player.teleport({ x, y: Math.max(0, game.heightAt(x, z)) + 0.05, z });
    live.intent = { x: 0, z: 0, sprint: false, roll: false };
    live.run(DT * 3);
  }

  take(vehicle: Vehicle): void {
    this.live.driving.enter(vehicle);
    this.live.controls = HOLD;
    this.live.run(0.2);
  }

  wait(seconds: number, until?: () => boolean): boolean {
    let done = false;
    this.live.run(seconds, () => (done = until?.() ?? false));
    return done;
  }

  /** Takes on whatever the giver has, and listens to none of it. */
  accept(giver: string): void {
    const [x, z] = castMember(giver).at as [number, number];
    this.put(x + 1.2, z + 1.2);
    if (!this.game.act() || !this.game.missions.running) throw new Error(`${giver} has no work`);
    while (!this.game.missions.running.task) {
      this.game.talk.skip();
      this.wait(DT);
    }
  }

  get stepNow(): number {
    return this.game.missions.running?.step ?? -1;
  }

  /** Until the step is over. False when it never ended, or ended badly. */
  finishStep(seconds: number): boolean {
    const { missions } = this.game, at = this.stepNow, id = missions.running?.spec.id;
    this.wait(seconds, () => this.stepNow !== at);
    return missions.running ? this.stepNow === at + 1 : missions.done.has(id ?? '');
  }

  driveTo(x: number, z: number, style: Style = {}): boolean {
    return this.steer(() => ({ x, z, vx: 0, vz: 0 }), null, style);
  }

  /** Runs into something for as long as it takes. */
  ram(target: Vehicle, style: Style): boolean {
    return this.steer(() => {
      const { position: { x, z } } = target.current, { x: vx, z: vz } = target.velocity;
      return { x, z, vx, vz };
    }, target, { hold: 0, ...style });
  }

  /** Follows a vehicle, and goes for any foe that comes near. */
  escort(friend: Vehicle, foes: () => Vehicle[], limit: number, until: () => boolean): boolean {
    const { live } = this, mine = live.driving.vehicle;
    if (!mine) throw new Error('Nothing to drive');
    const car = new PatrolCar(mine, live.life.lanes, live.town.map, live.physics);
    let done = false, turning = false, wedged = 0, pushing = 0;
    live.run(limit, () => {
      const p = mine.current.position, q = friend.current.position, v = friend.velocity, h = friend.heading, far = (o: Vehicle): number => Math.hypot(o.current.position.x - p.x, o.current.position.z - p.z);
      const foe = foes().filter((o) => far(o) < 24 && far(friend) < 40 && Math.hypot(o.current.position.x - q.x, o.current.position.z - q.z) < 20).sort((a, b) => far(a) - far(b))[0], ahead = (p.x - q.x) * Math.sin(h) + (p.z - q.z) * Math.cos(h);
      const discs: Disc[] = [];
      for (const o of live.vehicles) if (o !== mine && far(o) < 45) addVehicle(discs, o, 'vehicle');
      // Knocked round, it turns round, as anybody would. A patrol car goes round the block instead.
      const behind = Math.abs(wrapAngle(Math.atan2(q.x - p.x, q.z - p.z) - mine.heading));
      turning = far(friend) > 16 && behind > (turning ? 0.7 : 1.7);
      // Hemmed in by wrecks, it shoves its way out.
      wedged = mine.speed < 0.7 && far(friend) > 16 ? wedged + DT : 0;
      pushing = wedged > 2 ? 3 : pushing - DT;
      if (foe) live.controls = this.lunge(mine, foe);
      else if (turning || pushing > 0) {
        car.reset();
        live.controls = this.lunge(mine, friend);
      }
      else if (ahead > -4 && far(friend) < 60) live.controls = mine.speed > 3 ? { ...NO_CONTROLS, brake: 0.7 } : HOLD;
      else {
        car.drive({ x: q.x, z: q.z, vx: v.x, vz: v.z, hold: 9, top: 22, quarry: null, ram: false }, discs, DT);
        live.controls = car.controls;
      }
      return (done = until());
    });
    live.controls = HOLD;
    return done;
  }

  /** Straight at something close by, slowing down when it is not in front. */
  private lunge(mine: Vehicle, target: Vehicle): VehicleControls {
    const p = mine.current.position, q = target.current.position, v = target.velocity, away = Math.hypot(q.x - p.x, q.z - p.z), lead = Math.min(0.8, away / (mine.speed + 6));
    const turn = wrapAngle(Math.atan2(q.x + v.x * lead - p.x, q.z + v.z * lead - p.z) - mine.heading), wanted = Math.abs(turn) > 1.1 ? 6 : target.speed + 7;
    if (this.reversing > 0) {
      this.reversing -= DT;
      return { throttle: 0, brake: 1, steer: -Math.sign(turn) || 1, handbrake: false };
    }
    this.stuck = mine.speed < 0.7 ? this.stuck + DT : 0;
    if (this.stuck > 1) [this.stuck, this.reversing] = [0, 1.2];
    return { throttle: mine.speed < wanted ? 1 : 0, brake: mine.speed > wanted + 3 ? 0.8 : 0, steer: clamp(turn * 2.4, -1, 1), handbrake: false };
  }

  /** Brings a boat or a car to rest. */
  stop(limit = 12): void {
    const { live } = this, mine = live.driving.vehicle;
    live.run(limit, () => {
      live.controls = mine && mine.forwardSpeed > 1 ? { ...NO_CONTROLS, brake: 1 } : HOLD;
      return !mine || mine.speed < 0.7;
    });
    live.controls = HOLD;
  }

  /** `goal` is asked again every step, so it may move. */
  steer(goal: () => { x: number; z: number; vx: number; vz: number }, quarry: Vehicle | null, { hold = 2, top = 13, bold = 1, brake = 1, limit = 120, until }: Style): boolean {
    const { live } = this, mine = live.driving.vehicle;
    if (!mine) throw new Error('Nothing to drive');
    if (this.car?.vehicle !== mine) this.car = new PatrolCar(mine, live.life.lanes, live.town.map, live.physics);
    const { car } = this;
    car.bold = bold;
    let done = false;
    live.run(limit, () => {
      if (live.driving.vehicle !== mine) return true;
      const discs: Disc[] = [], p = mine.current.position, to = goal();
      for (const v of live.vehicles) if (v !== mine && Math.hypot(v.current.position.x - p.x, v.current.position.z - p.z) < 45) addVehicle(discs, v, 'vehicle');
      live.life.guests?.addTo(discs);
      const close = quarry !== null && Math.hypot(p.x - to.x, p.z - to.z) < 22;
      if (!close) car.drive({ ...to, hold, top, quarry: null, ram: false }, discs, DT);
      live.controls = close && quarry ? this.lunge(mine, quarry) : { ...car.controls, brake: Math.min(car.controls.brake, brake) };
      done = until ? until() : Math.hypot(p.x - to.x, p.z - to.z) < hold + 2 && mine.speed < 0.6;
      return done;
    });
    live.controls = HOLD;
    return done;
  }

  sailTo(x: number, z: number, { hold = 3, top = 30, limit = 90, until }: Style = {}): boolean {
    const { live } = this, mine = live.driving.vehicle;
    if (!mine) throw new Error('Nothing to steer');
    if (this.boat?.vehicle !== mine) this.boat = new PatrolBoat(mine, live.town.waterSurfaceAt, live.physics);
    const { boat } = this;
    let done = false;
    boat.top = top;
    live.run(limit, () => {
      if (live.driving.vehicle !== mine) return true;
      const p = mine.current.position, away = Math.hypot(p.x - x, p.z - z);
      // Flat out until there is only room left to slow down in.
      boat.drive(x, z, hold, clamp((away - 12) * 2, 0, top), DT);
      live.controls = boat.controls;
      done = until ? until() : away < hold + 3;
      return done;
    });
    live.controls = HOLD;
    return done;
  }

  /** Picks from whatever menu is open. */
  choose(label: string): void {
    const item = this.game.menu?.items.find((i) => i.label === label);
    if (!item) throw new Error(`No "${label}" in ${this.game.menu?.items.map((i) => i.label).join(', ') ?? 'no menu'}`);
    if (item.off) throw new Error(`"${label}" cannot be chosen`);
    this.game.menu = item.pick();
  }
}
