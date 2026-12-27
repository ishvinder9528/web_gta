import type { Disc } from '../ai/Obstacles';
import { spot, type Lane, type LaneGraph, type Segment } from '../ai/LaneGraph';
import type { Spot } from '../ai/Path';
import { clamp, wrapAngle, type Vec3 } from '../core/math';
import data from '../data/police.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { NO_CONTROLS, type Vehicle, type VehicleControls } from '../vehicles/Vehicle';
import RAPIER from '@dimforge/rapier3d-compat';
import { USE, type GroundMap } from '../world/town/GroundMap';

const J = data.jeep;
const FIXED = RAPIER.QueryFilterFlags.ONLY_FIXED;
const STEP = 2.5, SAMPLES = 18;
/** Ways round something in the road, in metres to the left of the line. */
const SWERVES = [0, 1.6, -1.6, 3.2, -3.2, 4.8, -4.8];
const HOLD: VehicleControls = { ...NO_CONTROLS, handbrake: true };

/** Where a patrol car is wanted. */
export interface Errand {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Distance at which to stop, or to settle in behind something that moves. */
  hold: number;
  /** Highest speed. */
  top: number;
  /** What it is after, which it must not swerve round. */
  quarry: object | null;
  ram: boolean;
}

/**
 * Drives a police car: along the roads while the quarry is far off, straight at it once the way is
 * clear, and round whatever is in between. Lights and queues mean nothing to it.
 */
export class PatrolCar {
  controls: VehicleControls = HOLD;
  /** Nobody can get closer than this at the moment. */
  arrived = false;
  /** How hard it corners, compared with the police. */
  bold = 1;
  private route: Segment[] = [];
  private goals: ReadonlySet<Lane> = new Set();
  private s = 0;
  private direct = false;
  private planIn = 0;
  private swerve = 0;
  private stuck = 0;
  private reversing = 0;
  private turnBack = 1;
  private target = 0;
  private readonly at: Spot = spot();
  private readonly line = Array.from({ length: SAMPLES }, spot);

  constructor(readonly vehicle: Vehicle, private readonly lanes: LaneGraph, private readonly map: GroundMap, private readonly physics: PhysicsWorld) {}

  reset(): void {
    this.route = [];
    this.planIn = this.stuck = this.reversing = this.swerve = 0;
    this.arrived = this.direct = false;
    this.controls = HOLD;
  }

  drive(errand: Errand, discs: readonly Disc[], dt: number): void {
    const v = this.vehicle, p = v.current.position, away = Math.hypot(errand.x - p.x, errand.z - p.z);
    const chasing = Math.hypot(errand.vx, errand.vz);
    this.planIn -= dt;
    if (this.planIn <= 0) {
      this.planIn = 0.35;
      this.plan(errand, away);
    }
    // Aim ahead of something that moves, further the longer it takes to get there.
    const lead = errand.ram ? Math.min(1.1, away / (v.speed + 6)) : 0;
    this.arrived = away < errand.hold + 1.5 && chasing < 2;
    this.layLine({ x: errand.x + errand.vx * lead, z: errand.z + errand.vz * lead });
    const gap = this.choose(discs, errand.quarry);
    let target = Math.min(errand.top, this.cornerSpeed(), Math.sqrt(2 * J.braking * Math.max(0, gap - 2)));
    if (!errand.ram) {
      const room = away - errand.hold;
      // Matches its speed from behind, and stops short of someone on foot.
      target = Math.min(target, chasing > 2 ? Math.max(0, chasing + room * 1.1) : Math.sqrt(2 * J.braking * Math.max(0, room)));
    }
    this.target = target;
    this.pedals(dt);
  }

  /** Pulls up where it is. */
  halt(): void {
    this.controls = this.vehicle.speed > 1.2 ? { ...NO_CONTROLS, brake: 0.8 } : HOLD;
    this.route = [];
    this.stuck = this.reversing = 0;
  }

  // The way there

  private plan(errand: Errand, away: number): void {
    const p = this.vehicle.current.position;
    this.direct = away < 45 && this.clearRun(p, errand);
    if (this.direct) return;
    const near = this.lanes.spotsNear(errand.x, errand.z, 30).sort((a, b) => Math.hypot(a.x - errand.x, a.z - errand.z) - Math.hypot(b.x - errand.x, b.z - errand.z));
    const first = near[0];
    if (!first) {
      this.direct = true;
      return;
    }
    const goals = new Set(near.filter((s) => s.lane.edge === first.lane.edge).map((s) => s.lane));
    const same = [...goals].every((g) => this.goals.has(g)) && goals.size === this.goals.size, here = this.route[0];
    if (same && here && Math.hypot(here.path.at(this.s, this.at).x - p.x, this.at.z - p.z) < 9 && this.facing(this.at) > -0.3) return;
    const start = this.nearestLane();
    const way = start && this.lanes.wayTo(start.lane, goals);
    if (!start || !way) {
      this.direct = true;
      return;
    }
    this.route = way;
    this.goals = goals;
    this.s = start.s;
  }

  /** The closest lane that runs the way it is pointing, or failing that the other side of the road. */
  private nearestLane(): { lane: Lane; s: number } | null {
    const p = this.vehicle.current.position;
    let best: { lane: Lane; s: number } | null = null, least = Infinity;
    for (const { lane, s, x, z } of this.lanes.spotsNear(p.x, p.z, 34)) {
      const score = Math.hypot(x - p.x, z - p.z) + (1 - this.facing(lane.path.at(s, this.at))) * 8;
      if (score < least) [best, least] = [{ lane, s: lane.path.nearest(p.x, p.z) }, score];
    }
    return best;
  }

  /** 1 when it points along a spot's direction, -1 when it points the other way. */
  private facing(at: Spot): number {
    const h = this.vehicle.heading;
    return Math.sin(h) * at.tx + Math.cos(h) * at.tz;
  }

  /** Whether it could drive straight there: dry ground all the way, and nothing solid at bumper height. */
  private clearRun(from: Vec3, to: { x: number; z: number }): boolean {
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
    if (d < 1) return true;
    const tx = dx / d, tz = dz / d, half = this.vehicle.spec.size.width / 2;
    for (let s = 2; s < d; s += 2) if (!this.drivable(from.x + tx * s, from.z + tz * s) && from.y < 0.8) return false;
    return [half, -half].every((side) => this.physics.ray({ x: from.x + tz * side, y: from.y + 0.75, z: from.z - tx * side }, { x: tx, y: 0, z: tz }, d - 0.5, undefined, FIXED) === null);
  }

  private drivable(x: number, z: number): boolean {
    const use = this.map.useAt(x, z);
    return use !== USE.built && use !== USE.water && this.map.isLand(x, z);
  }

  /** Lays out points along the next forty metres. */
  private layLine(goal: { x: number; z: number }): void {
    const p = this.vehicle.current.position;
    if (this.direct || this.route.length === 0) {
      const dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz) || 1;
      this.line.forEach((l, i) => Object.assign(l, { x: p.x + (dx / d) * i * STEP, z: p.z + (dz / d) * i * STEP, y: p.y, tx: dx / d, tz: dz / d }));
      return;
    }
    let here = this.route[0] as Segment;
    this.s = here.path.nearest(p.x, p.z, this.s - 4, this.s + 8);
    while (this.s >= here.path.length - 0.05 && this.route.length > 1) {
      this.route.shift();
      here = this.route[0] as Segment;
      this.s = here.path.nearest(p.x, p.z, 0, 8);
      if (this.s < 0.1) break;
    }
    let k = 0, s = this.s;
    for (const l of this.line) {
      let part = this.route[k] as Segment;
      while (s > part.path.length && this.route[k + 1]) {
        s -= part.path.length;
        part = this.route[++k] as Segment;
      }
      part.path.at(s, l);
      // Past the end of the last lane, carry straight on.
      const over = s - part.path.length;
      if (over > 0) Object.assign(l, { x: l.x + l.tx * over, z: l.z + l.tz * over });
      s += STEP;
    }
  }

  // Getting round things

  /** Picks the side to pass on. Returns the clear distance that way. */
  private choose(discs: readonly Disc[], quarry: object | null): number {
    const v = this.vehicle, p = v.current.position, { width, length } = v.spec.size, speed = Math.max(4, v.speed), first = this.line[0] as Spot;
    const now = (p.x - first.x) * first.tz - (p.z - first.z) * first.tx, reach = Math.min((SAMPLES - 1) * STEP, 10 + speed * 1.25);
    const near = discs.filter((d) => d.owner !== v && d.owner !== quarry && Math.abs(d.x - p.x) < reach + 6 && Math.abs(d.z - p.z) < reach + 6 && Math.abs(d.y - p.y) < 2.2);
    let best = 0, least = Infinity, clear = reach;
    for (const swerve of SWERVES) {
      let cost = Math.abs(swerve) * 0.5 + Math.abs(swerve - this.swerve) * 0.7, free = reach;
      for (let i = 1; i < SAMPLES && i * STEP < reach; i++) {
        const l = this.line[i] as Spot, far = i * STEP, side = now + (swerve - now) * Math.min(1, far / (5 + speed * 0.5)), x = l.x + l.tz * side, z = l.z - l.tx * side, t = far / speed;
        if (swerve !== 0 && l.y < 0.5) {
          const use = this.map.useAt(x, z);
          if (use === USE.built || use === USE.water) free = Math.min(free, far);
          else if (use < USE.pavement) cost += 0.5;
          else if (use === USE.pavement) cost += 0.25;
        }
        if (near.some((d) => Math.hypot(d.x + d.vx * t - x, d.z + d.vz * t - z) < width / 2 + d.r + 0.3)) free = Math.min(free, far - length / 2);
        if (free < reach) break;
      }
      if (swerve !== 0 && free === reach && !this.open(now, swerve)) free = Math.min(free, 6);
      if (free < reach) cost += 7 + (reach - free) * 1.1;
      if (cost < least) [best, least, clear] = [swerve, cost, free];
    }
    this.swerve = best;
    return clear < reach ? clear : Infinity;
  }

  /** Lamps, posts and walls on the way across. */
  private open(now: number, swerve: number): boolean {
    const p = this.vehicle.current.position, i = Math.min(SAMPLES - 1, 4 + Math.round(this.vehicle.speed * 0.25)), l = this.line[i] as Spot;
    const x = l.x + l.tz * swerve - p.x, z = l.z - l.tx * swerve - p.z, d = Math.hypot(x, z) || 1;
    return Math.abs(now - swerve) < 0.4 || this.physics.ray({ x: p.x, y: p.y + 0.75, z: p.z }, { x: x / d, y: 0, z: z / d }, d, undefined, FIXED) === null;
  }

  private cornerSpeed(): number {
    let best = Infinity;
    for (let i = 1; i < SAMPLES - 1; i++) {
      const a = this.line[i - 1] as Spot, b = this.line[i + 1] as Spot, bend = Math.abs(a.tz * b.tx - a.tx * b.tz) / (2 * STEP);
      if (bend > 0.01) best = Math.min(best, Math.sqrt((J.corneringG * this.bold * 9.81) / bend + 2 * J.braking * Math.max(0, (i - 1) * STEP)));
    }
    return best;
  }

  // Driving

  private pedals(dt: number): void {
    const v = this.vehicle, p = v.current.position, speed = v.speed;
    const far = 4 + speed * 0.36, i = Math.min(SAMPLES - 1, Math.max(1, Math.round(far / STEP))), l = this.line[i] as Spot;
    const turn = wrapAngle(Math.atan2(l.x + l.tz * this.swerve - p.x, l.z - l.tx * this.swerve - p.z) - v.heading);
    if (this.reversing > 0) {
      this.reversing -= dt;
      this.controls = { throttle: 0, brake: 0.75, steer: this.turnBack, handbrake: false };
      return;
    }
    if (this.target < 0.4) {
      this.stuck = 0;
      this.controls = speed > 1.2 ? { ...NO_CONTROLS, brake: 0.8, steer: clamp(turn * 2.4, -1, 1) } : HOLD;
      return;
    }
    this.stuck = speed < 0.5 ? this.stuck + dt : 0;
    // Wedged, or pointing the wrong way with no room to swing round: back up on the other lock.
    if (this.stuck > 1.4 || (Math.abs(turn) > 1.9 && speed < 2.5)) {
      this.reversing = 1.3;
      this.stuck = 0;
      this.turnBack = -Math.sign(turn || 1);
      return;
    }
    const sharp = Math.abs(turn) > 0.9 ? 6 : Infinity, over = v.forwardSpeed - Math.min(this.target, sharp), steer = clamp(turn * 2.4, -1, 1);
    this.controls = over > 0.8
      ? { throttle: 0, brake: v.forwardSpeed > 1.1 ? clamp(over / 4, 0.1, 1) : 0, steer, handbrake: false }
      : { throttle: over < 0 ? clamp(-over / 2.5, 0.2, 1) : 0, brake: 0, steer, handbrake: false };
  }
}
