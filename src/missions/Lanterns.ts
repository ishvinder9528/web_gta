import data from '../data/sideJobs.json';
import type { Pair } from '../world/Kit';
import type { Stage } from './Stage';

const L = data.lanterns;
export const LANTERNS = L.at as Pair[];

/** Twenty lanterns, tucked away behind things. Finding them all earns a coat. */
export class Lanterns {
  readonly found = new Set<number>();

  constructor(private readonly stage: Stage, private readonly giveCoat: (id: string) => void) {}

  step(): void {
    const { stage } = this;
    if (stage.ride) return;
    LANTERNS.forEach(([x, z], i) => {
      if (this.found.has(i) || stage.away(x, z) > L.reach || Math.abs(stage.here.y) > 1.5) return;
      this.found.add(i);
      stage.world.events.emit('item:taken', { x, y: 0, z, name: 'lantern' });
      stage.pay(L.each, 'Lantern');
      const set = L.sets.find((s) => s.count === this.found.size);
      stage.news(set?.note ?? `Lantern ${this.found.size} of ${LANTERNS.length}`);
      if (!set) return;
      stage.pay(set.cash, 'Lanterns');
      if (set.coat) this.giveCoat(set.coat);
    });
  }
}
