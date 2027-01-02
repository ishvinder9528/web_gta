import { Rng } from '../core/Rng';
import { CITY } from '../data/city';
import data from '../data/delhi/sights.json';
import type { Pair } from '../world/Kit';
import { USE, type GroundMap } from '../world/town/GroundMap';
import { landmarkArea, type LandmarkData } from '../world/town/Landmarks';
import { TOWN } from '../world/town/Town';
import { reward, type Prize } from './Sets';
import type { Stage } from './Stage';

export interface Relic {
  id: string;
  sight: string;
  name: string;
  fact: string;
  at: Pair;
}

export const RELIC_IDS: readonly string[] = CITY.look ? data.relics.map((r) => r.id) : [];
const REACH = 1.5;

/** Round the back of the place, where a visitor has no reason to look: the nearest bare ground outside its walls. */
function hide(map: GroundMap, l: LandmarkData, rng: Rng): Pair | null {
  const { min, max } = landmarkArea(l), places: Pair[] = [];
  for (const off of [1.5, 2.5, 4, 6, 9, 13]) {
    for (let x = min[0]; x <= max[0]; x += 1) places.push([x, min[1] - off]);
    for (let z = min[1]; z <= max[1]; z += 1) places.push([min[0] - off, z], [max[0] + off, z]);
    for (let x = min[0]; x <= max[0]; x += 1) places.push([x, max[1] + off]);
    const good = places.filter(([x, z]) => map.every({ min: [x - 1, z - 1], max: [x + 1, z + 1] }, 0, (u) => u === USE.open));
    if (good.length > 0) return rng.pick(good);
    places.length = 0;
  }
  return null;
}

/** One small thing at each monument, and something true about the place. */
export class Relics {
  readonly found = new Set<string>();
  readonly all: readonly Relic[];

  constructor(private readonly stage: Stage, map: GroundMap | undefined, private readonly giveCoat: (id: string) => void) {
    const rng = new Rng(8800);
    this.all = !CITY.look || !map ? [] : data.relics.flatMap((r) => {
      const place = TOWN.landmarks.find((l) => l.kind === r.id), at = place && hide(map, place, rng);
      return at ? [{ ...r, at }] : [];
    });
  }

  step(): void {
    const { stage } = this;
    if (stage.ride) return;
    for (const r of this.all) {
      if (this.found.has(r.id) || stage.away(...r.at) > REACH) continue;
      this.found.add(r.id);
      stage.world.events.emit('item:taken', { x: r.at[0], y: 0, z: r.at[1], name: r.name });
      reward(stage, data.relicSets as Prize[], this.found.size, this.all.length, 'Keepsake', data.relicPay, r.name, this.giveCoat);
      stage.news(r.fact);
    }
  }
}
