import RAPIER from '@dimforge/rapier3d-compat';
import type { EventBus } from '../core/EventBus';
import { approach, clamp, lerp, type Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Surface } from '../render/shaders/common';
import { COMMON, surfaceFeel, type Tuning, type VehicleSpec, type WheelLayout } from './VehicleData';

export interface VehicleControls {
  /** 0..1 each. The brake turns into reverse once stopped. */
  throttle: number;
  brake: number;
  /** -1 right to 1 left. */
  steer: number;
  handbrake: boolean;
}

export const NO_CONTROLS: VehicleControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export interface VehicleSurroundings {
  surfaceAt(x: number, z: number): Surface;
  isPuddle(x: number, z: number): boolean;
  waterSurfaceAt(x: number, z: number): number | null;
  /** 0 dry to 1 soaked. */
  wetness(): number;
}

export interface Wheel {
  /** Rest position of the axle in body space. */
  readonly x: number;
  readonly z: number;
  readonly front: boolean;
  /** Height of the axle above its resting place. */
  lift: number;
  grounded: boolean;
  /** Rolling angle in radians. */
  spin: number;
  /** 0 gripping to 1 fully sliding. */
  slide: number;
  contact: Vec3;
  surface: Surface;
  puddle: boolean;
}

export interface Pose {
  position: Vec3;
  rotation: RAPIER.Rotation;
}

/** What a workshop has changed. Everything starts at the makers' settings. */
export interface Fittings {
  /** Share added to the pull of the engine, and to the brakes. */
  engine: number;
  brakes: number;
  /** Share of the grip lost to rain that the tyres win back, and of the damage that the frame shrugs off. */
  tyres: number;
  frame: number;
}
export const AS_BUILT: Readonly<Fittings> = { engine: 0, brakes: 0, tyres: 0, frame: 0 };

export const GRAVITY = 9.81;
const FIXED_ONLY = RAPIER.QueryFilterFlags.ONLY_FIXED;
/** Collision groups. Broken-off parts pass through vehicles at first, so they do not burst out of them. */
export const VEHICLE_GROUPS = 0x0004fffd;
export const DEBRIS_GROUPS = 0x0002fffb;
/** Share of the sideways speed the tyres may cancel in one step. Below 1 it cannot overshoot and buzz. */
const CANCEL = 0.6;

export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const normal = (a: Vec3): Vec3 => {
  const n = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / n, y: a.y / n, z: a.z / n };
};
export const rotate = (q: RAPIER.Rotation, v: Vec3): Vec3 => {
  const t = cross(q, v);
  const d = { x: 2 * t.x, y: 2 * t.y, z: 2 * t.z };
  return add(add(v, d, q.w), cross(q, d));
};

/**
 * Arcade vehicle on two, three or four ray-cast wheels. The body origin sits at ground level under its
 * middle, facing +z. Narrow vehicles are held up by `balance`.
 * Everything that shapes the handling is read from `tuning` each step, so it can be edited live.
 */
export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly wheels: Wheel[];
  readonly previous: Pose;
  readonly current: Pose;
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  /** Speed along the car's own nose; negative in reverse. */
  forwardSpeed = 0;
  /** Angle of the front wheels, positive to the left. */
  steerAngle = 0;
  /** Angle between where it points and where it goes, in radians. */
  slipAngle = 0;
  /** 0 to 1: how much the rear has been let loose. */
  drift = 0;
  /** Rate of turn in rad/s, positive to the left. */
  turnRate = 0;
  /** Share of the engine still working. Damage lowers it. */
  power = 1;
  wrecked = false;
  /** Nobody else can get in. */
  locked = false;
  fittings: Readonly<Fittings> = AS_BUILT;
  braking = false;
  reversing = false;

  protected steerInput = 0;
  protected upsideDown = 0;
  private sunk = 0;
  private massKey = '';
  /** Where to go back to after an accident. */
  protected readonly safe: { position: Vec3; heading: number };
  /** Newer good places, not used until they are a little way behind. */
  private readonly recent: { position: Vec3; heading: number }[] = [];
  protected safeTimer = 0;
  private readonly shell: RAPIER.Collider[];
  private readonly home: { at: Vec3; heading: number };

  constructor(
    protected readonly physics: PhysicsWorld,
    readonly spec: VehicleSpec,
    readonly tuning: Tuning,
    protected readonly surroundings: VehicleSurroundings,
    protected readonly events: EventBus,
    at: Vec3,
    heading: number,
    /** Identifies it in events. */
    readonly id = 0,
  ) {
    this.home = { at: { ...at }, heading };
    this.wheels = wheelPlaces(spec.wheels).map(([x, z, front]) => ({
      x, z, front,
      lift: 0, grounded: false, spin: 0, slide: 0, contact: { x: 0, y: 0, z: 0 }, surface: 'asphalt', puddle: false,
    }));
    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(at.x, at.y + 0.05, at.z)
        .setRotation(yaw(heading))
        .setCcdEnabled(true)
        .setGravityScale(COMMON.gravityScale)
        .setCanSleep(false),
    );
    // Rounded and slippery, so it slides along walls and does not catch on them.
    this.shell = spec.boxes.map(([width, height, length, bottom, z]) => {
      const r = 0.12;
      return physics.world.createCollider(
        RAPIER.ColliderDesc.roundCuboid(width / 2 - r, height / 2 - r, length / 2 - r, r).setTranslation(0, bottom + height / 2, z)
          .setDensity(0).setFriction(0.12).setRestitution(0.15).setCollisionGroups(VEHICLE_GROUPS),
        this.body,
      );
    });
    this.applyMass();
    this.safe = { position: { ...at }, heading };
    this.current = this.readPose();
    this.previous = this.readPose();
  }

  get heading(): number {
    const f = rotate(this.current.rotation, { x: 0, y: 0, z: 1 });
    return Math.atan2(f.x, f.z);
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  get grounded(): boolean {
    return this.wheels.some((w) => w.grounded);
  }

  /** Freezes the car when `awake` is false. Returns `awake`. */
  wake(awake: boolean): boolean {
    if (this.body.isEnabled() !== awake) this.body.setEnabled(awake);
    return awake;
  }

  /** Applies forces for one step. Call before the physics world steps. */
  step(controls: VehicleControls, dt: number): void {
    const layout = this.spec.wheels;
    if (this.wrecked || !layout) return;
    this.applyMass();
    const t = this.tuning, body = this.body;
    const q = body.rotation(), origin = body.translation(), v = body.linvel(), w = body.angvel();
    const com = body.worldCom();
    const forward = rotate(q, { x: 0, y: 0, z: 1 }), up = rotate(q, { x: 0, y: 1, z: 0 }), left = rotate(q, { x: 1, y: 0, z: 0 });
    const speed = Math.hypot(v.x, v.z);
    this.forwardSpeed = dot(v, forward);
    this.slipAngle = speed > 2 ? Math.atan2(dot(v, left), Math.abs(this.forwardSpeed)) : 0;

    const drive = this.readPedals(controls);
    this.updateSteering(controls, speed, dt);
    this.updateDrift(controls, speed, dt);

    const g = GRAVITY * COMMON.gravityScale;
    const frontShare = (t.comForward - layout.rear) / (layout.front - layout.rear);
    const radius = layout.radius;
    const onFront = this.wheels.filter((x) => x.front).length, onRear = this.wheels.length - onFront;
    const share = t.mass / this.wheels.length;
    let touching = 0;

    for (const wheel of this.wheels) {
      const pair = wheel.front ? onFront : onRear;
      const load = (t.mass * g * (wheel.front ? frontShare : 1 - frontShare)) / pair;
      const stiffness = load / t.suspensionSag;
      const damping = 2 * t.suspensionDamping * Math.sqrt((stiffness * load) / g);
      // Ray from the top of the travel straight down through the wheel.
      const top = radius + t.suspensionTravel;
      const mount = add(origin, rotate(q, { x: wheel.x, y: top, z: wheel.z }));
      const reach = top + t.suspensionSag;
      const down = { x: -up.x, y: -up.y, z: -up.z };
      const hit = this.physics.ray(mount, down, reach, undefined, FIXED_ONLY);
      wheel.grounded = hit !== null && hit.normal.y > 0.35;
      if (!hit || !wheel.grounded) {
        wheel.lift = approach(wheel.lift, -t.suspensionSag, dt * 1.5);
        wheel.slide = 0;
        wheel.spin += (this.forwardSpeed / radius) * dt;
        continue;
      }
      touching++;
      wheel.contact = hit.point;
      wheel.lift = top - hit.distance;
      wheel.surface = this.surroundings.surfaceAt(hit.point.x, hit.point.z);
      wheel.puddle = this.surroundings.isPuddle(hit.point.x, hit.point.z);

      const arm = add(hit.point, com, -1);
      const speedAt = add(v, cross(w, arm));
      // Spring, damper, and a hard stop for the last of the travel.
      const squash = reach - hit.distance;
      const past = Math.max(0, squash - t.suspensionSag - t.suspensionTravel * 0.7);
      const push = clamp(stiffness * (squash + past * 4) - damping * dot(speedAt, up), 0, load * 6);

      const aim = wheel.front ? this.steerAngle : 0;
      const nose = add({ x: forward.x * Math.cos(aim), y: forward.y * Math.cos(aim), z: forward.z * Math.cos(aim) }, left, Math.sin(aim));
      const roll = normal(add(nose, hit.normal, -dot(nose, hit.normal)));
      const side = cross(hit.normal, roll);
      const along = dot(speedAt, roll), across = dot(speedAt, side);

      const feel = surfaceFeel(wheel.surface);
      const wet = this.surroundings.wetness();
      const weather = lerp(wheel.puddle ? COMMON.puddleGrip : lerp(1, COMMON.wetGrip, wet), 1, this.fittings.tyres);
      const rear = wheel.front ? 1 : lerp(1, controls.handbrake ? t.handbrakeGrip : t.driftGrip, this.drift);
      const limit = push * t.grip * feel.grip * weather;

      // Sideways: cancel slip up to what the tyre can hold, which falls off once it lets go.
      const slip = Math.atan2(Math.abs(across), Math.abs(along) + 1) * (180 / Math.PI);
      const hold = slip < t.peakSlip ? 1 : lerp(1, t.slideGrip, clamp((slip - t.peakSlip) / 16, 0, 1));
      const sideLimit = limit * hold * rear;
      let fSide = clamp((-across * share * CANCEL) / dt, -sideLimit, sideLimit);

      // Lengthways: engine, then anything that only ever slows the wheel.
      const power = (wheel.front ? t.driveFront : 1 - t.driveFront) / pair;
      let fRoll = drive.force * power;
      let stop = drive.brake * t.brakeForce * (1 + this.fittings.brakes) * ((wheel.front ? 0.64 : 0.36) / pair) + feel.drag * share + drive.coast * t.engineBraking * share;
      if (controls.handbrake && !wheel.front) {
        stop += t.handbrakeForce / pair;
        fRoll = 0;
      }
      fRoll -= clamp((along * share) / dt, -stop, stop);

      // The tyre has one budget for both directions.
      const wanted = Math.hypot(fRoll, fSide);
      if (wanted > limit) {
        fRoll *= limit / wanted;
        fSide *= limit / wanted;
      }
      const locked = controls.handbrake && !wheel.front && speed > 1;
      wheel.slide = locked ? 1 : clamp((slip - t.peakSlip) / 14, 0, 1) * clamp(speed / 5, 0, 1);
      if (!locked) wheel.spin += (along / radius) * dt;

      // Tyre forces act part-way up to the centre of mass: less roll, and very hard to flip.
      const lever = dot(add(com, hit.point, -1), up) * (1 - t.bodyRoll);
      const push3 = { x: up.x * push, y: up.y * push, z: up.z * push };
      body.applyImpulseAtPoint(scale(push3, dt), hit.point, true);
      const tyre = add({ x: roll.x * fRoll, y: roll.y * fRoll, z: roll.z * fRoll }, side, fSide);
      body.applyImpulseAtPoint(scale(tyre, dt), add(hit.point, up, lever), true);
    }

    if (t.balance > 0) this.keepBalance(w, up, forward, dt);
    if (touching === 0) this.steadyInAir(w, up, dt);
    else this.guideSpin(controls, w, up, speed, touching, dt);
    this.watchForTrouble(up, origin, speed, touching, dt);
  }

  /** Reads the result back. Call after the physics world steps. */
  afterStep(): void {
    const before = { ...this.velocity };
    Object.assign(this.previous.position, this.current.position);
    Object.assign(this.previous.rotation, this.current.rotation);
    const pose = this.readPose();
    Object.assign(this.current.position, pose.position);
    Object.assign(this.current.rotation, pose.rotation);
    const v = this.body.linvel();
    this.velocity.x = v.x;
    this.velocity.y = v.y;
    this.velocity.z = v.z;
    this.turnRate = this.body.angvel().y;
    const jolt = Math.hypot(v.x - before.x, v.z - before.z);
    if (jolt > 2.2) {
      const way = normal({ x: before.x - v.x, y: 0, z: before.z - v.z });
      const at = this.edgeTowards(way);
      this.events.emit('vehicle:impact', { id: this.id, ...at, wayX: way.x, wayZ: way.z, force: jolt });
    }
  }

  /** Sudden push that does not count as a crash. `change` is in m/s. */
  shove(change: Vec3, spin: Vec3): void {
    const v = this.body.linvel(), w = this.body.angvel();
    this.body.setLinvel(add(v, change), true);
    this.body.setAngvel(add(w, spin), true);
    Object.assign(this.velocity, add(this.velocity, change));
  }

  /** Turns it into a dead shell resting on its floor, or back into a vehicle. */
  setWrecked(wrecked: boolean): void {
    this.wrecked = wrecked;
    this.braking = this.reversing = false;
    for (const c of this.shell) c.setFriction(wrecked ? 0.9 : 0.12);
  }

  /** Stands a fresh one where this one was first parked. */
  renew(): void {
    this.setWrecked(false);
    this.power = 1;
    this.place(this.home.at, this.home.heading);
  }

  /** Point on its outline in a world direction, nearer the end that leads when hit on the side. */
  private edgeTowards(way: Vec3): Vec3 {
    const q = this.current.rotation, l = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, way);
    const hx = this.spec.size.width / 2, hz = this.spec.size.length / 2;
    const k = Math.min(hx / Math.max(1e-3, Math.abs(l.x)), hz / Math.max(1e-3, Math.abs(l.z)));
    const side = Math.abs(l.x) * hz > Math.abs(l.z) * hx;
    const z = side ? clamp(l.z * k + Math.sign(this.forwardSpeed) * hz * 0.5, -hz, hz) : l.z * k;
    return add(this.current.position, rotate(q, { x: l.x * k, y: 0.55, z }));
  }

  /** Sets it back on its wheels, stationary. */
  place(at: Vec3, heading: number): void {
    this.body.setTranslation({ x: at.x, y: at.y + 0.25, z: at.z }, true);
    this.body.setRotation(yaw(heading), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.upsideDown = this.sunk = this.drift = this.steerInput = this.steerAngle = 0;
    Object.assign(this.velocity, { x: 0, y: 0, z: 0 });
    Object.assign(this.current, this.readPose());
    Object.assign(this.previous, this.readPose());
  }

  protected readPedals(c: VehicleControls): { force: number; brake: number; coast: number } {
    const t = this.tuning, v = this.forwardSpeed, { engine } = this.fittings;
    // Below walking pace the brake pedal becomes reverse, and the throttle becomes the brake in reverse.
    const back = c.brake > 0 && c.throttle === 0 && v < 1;
    const stopReverse = c.throttle > 0 && v < -1;
    this.reversing = back;
    this.braking = (c.brake > 0 && !back) || stopReverse;
    if (back) return { force: -t.engineForce * this.power * 0.6 * c.brake * fade(-v / t.reverseSpeed), brake: 0, coast: 0 };
    if (stopReverse) return { force: 0, brake: c.throttle, coast: 0 };
    // Full pull until half speed, then it tails off to nothing at the top.
    return { force: t.engineForce * this.power * (1 + engine) * c.throttle * fade(v / (t.topSpeed * (1 + engine * 0.5))), brake: c.brake, coast: 1 - c.throttle };
  }

  protected updateSteering(c: VehicleControls, speed: number, dt: number): void {
    const t = this.tuning, input = c.steer;
    const returning = Math.abs(input) < Math.abs(this.steerInput) || input * this.steerInput < 0;
    // At speed a key press winds the wheel on gradually, so a tap is a small correction and not a lane change.
    const windOn = COMMON.steerIn / (1 + (speed / t.steerCalm) ** 2);
    this.steerInput = approach(this.steerInput, input, (returning ? COMMON.steerOut : windOn) * dt);
    const lock = t.steerHigh + (t.steerLow - t.steerHigh) / (1 + (speed / t.steerFade) ** 2);
    const help = this.forwardSpeed > 4 && !c.handbrake ? this.slipAngle * t.counterSteer * clamp((speed - 4) / 4, 0, 1) : 0;
    const most = (t.steerLow * Math.PI) / 180;
    this.steerAngle = clamp((this.steerInput * lock * Math.PI) / 180 + help, -most, most);
  }

  /** The handbrake lets the rear go. Staying sideways on the throttle keeps it loose. */
  private updateDrift(c: VehicleControls, speed: number, dt: number): void {
    const sideways = Math.abs(this.slipAngle) > 0.16 && c.throttle > 0.3 && speed > 6 && c.steer * this.slipAngle < 0;
    const target = c.handbrake ? 1 : 0;
    const rate = c.handbrake ? 9 : this.tuning.driftHold * (sideways ? 0.03 : 1);
    this.drift = approach(this.drift, target, rate * dt);
  }

  private guideSpin(c: VehicleControls, w: Vec3, up: Vec3, speed: number, touching: number, dt: number): void {
    const t = this.tuning, spin = dot(w, up);
    // In a power slide the steering picks the angle to hold, so a drift settles and does not wind up.
    const sideways = clamp((Math.abs(this.slipAngle) - 0.12) / 0.2, 0, 1);
    const hold = Math.max(this.drift, sideways) * clamp((speed - 4) / 4, 0, 1) * (c.handbrake ? 0 : 0.35 + 0.65 * c.throttle);
    const aim = (-this.steerInput * t.driftAngle * Math.min(1, this.drift * 2) * Math.PI) / 180;
    const guide = clamp(this.slipAngle - aim, -0.7, 0.7) * t.driftControl * hold * clamp((1.35 - Math.abs(this.slipAngle)) / 0.4, 0, 1);
    // Only the part of the spin beyond a normal cornering rate is held back.
    const free = c.handbrake ? 3 : 1.7;
    const excess = Math.sign(spin) * Math.max(0, Math.abs(spin) - free);
    // Tyres alone swing the car round too lazily, so the handbrake also aims for a set spin.
    const flick = c.handbrake ? (this.steerInput * t.handbrakeSpin - spin) * 5 * clamp((speed - 2) / 6, 0, 1) : 0;
    // With the wheel let go, the car stops turning at once instead of coasting on round.
    const released = (1 - Math.min(1, Math.abs(c.steer) * 4)) * clamp((speed - 6) / 8, 0, 1) * (1 - this.drift) * (1 - sideways);
    const k = flick + guide - t.yawDamping * (0.35 * spin + 2 * excess) - hold * 2.5 * spin - released * t.straighten * spin;
    this.body.applyTorqueImpulse(scale(up, k * (touching / this.wheels.length) * this.inertia().y * dt), true);
  }

  /** Keeps a two- or three-wheeler upright. The view adds the lean into corners. */
  private keepBalance(w: Vec3, up: Vec3, forward: Vec3, dt: number): void {
    const tilt = dot(cross(up, { x: 0, y: 1, z: 0 }), forward), rate = dot(w, forward);
    const k = (tilt * 420 - rate * 30) * this.tuning.balance * this.inertia().z * dt;
    this.body.applyTorqueImpulse(scale(forward, k), true);
  }

  private steadyInAir(w: Vec3, up: Vec3, dt: number): void {
    const I = this.inertia().x;
    const tilt = cross(up, { x: 0, y: 1, z: 0 });
    const pull = up.y > 0 ? COMMON.airLevelling : 0;
    this.body.applyTorqueImpulse({
      x: (tilt.x * pull - w.x * COMMON.airDamping) * I * dt,
      y: -w.y * COMMON.airDamping * 0.3 * I * dt,
      z: (tilt.z * pull - w.z * COMMON.airDamping) * I * dt,
    }, true);
  }

  private watchForTrouble(up: Vec3, at: Vec3, speed: number, touching: number, dt: number): void {
    this.safeTimer += dt;
    const water = this.surroundings.waterSurfaceAt(at.x, at.z);
    if (touching === this.wheels.length && up.y > 0.95 && water === null && this.safeTimer > 0.5) {
      this.safeTimer = 0;
      this.recent.push({ position: { ...at }, heading: this.heading });
      if (this.recent.length > 3) Object.assign(this.safe, this.recent.shift());
    }
    this.upsideDown = up.y < 0.35 && speed < 6 ? this.upsideDown + dt : 0;
    if (this.upsideDown >= COMMON.overturnedSeconds) {
      this.place({ x: at.x, y: at.y + 0.6, z: at.z }, this.heading);
      this.events.emit('vehicle:recovered', { reason: 'overturned' });
    }
    this.sunk = water !== null && at.y < water ? this.sunk + dt : 0;
    if (this.sunk >= COMMON.sunkSeconds || at.y < -20) {
      // Well back from the edge and facing away from it, or holding the throttle would drive straight in again.
      this.recent.length = 0;
      this.place(this.safe.position, this.safe.heading + Math.PI);
      this.events.emit('vehicle:recovered', { reason: 'sunk' });
    }
  }

  protected inertia(): Vec3 {
    const { length, width, height } = this.spec.size, k = this.tuning.mass / 12;
    return { x: k * (length ** 2 + height ** 2), y: k * (length ** 2 + width ** 2), z: k * (width ** 2 + height ** 2) };
  }

  protected applyMass(): void {
    const t = this.tuning, key = `${t.mass}/${t.comHeight}/${t.comForward}`;
    if (key === this.massKey) return;
    this.massKey = key;
    this.body.setAdditionalMassProperties(
      t.mass, { x: 0, y: t.comHeight, z: t.comForward }, this.inertia(), { x: 0, y: 0, z: 0, w: 1 }, true,
    );
  }

  private readPose(): Pose {
    const p = this.body.translation(), q = this.body.rotation();
    return { position: { x: p.x, y: p.y, z: p.z }, rotation: { x: q.x, y: q.y, z: q.z, w: q.w } };
  }
}

export const scale = (a: Vec3, k: number): Vec3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
/** Wheel positions: two on an axle with a track, one on an axle without. */
const wheelPlaces = (l: WheelLayout | null): [number, number, boolean][] => {
  if (!l) return [];
  const axle = (track: number, z: number, front: boolean): [number, number, boolean][] =>
    (track > 0 ? [track / 2, -track / 2] : [0]).map((x) => [x, z, front]);
  return [...axle(l.trackFront, l.front, true), ...axle(l.trackRear, l.rear, false)];
};
const fade = (ratio: number): number => clamp((1 - ratio) * 2, 0, 1);
const yaw = (heading: number): RAPIER.Rotation => ({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) });
