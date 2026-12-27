import type { EventBus } from '../core/EventBus';
import { approach, clamp, type Vec3 } from '../core/math';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { COMMON, type Tuning, type VehicleSpec } from './VehicleData';
import { add, cross, dot, GRAVITY, rotate, scale, Vehicle, type VehicleControls, type VehicleSurroundings } from './Vehicle';

/** How deep it sits when still. The body origin is the bottom of the hull. */
const DRAUGHT = 0.42;

/** Speedboat: floats on four points, is pushed by its outboard and slides wide in turns. */
export class Boat extends Vehicle {
  /** 0 to 1: how much of the hull is in the water. */
  afloat = 0;
  private clock = 0;
  private aground = 0;

  override step(controls: VehicleControls, dt: number): void {
    if (this.wrecked) return;
    this.applyMass();
    this.clock += dt;
    const t = this.tuning, body = this.body;
    const q = body.rotation(), origin = body.translation(), v = body.linvel(), w = body.angvel(), com = body.worldCom();
    const forward = rotate(q, { x: 0, y: 0, z: 1 }), up = rotate(q, { x: 0, y: 1, z: 0 }), left = rotate(q, { x: 1, y: 0, z: 0 });
    const speed = Math.hypot(v.x, v.z), I = this.inertia();
    this.forwardSpeed = dot(v, forward);
    this.slipAngle = speed > 2 ? Math.atan2(dot(v, left), Math.abs(this.forwardSpeed)) : 0;

    const weight = t.mass * GRAVITY * COMMON.gravityScale, hx = this.spec.size.width * 0.4, hz = this.spec.size.length * 0.36;
    let wet = 0;
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      const p = add(origin, rotate(q, { x: sx * hx, y: 0, z: sz * hz }));
      const surface = this.surroundings.waterSurfaceAt(p.x, p.z);
      if (surface === null) continue;
      const wave = 0.05 * Math.sin(this.clock * 1.7 + p.x * 0.5 + p.z * 0.35);
      const depth = surface + wave - p.y;
      if (depth <= 0) continue;
      wet++;
      const rising = dot(add(v, cross(w, add(p, com, -1))), up);
      const damping = 2 * t.hullBob * Math.sqrt((weight / DRAUGHT) * t.mass) / 4;
      const lift = clamp((weight / 4) * Math.min(3, depth / DRAUGHT) - damping * rising, 0, weight);
      body.applyImpulseAtPoint({ x: 0, y: lift * dt, z: 0 }, p, true);
    }
    this.afloat = wet / 4;

    const pedals = this.readPedals(controls);
    const steer = COMMON.steerIn / (1 + (speed / t.steerCalm) ** 2);
    this.steerInput = approach(this.steerInput, controls.steer, (controls.steer === 0 ? COMMON.steerOut : steer) * dt);
    this.steerAngle = this.steerInput * 0.5;
    if (wet > 0) {
      const flat = Math.hypot(forward.x, forward.z) || 1, nose = { x: forward.x / flat, y: 0, z: forward.z / flat }, side = { x: nose.z, y: 0, z: -nose.x };
      const along = dot(v, nose), across = dot(v, side);
      // The brake pedal throws the propeller into reverse, so it slows far more gently than a car.
      const slow = pedals.brake * 5 + pedals.coast * t.engineBraking + (controls.handbrake ? 1.5 : 0);
      const push = (pedals.force / t.mass) * dt - clamp(along, -slow * dt, slow * dt);
      const hold = -across * Math.min(1, t.hullGrip * dt);
      body.applyImpulse(scale(add(scale(nose, push), side, hold), t.mass * this.afloat), true);
      // Steering needs way on, or the propeller pushing past the rudder.
      const bite = clamp(along / 6, -0.6, 1) + (along >= 0 ? controls.throttle * 0.35 : 0);
      const turn = this.steerInput * t.hullTurn * clamp(bite, -0.6, 1);
      const roll = dot(cross(up, { x: 0, y: 1, z: 0 }), forward);
      const torque = add(
        { x: 0, y: (turn - w.y) * 4 * I.y * this.afloat * dt, z: 0 },
        // Bow up under power, and a lean into the turn.
        add(scale(left, -controls.throttle * this.power * 1.6 * I.x * dt), forward, (-turn * speed * 0.35 + roll * 6) * I.z * dt),
      );
      body.applyTorqueImpulse(torque, true);
    }
    this.watchWater(up, origin, speed, wet, dt);
  }

  private watchWater(up: Vec3, at: Vec3, speed: number, wet: number, dt: number): void {
    this.safeTimer += dt;
    if (wet === 4 && up.y > 0.9 && this.safeTimer > 0.5) {
      this.safeTimer = 0;
      this.safe.position = { ...at };
      this.safe.heading = this.heading;
    }
    this.upsideDown = up.y < 0.35 && speed < 6 ? this.upsideDown + dt : 0;
    // The end of the hull may ride up a bank. Only a boat fully out of the water is stranded.
    this.aground = wet === 0 && speed < 3 ? this.aground + dt : 0;
    const over = this.upsideDown >= COMMON.overturnedSeconds;
    if (!over && this.aground < COMMON.agroundSeconds && at.y > -20) return;
    this.aground = 0;
    this.place(this.safe.position, this.safe.heading);
    this.events.emit('vehicle:recovered', { reason: over ? 'overturned' : 'aground' });
  }
}

/** Builds the right kind of vehicle for a model. Boats start at the water's surface wherever they are put. */
export function createVehicle(
  physics: PhysicsWorld, spec: VehicleSpec, tuning: Tuning, surroundings: VehicleSurroundings, events: EventBus, at: Vec3, heading: number, id = 0,
): Vehicle {
  if (spec.wheels) return new Vehicle(physics, spec, tuning, surroundings, events, at, heading, id);
  const surface = surroundings.waterSurfaceAt(at.x, at.z) ?? at.y;
  return new Boat(physics, spec, tuning, surroundings, events, { ...at, y: surface - DRAUGHT }, heading, id);
}
