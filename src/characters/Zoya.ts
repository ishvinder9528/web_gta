import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import { CITY } from '../data/city';
import COATS from '../data/coats.json';
import data from '../data/police.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Damage } from '../vehicles/Damage';
import type { Driving } from '../vehicles/Driving';
import type { Vehicle } from '../vehicles/Vehicle';
import { Health } from './Health';
import type { PlayerController } from './PlayerController';

const H = data.health, A = data.arrest;
/** How close to a washing line she has to stand. */
const REACH = 2.4;
/** The coats that hang on washing lines. The rest have to be bought or earned. */
export const COMMON_COATS = 4;
/** Room between her and a vehicle that is running her down. */
const TOUCH = 0.45;

export type Fate = 'arrested' | 'down';

/** Everything about Zoya beyond moving around: health, cash, what she is wearing, and what becomes of her. */
export class Zoya {
  readonly health: Health;
  cash = data.startingCash;
  /** Which of the coats she has on. */
  coat = 0;
  /** Set for a few seconds after an arrest or a knockout, while she can do nothing. */
  fate: Fate | null = null;
  private left = 0;
  private fine = 0;
  private bruised = 0;
  /** The coat waiting on each washing line. Swapping leaves hers behind. */
  private readonly hanging: number[];

  constructor(
    private readonly physics: PhysicsWorld, private readonly events: EventBus,
    readonly player: PlayerController, private readonly driving: Driving, damage: Damage, private readonly lines: readonly Vec3[],
  ) {
    this.health = new Health(events);
    this.hanging = lines.map((_, i) => 1 + (i % (COMMON_COATS - 1)));
    events.on('vehicle:impact', ({ id, force }) => {
      if (id === driving.vehicle?.id) this.health.hurt((force - H.crashFrom) * H.crash, this.here);
    });
    events.on('vehicle:exploded', (at) => {
      const { here } = this;
      this.health.hurt(H.blast * damage.blastShare(at, { ...here, y: here.y + 0.9 }), here);
    });
    events.on('player:arrested', ({ tier }) => this.stop('arrested', A.fine + A.finePerTier * Math.max(0, tier - 1)));
    events.on('player:down', () => this.stop('down', 0));
  }

  get here(): Vec3 {
    return (this.driving.vehicle?.current ?? this.player).position;
  }

  /** Gets her out of whatever she is driving, wherever it is. */
  pullOut(): void {
    this.driving.eject();
  }

  get held(): boolean {
    return this.driving.held;
  }

  set held(on: boolean) {
    this.driving.held = on;
  }

  /** The washing line within reach, and the coat on it. */
  get line(): { index: number; coat: number; name: string } | null {
    if (this.driving.vehicle || this.fate) return null;
    const { x, z } = this.player.position, index = this.lines.findIndex((l) => Math.hypot(l.x - x, l.z - z) < REACH), coat = this.hanging[index];
    return coat === undefined ? null : { index, coat, name: COATS[coat]?.name ?? '' };
  }

  swapCoat(): boolean {
    const { line } = this;
    if (!line) return false;
    this.hanging[line.index] = this.coat;
    this.coat = line.coat;
    this.events.emit('player:coat', { coat: this.coat });
    return true;
  }

  /** Call after the physics step. `near` is every vehicle that is awake. */
  step(dt: number, near: readonly Vehicle[]): void {
    this.health.step(dt);
    this.bruised = Math.max(0, this.bruised - dt);
    if (this.fate) {
      this.left -= dt;
      if (this.left <= 0) this.release(this.fate);
    } else if (!this.driving.vehicle) this.dodge(near);
  }

  /** Being hit by a moving vehicle. */
  private dodge(near: readonly Vehicle[]): void {
    const { player } = this;
    if (this.bruised > 0 || player.invulnerable || player.state === 'vault') return;
    const p = player.position;
    for (const v of near) {
      if (v.speed < H.runOverFrom || this.driving.gap(v) > TOUCH) continue;
      const c = v.current.position, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1;
      // Only what is coming towards her. Brushing past the side of a passing car does nothing.
      const closing = (v.velocity.x * dx + v.velocity.z * dz) / d;
      if (closing < H.runOverFrom) continue;
      this.bruised = 1.2;
      this.health.hurt(closing * H.runOver, p);
      player.throwBy({ x: dx / d + v.velocity.x / v.speed, y: 2 + closing * 0.2, z: dz / d + v.velocity.z / v.speed });
      return;
    }
  }

  private stop(fate: Fate, fine: number): void {
    if (this.fate) return;
    this.fate = fate;
    this.fine = fine;
    this.left = A.holdSeconds;
    if (this.driving.vehicle) this.driving.eject();
  }

  /** Well again at once, whatever had become of her. */
  freshen(): void {
    this.fate = null;
    this.bruised = 0;
    this.health.restore();
  }

  private release(fate: Fate): void {
    const [x, z] = fate === 'arrested' ? CITY.station : CITY.clinic, paid = Math.min(this.cash, this.fine);
    this.cash -= paid;
    this.fate = null;
    this.health.restore();
    // The ground there has to be in the world before she stands on it.
    this.physics.focus(x, z);
    this.physics.step();
    const floor = this.physics.ray({ x, y: 3, z }, { x: 0, y: -1, z: 0 }, 6, this.player.collider);
    this.player.teleport({ x, y: (floor?.point.y ?? 0.16) + 0.03, z });
    this.player.heading = 0;
    this.events.emit('player:released', { from: fate === 'arrested' ? 'station' : 'clinic', paid });
  }
}
