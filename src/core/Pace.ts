/** Slower than this many seconds a frame feels slow: about 48 frames a second. */
const SLOW = 1 / 48;
/** Seconds to let everything settle after a change, and then to measure for. */
const SETTLE = 2, WATCH = 4;
/** Light graphics have to win at least this share of the time back to be worth having. */
const GAIN = 0.9;

export type Verdict = 'light' | 'full' | null;

/**
 * Watches how long frames take and decides whether to turn the graphics down. It tries that once: if
 * it does not help, the browser itself is what is slow, and the full picture comes back.
 */
export class Pace {
  private readonly times: number[] = [];
  private settling = SETTLE;
  private spent = 0;
  private before = 0;
  private state: 'watching' | 'trying' | 'done' = 'watching';

  /** Hears of one frame of play. Answers when something should change. */
  frame(seconds: number): Verdict {
    // A single long gap is the page having been away, not slow graphics.
    if (this.state === 'done' || seconds > 0.25) return null;
    if (this.settling > 0) {
      this.settling -= seconds;
      return null;
    }
    this.times.push(seconds);
    this.spent += seconds;
    if (this.spent < WATCH) return null;
    const middle = this.times.sort((a, b) => a - b)[this.times.length >> 1] as number;
    this.times.length = this.spent = 0;
    if (this.state === 'watching') {
      if (middle <= SLOW) return null;
      this.before = middle;
      this.settling = SETTLE;
      this.state = 'trying';
      return 'light';
    }
    this.state = 'done';
    return middle < this.before * GAIN ? null : 'full';
  }
}
