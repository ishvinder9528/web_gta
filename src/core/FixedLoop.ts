/** Accumulator for a fixed simulation step with a render interpolation factor. */
export class FixedLoop {
  readonly step: number;
  private accumulator = 0;
  private readonly maxSteps: number;

  constructor(hz = 60, maxSteps = 5) {
    this.step = 1 / hz;
    this.maxSteps = maxSteps;
  }

  /** Runs due steps and returns alpha in [0, 1) between the previous and current state. */
  advance(frameSeconds: number, onStep: (dt: number) => void): number {
    this.accumulator += Math.max(0, frameSeconds);
    let steps = 0;
    while (this.accumulator >= this.step - 1e-9 && steps < this.maxSteps) {
      onStep(this.step);
      this.accumulator = Math.max(0, this.accumulator - this.step);
      steps++;
    }
    // After a long stall, drop the backlog instead of spiralling.
    if (steps === this.maxSteps) this.accumulator %= this.step;
    return Math.min(this.accumulator / this.step, 0.999999);
  }
}
