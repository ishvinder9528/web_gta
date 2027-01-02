import type { StreetLife } from '../ai/StreetLife';
import type { PlayerController } from '../characters/PlayerController';
import type { Zoya } from '../characters/Zoya';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Damage } from '../vehicles/Damage';
import type { Driving } from '../vehicles/Driving';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Sky } from '../world/Sky';
import type { Fleet } from './Fleet';
import type { By } from './MissionData';
import type { Talk } from './Talk';

/** Everything a mission, a race or a fare may reach for. */
export interface Setting {
  events: EventBus;
  physics: PhysicsWorld;
  player: PlayerController;
  driving: Driving;
  zoya: Zoya;
  damage: Damage;
  life: StreetLife;
  sky: Sky;
  vehicles: readonly Vehicle[];
  waterAt(x: number, z: number): number | null;
  rng: Rng;
}

export type MarkKind = 'story' | 'goal' | 'item' | 'gate' | 'shop' | 'house' | 'race' | 'fare' | 'pin' | 'metro' | 'food' | 'cinema';

/** A place worth pointing out. */
export interface Mark {
  x: number;
  y: number;
  z: number;
  kind: MarkKind;
  /** Size of the ring on the ground. */
  radius: number;
  /** Points to it from the edge of the screen while it is out of sight. */
  main: boolean;
  name: string;
}

export interface Meter {
  name: string;
  /** 0 to 1. */
  value: number;
  /** Whether a full meter is good news. */
  good: boolean;
}

/** The setting, with what all jobs need to ask of it. */
export class Stage {
  constructor(readonly world: Setting, readonly fleet: Fleet, readonly talk: Talk) {}

  get here(): Vec3 {
    return this.world.zoya.here;
  }

  get ride(): Vehicle | null {
    return this.world.driving.vehicle;
  }

  away(x: number, z: number): number {
    return Math.hypot(this.here.x - x, this.here.z - z);
  }

  travels(by: By | undefined): boolean {
    const { ride } = this;
    return by === undefined || (by === 'foot' ? ride === null : ride !== null && (ride.spec.wheels !== null) === (by === 'wheels'));
  }

  /** The ground at a place, or the water. */
  heightAt(x: number, z: number): number {
    return this.world.waterAt(x, z) ?? this.world.life.heightAt(x, z);
  }

  mark(x: number, z: number, kind: MarkKind, name: string, radius = 1.6, main = true): Mark {
    return { x, y: this.heightAt(x, z), z, kind, radius, main, name };
  }

  pay(amount: number, what: string): void {
    this.world.zoya.cash += amount;
    this.world.events.emit('cash:earned', { amount, what });
  }

  news(text: string): void {
    this.world.events.emit('news', { text });
  }

  /** Moves anything standing at a place out of the way. */
  clear(x: number, z: number, reach: number, but: Vehicle | null = null): void {
    const { vehicles, life, damage } = this.world;
    for (const v of vehicles) {
      const p = v.current.position;
      if (v === but || v === this.ride || Math.hypot(p.x - x, p.z - z) > reach + v.spec.size.length / 2) continue;
      if (life.traffic.carOf(v)) life.traffic.takeAway(v);
      else if (this.fleet.of(v)) this.fleet.store(this.fleet.of(v)?.id ?? '');
      else {
        damage.mend(v);
        v.renew();
      }
    }
  }

  /** Starts afresh at a place: healthy, unwanted, and at the wheel of `ride` if there is one. */
  arrive(at: Vec3, heading: number, ride: Vehicle | null): void {
    const { zoya, player, driving, physics, life, events } = this.world;
    if (driving.vehicle) driving.eject();
    zoya.freshen();
    // The ground there has to be in the world before anything stands on it.
    physics.focus(at.x, at.z);
    physics.step();
    player.teleport(at);
    player.heading = heading;
    life.restart(at);
    if (ride) driving.enter(ride);
    events.emit('player:moved', {});
  }
}
