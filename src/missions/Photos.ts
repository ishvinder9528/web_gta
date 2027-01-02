import data from '../data/delhi/sights.json';
import type { Sight } from '../ai/Visitors';
import { reward, type Prize } from './Sets';
import type { Stage } from './Stage';

/** How far off she has to stand to get all of it in. */
const NEAR = 2, FAR = 20;

/** The newspaper pays for a picture of every sight in Delhi. Each is taken from in front, where the whole of it can be seen. */
export class Photos {
  readonly taken = new Set<string>();
  readonly sights: readonly Sight[];
  /** Seconds left of the flash. */
  flash = 0;

  constructor(private readonly stage: Stage) {
    const all = stage.world.life?.streets.sights ?? [];
    this.sights = all.filter((s, i) => all.findIndex((o) => o.name === s.name) === i);
  }

  step(dt: number): void {
    this.flash = Math.max(0, this.flash - dt);
  }

  get here(): Sight | null {
    const { stage } = this, { x, z } = stage.here;
    if (stage.ride) return null;
    return this.sights.find(({ name, min, max }) => {
      if (this.taken.has(name)) return false;
      const dx = Math.max(min[0] - x, 0, x - max[0]), dz = Math.max(min[1] - z, 0, z - max[1]), d = Math.hypot(dx, dz);
      return d > NEAR && d < FAR && (x > max[0] || z > max[1]);
    }) ?? null;
  }

  take(s: Sight): void {
    const { stage } = this;
    this.taken.add(s.name);
    this.flash = 0.35;
    stage.world.events.emit('photo:taken', { name: s.name });
    reward(stage, data.photoSets as Prize[], this.taken.size, this.sights.length, 'Photograph', data.photoPay, `Picture: ${s.name}`, () => undefined);
  }
}
