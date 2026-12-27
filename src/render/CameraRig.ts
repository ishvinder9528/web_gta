import { clamp, damp, smoothstep, type Vec3 } from '../core/math';
import { FORWARD, RIGHT, SIN_PITCH } from './PixelGrid';
import tuning from '../data/camera.json';

/** Smooth follow with look-ahead along the direction of travel, and a zoom that opens with speed. */
export class CameraRig {
  readonly focus: Vec3;
  zoom = 1;
  /** Never shakes, for players who would rather it did not. */
  steady = false;
  /** How far across and up the picture the view may lead, in metres of picture, so that thumbs and panels do not cover what it follows. */
  room: { x: number; y: number } | null = null;
  private shaking = 0;
  private clock = 0;
  private readonly look = { x: 0, z: 0 };

  constructor(start: Vec3) {
    this.focus = { ...start };
  }

  /** Where to look, shaking included. */
  get view(): Vec3 {
    const k = this.shaking * this.shaking * 0.4, t = this.clock;
    return { x: this.focus.x + Math.sin(t * 47) * k, y: this.focus.y + Math.sin(t * 61 + 1) * k * 0.7, z: this.focus.z - Math.sin(t * 53 + 2) * k };
  }

  /** 0 to 1. Dies away in about half a second. */
  shake(amount: number): void {
    if (!this.steady) this.shaking = Math.max(this.shaking, Math.min(1, amount));
  }

  cut(to: Vec3): void {
    Object.assign(this.focus, to);
    this.look.x = this.look.z = 0;
    this.zoom = 1;
  }

  update(target: Readonly<Vec3>, velocity: Readonly<Vec3>, dt: number, zoomOverride: number | null = null, driving = false): void {
    // On foot the view barely leads: a swing at every turn would make the player seem to lag behind the keys.
    const mode = driving ? tuning.driving : tuning.onFoot;
    this.clock += dt;
    this.shaking = Math.max(0, this.shaking - dt * 1.9);
    const speed = Math.hypot(velocity.x, velocity.z);
    const reach = Math.min(speed * mode.lookAheadSeconds, mode.lookAheadMax);
    const k = speed > 0.01 ? reach / speed : 0;
    const ahead = this.within({ x: velocity.x * k, z: velocity.z * k });
    this.look.x = damp(this.look.x, ahead.x, mode.lookAheadRate, dt);
    this.look.z = damp(this.look.z, ahead.z, mode.lookAheadRate, dt);

    // A follower at this rate trails by velocity / rate. Aim that much further on to cancel it.
    const lag = 1 / tuning.followRate;
    this.focus.x = damp(this.focus.x, target.x + this.look.x + velocity.x * lag, tuning.followRate, dt);
    this.focus.z = damp(this.focus.z, target.z + this.look.z + velocity.z * lag, tuning.followRate, dt);
    this.focus.y = damp(this.focus.y, target.y, tuning.verticalRate, dt);

    const wanted = zoomOverride ?? 1 + tuning.zoomOutMax * smoothstep(mode.zoomStartSpeed, mode.zoomFullSpeed, speed);
    this.zoom = damp(this.zoom, clamp(wanted, 1, 1 + tuning.zoomOutMax), tuning.zoomRate, dt);
  }

  /** Shortens a lead that would push the subject out of the clear part of the picture. */
  private within(ahead: { x: number; z: number }): { x: number; z: number } {
    const { room } = this;
    if (!room) return ahead;
    const across = clamp(ahead.x * RIGHT.x + ahead.z * RIGHT.z, -room.x, room.x), most = room.y / SIN_PITCH, up = clamp(ahead.x * FORWARD.x + ahead.z * FORWARD.z, -most, most);
    return { x: RIGHT.x * across + FORWARD.x * up, z: RIGHT.z * across + FORWARD.z * up };
  }
}
