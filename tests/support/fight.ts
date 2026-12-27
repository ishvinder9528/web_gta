import type { Person } from '../../src/ai/Pedestrians';
import type { ToolId } from '../../src/combat/Arsenal';
import { NO_FIGHT } from '../../src/combat/Combat';
import type { LiveTown } from './streets';

/** An open square with nothing standing in it. */
export const SQUARE = { x: -212, z: 348 };

/** Someone who stands still at a place, until something happens to them. */
export function bystander(live: LiveTown, x: number, z: number): Person {
  const p = live.life.people.people.find((q) => !q.active && !q.officer);
  if (!p) throw new Error('Nobody left');
  return Object.assign(p, { active: true, x, y: live.here.y, z, px: x, py: live.here.y, pz: z, vx: 0, vy: 0, vz: 0, mood: 'idle', time: 0, lasts: 999, health: 55, out: false, sore: Infinity, wronged: false, bold: 0, civic: 0, crime: null, arms: 'down' } satisfies Partial<Person>);
}

export function arm(live: LiveTown, tool: ToolId, rounds = 60): void {
  const { arsenal } = live.life.combat;
  arsenal.add(tool, rounds);
  arsenal.current = tool;
}

/** Presses the button once while aiming at a place, then waits. */
export function press(live: LiveTown, aim: { x: number; z: number }, wait = 0.5): void {
  live.fight = { ...NO_FIGHT, aim, attack: true, pressed: true };
  live.run(1 / 60);
  live.fight = { ...NO_FIGHT, aim };
  live.run(wait);
}
