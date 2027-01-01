import type { Rect } from '../Kit';

/** A place of worship or remembrance. Anyone may walk in, nobody may fight there, and the police wait outside. */
export interface Holy extends Rect {
  name: string;
}

/** The holy place at a spot, or within `margin` metres of it. */
export function holyAt(places: readonly Holy[], x: number, z: number, margin = 0): Holy | null {
  return places.find(({ min, max }) => x > min[0] - margin && x < max[0] + margin && z > min[1] - margin && z < max[1] + margin) ?? null;
}
