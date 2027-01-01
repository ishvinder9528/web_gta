import { CITY } from '../data/city';
import data from '../data/lessons.json';
import type { Line } from './MissionData';
import type { Stage } from './Stage';

interface Lesson {
  id: string;
  /** What to do. Names in braces are actions, shown as whatever does them at the moment. */
  text: string;
  /** The same for someone playing with their thumbs. */
  touch: string;
  say: Line[];
}
export const LESSONS: Lesson[] = data.map((l) => ({ ...l, say: l.say.map((s) => ({ ...s, text: CITY.lessons[l.id] ?? s.text })) }));
const LINES = new Set(LESSONS.flatMap((l) => l.say));

/** Metres to walk, to run and to drive before it counts as learnt. */
const WALK = 5, RUN = 9, DRIVE = 60;
/** Pause between one lesson and the next. */
const BREATHER = 0.8;

/** The first few minutes: one small thing at a time, each done once and then never mentioned again. */
export class Lessons {
  readonly taught = new Set<string>();
  /** Off until someone new sits down to play. */
  on = false;
  private far = 0;
  private wait = 0;
  private said = '';
  private was = { x: 0, z: 0 };

  constructor(private readonly stage: Stage) {}

  /** What to learn now, or null. */
  get current(): Lesson | null {
    return this.on && this.wait <= 0 ? this.next : null;
  }

  private get next(): Lesson | null {
    return LESSONS.find((l) => !this.taught.has(l.id)) ?? null;
  }

  begin(): void {
    this.on = this.next !== null;
    this.wait = BREATHER;
    this.said = '';
  }

  /** From the start, for someone who wants to hear it all again. */
  again(): void {
    this.taught.clear();
    this.begin();
  }

  skip(): void {
    for (const { id } of LESSONS) this.taught.add(id);
    this.on = false;
    this.stage.talk.hush();
  }

  /** `busy` while a job is under way, which is no time for a lesson. */
  step(dt: number, busy: boolean, pinned: boolean): void {
    const { stage, next } = this, { x, z } = stage.here, moved = Math.min(3, Math.hypot(x - this.was.x, z - this.was.z)), { ride } = stage;
    this.was = { x, z };
    if (!this.on || !next) return;
    if (busy) {
      // Whoever has found work needs no telling where it is.
      if (next.id === 'work') this.learnt('work');
      return;
    }
    // At the wheel already, so her legs have been tried.
    if (ride && (next.id === 'walk' || next.id === 'run')) {
      this.learnt(next.id);
      return;
    }
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    if (this.said !== next.id) {
      const { talk } = stage;
      // A quick learner cuts the last lesson short, but nobody else.
      if (talk.current && !LINES.has(talk.current)) return;
      talk.hush();
      this.said = next.id;
      this.far = 0;
      talk.say(next.say);
      return;
    }
    switch (next.id) {
      case 'walk': if (!ride && (this.far += moved) > WALK) this.learnt('walk'); break;
      case 'run': if (!ride && stage.world.player.sprinting && (this.far += moved) > RUN) this.learnt('run'); break;
      case 'ride': if (ride) this.learnt('ride'); break;
      case 'drive': if (ride && (this.far += moved) > DRIVE) this.learnt('drive'); break;
      case 'map': if (pinned) this.learnt('map'); break;
    }
  }

  private learnt(id: string): void {
    this.taught.add(id);
    this.wait = BREATHER;
    if (this.next) return;
    this.on = false;
  }
}
