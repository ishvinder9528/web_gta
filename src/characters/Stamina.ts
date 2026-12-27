import { clamp } from '../core/math';

export interface StaminaTuning {
  max: number;
  sprintDrain: number;
  regen: number;
  regenDelay: number;
  recoverAt: number;
}

/** Stamina pool. Emptying it locks sprint until it refills to `recoverAt`. */
export class Stamina {
  value: number;
  exhausted = false;
  private sinceUse = Infinity;

  constructor(private readonly tuning: StaminaTuning) {
    this.value = tuning.max;
  }

  get fraction(): number {
    return this.value / this.tuning.max;
  }

  canSprint(): boolean {
    return !this.exhausted && this.value > 0;
  }

  drain(dt: number): void {
    this.use(this.tuning.sprintDrain * dt);
  }

  /** Pays a one-off cost; refuses if there is not enough. */
  spend(cost: number): boolean {
    if (this.exhausted || this.value < cost) return false;
    this.use(cost);
    return true;
  }

  recover(dt: number): void {
    this.sinceUse += dt;
    if (this.sinceUse >= this.tuning.regenDelay) {
      this.value = clamp(this.value + this.tuning.regen * dt, 0, this.tuning.max);
    }
    if (this.exhausted && this.value >= this.tuning.recoverAt) this.exhausted = false;
  }

  private use(amount: number): void {
    this.value = Math.max(0, this.value - amount);
    this.sinceUse = 0;
    if (this.value === 0) this.exhausted = true;
  }
}
