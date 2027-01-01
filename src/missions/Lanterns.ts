import { Rng } from '../core/Rng';
import { CITY } from '../data/city';
import { inside, type Pair } from '../world/Kit';
import { TOWN } from '../world/town/Town';
import type { Stage } from './Stage';

const L = CITY.sides.lanterns;
export const LANTERNS = L.at as Pair[];

/** A circle to search, and the lantern is somewhere in it. */
export interface Search {
  x: number;
  z: number;
  r: number;
}

export interface Tracker {
  /** The ones she has lit. */
  lit: readonly Pair[];
  /** Where the rest are, more or less, once she has found enough of them by herself. */
  searches: readonly Search[];
  /** How many she has in each district, and how many there are. */
  tally: readonly { name: string; found: number; all: number }[];
}

/** Never centred on the lantern, or there would be nothing left to find. The same circle every time. */
const CIRCLES: Search[] = LANTERNS.map(([x, z], i) => {
  const rng = new Rng(4100 + i), turn = rng.range(0, Math.PI * 2), off = L.searchReach * rng.range(0.3, 0.75);
  return { x: x + Math.sin(turn) * off, z: z + Math.cos(turn) * off, r: L.searchReach };
});

/** Twenty lanterns, tucked away behind things. Finding them all earns a coat. */
export class Lanterns {
  readonly found = new Set<number>();

  constructor(private readonly stage: Stage, private readonly giveCoat: (id: string) => void) {}

  private known: Tracker | null = null;

  /** What the maps can tell her. Worked out again only when she finds another. */
  get tracker(): Tracker {
    const { found } = this;
    if (this.known?.lit.length === found.size) return this.known;
    return this.known = {
      lit: LANTERNS.filter((_, i) => found.has(i)),
      searches: found.size < L.searchFrom ? [] : CIRCLES.filter((_, i) => !found.has(i)),
      tally: TOWN.districts.map(({ name, areas }) => {
        const here = LANTERNS.flatMap(([x, z], i) => (areas.some((a) => inside(a, x, z)) ? [i] : []));
        return { name, found: here.filter((i) => found.has(i)).length, all: here.length };
      }),
    };
  }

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
