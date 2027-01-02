import { expect } from 'vitest';
import { LiveTown } from './streets';
import { makeTown } from './town';

/** Leaves the town to itself and checks that nobody is ever held up for good. */
export async function leaveAlone(x: number, z: number, seconds: number, rain: number, seed = 5): Promise<void> {
  const { physics, town } = await makeTown(), live = new LiveTown(physics, town, { x: x + 14, y: 0.2, z: z + 14 }, [], seed);
  live.player.setActive(false);
  live.rain = rain;
  live.life.populate(live.here);
  let longest = 0, passed = 0, early = 0, steps = 0, driven = 0;
  const was = new Map(live.life.traffic.cars.map((c) => [c, c.route[0]]));
  live.run(seconds, () => {
    steps++;
    driven += live.driven.length;
    for (const c of live.driven) {
      longest = Math.max(longest, c.still);
      const here = c.route[0], before = was.get(c);
      was.set(c, here);
      if (!here || here === before || here.kind !== 'connector' || here.from !== before) continue;
      passed++;
      // The stop line is a few metres back, so a slow car may still be rolling up when the light changes.
      const red = live.life.signals.light(here.junction, here.from.arm) === 'red';
      if (red && live.life.signals.redLeft(here.junction, here.from.arm) < 10 && c.panic === 0) early++;
    }
  });
  // A light takes 26 seconds to come round again.
  expect(longest).toBeLessThan(75);
  expect(passed).toBeGreaterThan(seconds * 0.4);
  expect(early).toBe(0);
  expect(live.hits.length).toBeLessThanOrEqual(Math.ceil(seconds / 100));
  // On average: a moment with every light green can empty the street for a few seconds.
  expect(driven / steps).toBeGreaterThan(12);
  for (const c of live.driven) expect(c.vehicle.current.position.y).toBeGreaterThan(-0.5);
}
