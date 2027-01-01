import RAPIER from '@dimforge/rapier3d-compat';
import type { EventBus } from '../core/EventBus';
import { approach, clamp, lerp, wrapAngle, type Vec3 } from '../core/math';
import tuning from '../data/player.json';
import { ON_FOOT, type PhysicsWorld } from '../physics/PhysicsWorld';
import { Stamina } from './Stamina';
import { probeVault, type VaultPlan } from './VaultProbe';

export type PlayerState = 'ground' | 'fall' | 'roll' | 'vault' | 'swim';

export interface PlayerIntent {
  /** Desired world direction on the ground plane, length 0..1. */
  x: number;
  z: number;
  sprint: boolean;
  /** True only on the step the button went down. */
  roll: boolean;
}

/** What the controller needs to know about the environment. */
export interface PlayerSurroundings {
  waterSurfaceAt(x: number, z: number): number | null;
  wetnessAt(x: number, z: number): number;
}

const CONTACT_OFFSET = 0.02;
const LIFT = 0.04;

/** Kinematic on-foot controller. `position` is always the point between the feet. */
export class PlayerController {
  readonly position: Vec3;
  readonly previous: Vec3;
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  readonly stamina = new Stamina(tuning.stamina);
  readonly collider: RAPIER.Collider;
  state: PlayerState = 'ground';
  stateTime = 0;
  /** Heading in radians, measured so that 0 is +z and rises towards +x. */
  heading = 0;
  sprinting = false;
  active = true;
  /** Way to face while fighting, instead of the way she is going. */
  aim: number | null = null;
  /** Metres travelled on foot; drives the walk cycle so feet do not slide. */
  stride = 0;

  private readonly body: RAPIER.RigidBody;
  private readonly mover: RAPIER.KinematicCharacterController;
  private rollDir = { x: 0, z: 1 };
  private rollCooldown = 0;
  private vault: { plan: VaultPlan; from: Vec3; exit: number; duration: number } | null = null;
  private lastFootfall = 0;
  private touchingBed = false;
  private spawn: Vec3;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly surroundings: PlayerSurroundings,
    private readonly events: EventBus,
    spawn: Vec3,
  ) {
    this.spawn = { ...spawn };
    this.position = { ...spawn };
    this.previous = { ...spawn };
    this.body = physics.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y + tuning.height / 2, spawn.z),
    );
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.capsule(tuning.height / 2 - tuning.radius, tuning.radius), this.body,
    );
    this.mover = physics.world.createCharacterController(CONTACT_OFFSET);
    this.mover.enableAutostep(tuning.stepHeight, 0.15, false);
    this.mover.enableSnapToGround(0.3);
    this.mover.setApplyImpulsesToDynamicBodies(true);
    this.mover.setCharacterMass(60);
    this.mover.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.mover.setMinSlopeSlideAngle((55 * Math.PI) / 180);
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** Roll frames ignore damage; combat reads this. */
  get invulnerable(): boolean {
    return this.state === 'roll' && this.stateTime < tuning.roll.duration * 0.7;
  }

  /** 0..1 progress of a timed state, for animation. */
  get progress(): number {
    if (this.state === 'roll') return clamp(this.stateTime / tuning.roll.duration, 0, 1);
    if (this.state === 'vault' && this.vault) return clamp(this.stateTime / this.vault.duration, 0, 1);
    return 0;
  }

  /** Off while in a vehicle: no collision, no movement. */
  setActive(active: boolean): void {
    this.active = active;
    this.body.setEnabled(active);
  }

  teleport(to: Vec3): void {
    Object.assign(this.position, to);
    Object.assign(this.previous, to);
    Object.assign(this.velocity, { x: 0, y: 0, z: 0 });
    this.vault = null;
    this.setState('ground');
    this.syncBody(true);
  }

  /** Knocked off their feet: tumbles away along the ground, through the air if `up` is large. */
  throwBy(push: Vec3): void {
    if (!this.active || this.state === 'swim') return;
    const speed = Math.hypot(push.x, push.z);
    if (speed > 0.01) this.rollDir = { x: push.x / speed, z: push.z / speed };
    this.heading = Math.atan2(this.rollDir.x, this.rollDir.z);
    this.vault = null;
    this.velocity.y = push.y;
    this.state = 'ground';
    this.setState('roll');
  }

  step(intent: PlayerIntent, dt: number): void {
    Object.assign(this.previous, this.position);
    this.stateTime += dt;
    this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    this.sprinting = false;

    switch (this.state) {
      case 'ground':
      case 'fall':
        this.stepOnFoot(intent, dt);
        break;
      case 'roll':
        this.stepRoll(dt);
        break;
      case 'vault':
        this.stepVault();
        break;
      case 'swim':
        this.stepSwim(intent, dt);
        break;
    }
    if (!this.sprinting) this.stamina.recover(dt);
    if (this.position.y < -20) this.teleport(this.spawn);
    this.syncBody(false);
  }

  private stepOnFoot(intent: PlayerIntent, dt: number): void {
    const wants = Math.hypot(intent.x, intent.z);
    const sprint = intent.sprint && wants > 0.3 && this.state === 'ground' && this.stamina.canSprint();
    if (sprint) {
      this.sprinting = true;
      this.stamina.drain(dt);
      if (this.stamina.exhausted) this.events.emit('player:exhausted', {});
    }

    if (this.state === 'ground' && wants > 0.3 && (intent.roll || sprint)) {
      if (this.tryVault(intent.x / wants, intent.z / wants, this.position.y, tuning.vault)) return;
    }
    if (intent.roll && this.state === 'ground' && this.rollCooldown === 0 && this.stamina.spend(tuning.roll.cost)) {
      this.beginRoll(intent, wants);
      return;
    }

    this.accelerate(intent, (sprint ? tuning.sprintSpeed : tuning.walkSpeed), tuning.acceleration, tuning.deceleration, dt);
    this.turnTowards(intent, wants, dt);
    this.moveWithGravity(dt);
    if (this.state === 'ground') this.trackFootsteps(dt);
    this.checkWater();
  }

  private beginRoll(intent: PlayerIntent, wants: number): void {
    this.rollDir = wants > 0.2
      ? { x: intent.x / wants, z: intent.z / wants }
      : { x: Math.sin(this.heading), z: Math.cos(this.heading) };
    this.heading = Math.atan2(this.rollDir.x, this.rollDir.z);
    this.setState('roll');
    const { x, y, z } = this.position;
    this.events.emit('player:roll', { x, y, z, wet: this.surroundings.wetnessAt(x, z) });
  }

  private stepRoll(dt: number): void {
    const speed = lerp(tuning.roll.startSpeed, tuning.roll.endSpeed, this.progress);
    this.velocity.x = this.rollDir.x * speed;
    this.velocity.z = this.rollDir.z * speed;
    const grounded = this.moveWithGravity(dt, true);
    if (this.stateTime >= tuning.roll.duration) {
      this.rollCooldown = tuning.roll.cooldown;
      this.setState(grounded ? 'ground' : 'fall');
    }
    this.checkWater();
  }

  private tryVault(x: number, z: number, baseY: number, limits: typeof tuning.vault): boolean {
    const plan = probeVault(this.physics, this.collider, this.position, { x, z }, baseY, tuning, limits);
    if (!plan || !this.stamina.spend(tuning.vault.cost)) return false;
    const distance = Math.hypot(plan.land.x - this.position.x, plan.land.z - this.position.z);
    this.heading = Math.atan2(plan.land.x - this.position.x, plan.land.z - this.position.z);
    this.vault = {
      plan,
      from: { ...this.position },
      exit: clamp(this.speed, 1.5, tuning.sprintSpeed),
      duration: tuning.vault.duration * clamp(distance / 1.4, 0.8, 1.5),
    };
    this.setState('vault');
    return true;
  }

  /** Follows a fixed arc over the obstacle. Collision is off; the landing was checked in advance. */
  private stepVault(): void {
    if (!this.vault) return;
    const { plan, from, exit, duration } = this.vault;
    const t = clamp(this.stateTime / duration, 0, 1);
    const crest = Math.max(plan.crest + 0.12, from.y, plan.land.y);
    this.position.x = lerp(from.x, plan.land.x, t);
    this.position.z = lerp(from.z, plan.land.z, t);
    const rise = Math.sin(clamp(t / 0.45, 0, 1) * (Math.PI / 2));
    const fall = clamp((t - 0.6) / 0.4, 0, 1);
    this.position.y = lerp(lerp(from.y, crest, rise), plan.land.y + CONTACT_OFFSET, fall * fall);
    if (t < 1) return;
    this.velocity.x = Math.sin(this.heading) * exit;
    this.velocity.z = Math.cos(this.heading) * exit;
    this.velocity.y = 0;
    this.vault = null;
    this.setState('ground');
    this.checkWater();
  }

  private stepSwim(intent: PlayerIntent, dt: number): void {
    const surface = this.surroundings.waterSurfaceAt(this.position.x, this.position.z);
    if (surface === null) {
      this.setState('fall');
      return;
    }
    const wants = Math.hypot(intent.x, intent.z);
    if (wants > 0.3) {
      const reach = { ...tuning.vault, maxHeight: tuning.swim.climbReach, minHeight: 0.2 };
      if (this.tryVault(intent.x / wants, intent.z / wants, surface, reach)) return;
    }
    this.accelerate(intent, tuning.swim.speed, tuning.swim.acceleration, tuning.swim.acceleration, dt);
    this.turnTowards(intent, wants, dt * 0.4);
    const floatY = surface - tuning.swim.submersion + Math.sin(this.stateTime * 2.6) * 0.05;
    // With a slope underfoot, do not sink back down it or the player can never walk out.
    this.velocity.y = clamp((floatY - this.position.y) * 5, this.touchingBed ? 0 : -4, 3);
    const grounded = this.collideAndMove(dt);
    this.touchingBed = grounded;
    this.stride += this.speed * dt;
    if (grounded && surface - this.position.y < tuning.swim.wadeDepth) this.setState('ground');
  }

  private accelerate(intent: PlayerIntent, top: number, gain: number, loss: number, dt: number): void {
    const tx = intent.x * top;
    const tz = intent.z * top;
    const dx = tx - this.velocity.x;
    const dz = tz - this.velocity.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 1e-6) return;
    const speedingUp = Math.hypot(tx, tz) >= this.speed;
    const change = Math.min(gap, (speedingUp ? gain : loss) * dt);
    this.velocity.x += (dx / gap) * change;
    this.velocity.z += (dz / gap) * change;
  }

  private turnTowards(intent: PlayerIntent, wants: number, dt: number): void {
    if (this.aim !== null && this.state === 'ground') {
      this.heading = wrapAngle(this.aim);
      return;
    }
    if (wants < 0.1) return;
    const target = Math.atan2(intent.x, intent.z);
    this.heading = wrapAngle(this.heading + approach(0, wrapAngle(target - this.heading), tuning.turnRate * dt));
  }

  private moveWithGravity(dt: number, keepState = false): boolean {
    const falling = this.velocity.y;
    this.velocity.y = Math.max(this.velocity.y - tuning.gravity * dt, -40);
    const grounded = this.collideAndMove(dt);
    if (grounded) {
      if (this.state === 'fall' && !keepState) {
        const { x, y, z } = this.position;
        if (falling < -3) this.events.emit('player:land', { x, y, z, speed: -falling, wet: this.surroundings.wetnessAt(x, z) });
        this.setState('ground');
      }
      this.velocity.y = 0;
    } else if (this.state === 'ground' && !keepState && this.velocity.y < -1.5) {
      this.setState('fall');
    }
    return grounded;
  }

  private collideAndMove(dt: number): boolean {
    const want = Math.hypot(this.velocity.x, this.velocity.z) * dt;
    let moved = this.tryMove(0, dt);
    // The mover sometimes takes the floor for a wall when the feet touch it, and stops dead on flat ground.
    // Trying again from slightly higher gets past the floor. A real wall stops both tries.
    if (want > 0.001 && Math.hypot(moved.x, moved.z) < want * 0.9) {
      const again = this.tryMove(LIFT, dt);
      if (Math.hypot(again.x, again.z) > Math.hypot(moved.x, moved.z) + 0.0005) moved = again;
      else moved = this.tryMove(0, dt);
    }
    this.position.x += moved.x;
    this.position.y += moved.y;
    this.position.z += moved.z;
    const grounded = this.mover.computedGrounded();
    if (grounded && this.velocity.y <= 0) this.standOnFloor();
    // Lose the speed that went into a wall, so the walk cycle and camera reflect real motion.
    const actual = Math.hypot(moved.x, moved.z) / dt;
    if (actual < this.speed) {
      this.velocity.x = moved.x / dt;
      this.velocity.z = moved.z / dt;
    }
    return grounded;
  }

  /** Corrects the few centimetres by which the mover lets the feet hover on level ground, or sink in, which is up to a step deep off a kerb. */
  private standOnFloor(): void {
    const { x, y, z } = this.position, above = 0.5;
    const floor = this.physics.ray({ x, y: y + above, z }, { x: 0, y: -1, z: 0 }, above + 0.1, this.collider);
    if (!floor || floor.normal.y < 0.999 || floor.distance < above - tuning.stepHeight) return;
    const level = floor.point.y + CONTACT_OFFSET + 0.001;
    if (y < level || y - level < 0.035) this.position.y = level;
  }

  /** Movement allowed from `lift` above the feet, measured from the feet themselves. */
  private tryMove(lift: number, dt: number): Vec3 {
    const { x, y, z } = this.position;
    this.collider.setTranslation({ x, y: y + lift + tuning.height / 2, z });
    this.mover.computeColliderMovement(
      this.collider,
      { x: this.velocity.x * dt, y: this.velocity.y * dt - lift, z: this.velocity.z * dt },
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, ON_FOOT,
    );
    const m = this.mover.computedMovement();
    return { x: m.x, y: m.y + lift, z: m.z };
  }

  private checkWater(): void {
    const { x, y, z } = this.position;
    const surface = this.surroundings.waterSurfaceAt(x, z);
    if (surface === null || surface - y < tuning.swim.submersion) return;
    this.events.emit('player:splash', { x, y: surface, z, size: clamp(-this.velocity.y / 6, 0.4, 1) });
    this.velocity.x *= 0.4;
    this.velocity.z *= 0.4;
    this.setState('swim');
  }

  private trackFootsteps(dt: number): void {
    this.stride += this.speed * dt;
    const spacing = this.sprinting ? 1.25 : 0.8;
    if (this.stride - this.lastFootfall < spacing) return;
    this.lastFootfall = this.stride;
    const { x, y, z } = this.position;
    this.events.emit('player:footstep', { x, y, z, speed: this.speed, wet: this.surroundings.wetnessAt(x, z) });
  }

  private setState(to: PlayerState): void {
    if (to === this.state) return;
    const from = this.state;
    this.state = to;
    this.stateTime = 0;
    this.events.emit('player:state', { from, to });
  }

  private syncBody(immediate: boolean): void {
    const centre = { x: this.position.x, y: this.position.y + tuning.height / 2, z: this.position.z };
    if (immediate) this.body.setTranslation(centre, true);
    else this.body.setNextKinematicTranslation(centre);
  }
}
