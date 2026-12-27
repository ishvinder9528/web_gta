import type { TrackPath } from './TrackPath';

/** Times laps from progress round the loop. Cutting across the infield voids the lap. */
export class LapTimer {
  time = 0;
  last: number | null = null;
  best: number | null = null;
  running = false;
  private at: number | null = null;
  private travelled = 0;

  constructor(private readonly track: TrackPath, private readonly onLap: (seconds: number, best: boolean) => void) {}

  /** Forget the current lap, for example after leaving the car. */
  stop(): void {
    this.running = false;
    this.at = null;
    this.time = 0;
  }

  update(x: number, z: number, dt: number): void {
    const { s, offset } = this.track.locate(x, z), length = this.track.length;
    const before = this.at;
    this.at = s;
    if (before === null) return;
    const moved = s - before - length * Math.round((s - before) / length);
    if (Math.abs(moved) > 12 || Math.abs(offset) > this.track.width * 1.6) {
      this.running = false;
      return;
    }
    if (this.running) {
      this.time += dt;
      this.travelled += moved;
    }
    const crossed = moved > 0 && before > length * 0.75 && s < length * 0.25;
    if (!crossed) return;
    if (this.running && this.travelled > length * 0.9) {
      const best = this.best === null || this.time < this.best;
      this.last = this.time;
      if (best) this.best = this.time;
      this.onLap(this.time, best);
    }
    this.running = true;
    this.time = this.travelled = 0;
  }
}
