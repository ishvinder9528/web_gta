import { METRO } from '../world/town/Metro';

/** One train: the stations it is ridden through, the first and the last included. */
export interface Leg {
  line: string;
  color: string;
  stops: string[];
  /** The end of the line it runs to, as the platform signs say. */
  towards: string;
}

export interface Trip {
  fare: number;
  minutes: number;
  legs: Leg[];
}

/** Stations that a change of trains is worth. */
const CHANGE = 2.5;
const { routes } = METRO.map;

/** The way with the fewest stops, where every change counts for a few. */
export function wayBetween(from: string, to: string): Leg[] {
  let best: Leg[] = [], least = Infinity;
  const seen = new Map<string, number>(), look = (at: string, legs: Leg[], cost: number): void => {
    if (cost >= least) return;
    if (at === to) {
      [best, least] = [legs, cost];
      return;
    }
    if (cost >= (seen.get(at) ?? Infinity)) return;
    seen.set(at, cost);
    for (const { name, color, stops } of routes) {
      const a = stops.indexOf(at);
      if (a < 0) continue;
      for (let b = 0; b < stops.length; b++) if (b !== a) {
        const ridden = b > a ? stops.slice(a, b + 1) : stops.slice(b, a + 1).reverse(), towards = (b > a ? stops.at(-1) : stops[0]) as string;
        look(stops[b] as string, [...legs, { line: name, color, stops: ridden, towards }], cost + ridden.length - 1 + CHANGE);
      }
    }
  };
  look(from, [], 0);
  return best;
}
