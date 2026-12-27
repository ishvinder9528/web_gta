import type { EventBus } from '../core/EventBus';
import type { Line } from './MissionData';

/** Seconds a line stays up: time to notice it, and then to read it. */
export const readingTime = (text: string): number => 1.3 + text.length * 0.052;

/** Says lines one after another. Nobody has to stand still to listen. */
export class Talk {
  current: Line | null = null;
  private left = 0;
  private readonly waiting: Line[] = [];

  constructor(private readonly events: EventBus) {}

  get quiet(): boolean {
    return this.current === null && this.waiting.length === 0;
  }

  say(lines: readonly Line[]): void {
    this.waiting.push(...lines);
    if (!this.current) this.next();
  }

  /** On to the next line. False when nobody was talking. */
  skip(): boolean {
    if (!this.current) return false;
    this.next();
    return true;
  }

  hush(): void {
    this.waiting.length = 0;
    this.current = null;
  }

  step(dt: number): void {
    if (!this.current) return;
    this.left -= dt;
    if (this.left <= 0) this.next();
  }

  private next(): void {
    this.current = this.waiting.shift() ?? null;
    if (!this.current) return;
    this.left = readingTime(this.current.text);
    this.events.emit('line:spoken', this.current);
  }
}
