import type { EventBus } from '../core/EventBus';
import data from '../data/police.json';

const H = data.health;

/** Zoya's health. It comes back by itself once nothing has hurt her for a while. */
export class Health {
  value = H.max;
  /** Nothing hurts her, as behind the title. */
  safe = false;
  private quiet = 0;

  constructor(private readonly events: EventBus) {}

  get fraction(): number {
    return this.value / H.max;
  }

  get down(): boolean {
    return this.value <= 0;
  }

  hurt(amount: number, at: { x: number; z: number }): void {
    if (this.down || this.safe || amount <= 0) return;
    this.value = Math.max(0, this.value - amount);
    this.quiet = 0;
    this.events.emit('player:hurt', { amount, left: this.value });
    if (this.down) this.events.emit('player:down', { x: at.x, z: at.z });
  }

  step(dt: number): void {
    if (this.down) return;
    this.quiet += dt;
    if (this.quiet > H.regenDelay) this.value = Math.min(H.max, this.value + H.regen * dt);
  }

  /** Gives some back at once, as a meal does. */
  mend(amount: number): void {
    if (!this.down) this.value = Math.min(H.max, this.value + amount);
  }

  restore(): void {
    this.value = H.max;
    this.quiet = 0;
  }
}
