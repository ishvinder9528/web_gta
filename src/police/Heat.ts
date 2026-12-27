import type { CrimeKind } from '../core/EventBus';
import { clamp } from '../core/math';
import data from '../data/police.json';

const H = data.heat;

/** What a description of Zoya would say. `vehicle` is the one she is in, or null on foot. */
export interface Look {
  coat: number;
  vehicle: number | null;
}

/**
 * How badly she is wanted, from 0 to 100. Only crimes that reach the police count. Out of their sight
 * it drains, and faster once she no longer matches the description.
 */
export class Heat {
  value = 0;
  /** Seconds since the police last saw her or heard where she was. */
  unseen = Infinity;
  /** Where that was. */
  known: { x: number; z: number } | null = null;
  look: Look = { coat: 0, vehicle: null };
  private described: Look = { coat: 0, vehicle: null };
  private readonly told = new Map<string, number>();
  private clock = 0;

  /** 0 when nobody is looking, otherwise 1 to 5. */
  get tier(): number {
    return H.tiers.reduce((n, from) => n + (this.value >= from ? 1 : 0), 0);
  }

  /** In a different coat, or a different vehicle, from the one the police know about. */
  get disguised(): boolean {
    const { look, described } = this;
    return this.value > 0 && (look.coat !== described.coat || (look.vehicle !== null && look.vehicle !== described.vehicle));
  }

  get draining(): boolean {
    return this.value > 0 && this.unseen > H.graceSeconds;
  }

  /** News of a crime. Several people reporting the same one count once. Returns whether it was news. */
  report(kind: CrimeKind, x: number, z: number): boolean {
    const key = `${kind} ${x.toFixed(1)} ${z.toFixed(1)}`, heard = this.told.has(key);
    this.told.set(key, this.clock);
    if (heard) return false;
    this.value = Math.min(100, this.value + H.crimes[kind]);
    this.seenAt(x, z);
    return true;
  }

  /** The police know where she is and what she looks like. */
  seenAt(x: number, z: number): void {
    this.known = { x, z };
    this.unseen = 0;
    this.described = { ...this.look };
  }

  /** `seen` when any officer has her in view, `running` when she is getting away from them. */
  step(dt: number, seen: boolean, running: boolean): void {
    this.clock += dt;
    for (const [key, when] of this.told) if (this.clock - when > 60) this.told.delete(key);
    if (this.value === 0) return;
    if (seen) {
      // Running from an officer is an offence of its own, up to a point.
      if (running && this.value < H.evadingCap) this.value = Math.min(H.evadingCap, this.value + H.evading * dt);
      return;
    }
    this.unseen += dt;
    if (!this.draining) return;
    const rate = (H.drain[this.tier] as number) * (this.disguised ? H.disguised : 1);
    this.value = clamp(this.value - rate * dt, 0, 100);
    if (this.value === 0) this.clear();
  }

  /** The vehicle they are looking for no longer looks like that. */
  repainted(): void {
    this.described.vehicle = null;
  }

  clear(): void {
    this.value = 0;
    this.unseen = Infinity;
    this.known = null;
  }
}
