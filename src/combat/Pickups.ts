import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import { CITY } from '../data/city';
import data from '../data/weapons.json';
import { TOOLS, type Arsenal, type ToolId } from './Arsenal';

const P = data.pickup;

export interface Pickup extends Vec3 {
  tool: ToolId;
  rounds: number;
  /** Seconds until it is there again. */
  away: number;
  /** Dropped by someone, so it does not come back. */
  dropped: boolean;
}

/** Ammunition lying about town, and what officers let fall. */
export class Pickups {
  readonly list: Pickup[];

  constructor(private readonly events: EventBus, private readonly arsenal: Arsenal, heightAt: (x: number, z: number) => number) {
    this.list = CITY.pickups.map(({ tool, at }) => {
      const [x, z] = at as [number, number];
      return { x, y: heightAt(x, z), z, tool: tool as ToolId, rounds: packOf(tool as ToolId), away: 0, dropped: false };
    });
    events.on('officer:dropped', ({ x, y, z }) => this.list.push({ x, y, z, tool: 'pistol', rounds: 8, away: 0, dropped: true }));
  }

  /** `here` is Zoya on foot, or null. */
  step(dt: number, here: Vec3 | null): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i] as Pickup;
      p.away = Math.max(0, p.away - dt);
      if (!here || p.away > 0 || Math.hypot(p.x - here.x, p.z - here.z) > P.reach || Math.abs(p.y - here.y) > 1.2) continue;
      const fresh = !this.arsenal.has(p.tool), taken = this.arsenal.add(p.tool, p.rounds);
      if (taken === 0 && !fresh) continue;
      this.events.emit('pickup:taken', { tool: p.tool, rounds: taken, fresh });
      if (p.dropped) this.list.splice(i, 1);
      else p.away = P.returns;
    }
  }

  /** What was dropped in the street is gone by the time she is back on it. */
  clear(): void {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]?.dropped) this.list.splice(i, 1);
  }
}

function packOf(id: ToolId): number {
  const tool = TOOLS.find((t) => t.id === id);
  return tool?.gun?.pack ?? tool?.thrown?.pack ?? 0;
}
