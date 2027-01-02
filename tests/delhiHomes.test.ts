import './support/inDelhi';
import { beforeAll, describe, expect, it } from 'vitest';
import { heightLimit } from '../src/world/town/PlotPlanner';
import { TOWN, type Town } from '../src/world/town/Town';
import { makeTown } from './support/town';

let town: Town;
beforeAll(async () => {
  ({ town } = await makeTown());
});

describe('the houses of Delhi', () => {
  it('come in every kind, with flats in many parts of the city', () => {
    const kinds = new Map<string, number>(), places = new Set<string>();
    for (const { building: b, min } of town.plan.plots) {
      kinds.set(b.home ?? 'other', (kinds.get(b.home ?? 'other') ?? 0) + 1);
      if (b.home === 'flats') places.add(town.placeAt?.(...min) ?? '');
    }
    for (const kind of ['shops', 'haveli', 'floors', 'flats', 'bungalow']) expect(kinds.get(kind) ?? 0, kind).toBeGreaterThan(100);
    expect(places.size).toBeGreaterThan(20);
  });

  it('never builds flats too low to need stairs, or so high that they hide a road', () => {
    for (const plot of town.plan.plots) {
      const { building: b } = plot, where = `${b.home} at ${plot.min.map(Math.round).join()}`;
      if (b.home === 'flats') expect(b.storeys, where).toBeGreaterThanOrEqual(3);
      expect(b.height, where).toBeLessThanOrEqual(heightLimit(town.map, plot));
    }
  });

  it('keeps old houses in the old city and bungalows in the new one', () => {
    for (const { building: b, min, max } of town.plan.plots) {
      const x = (min[0] + max[0]) / 2, z = (min[1] + max[1]) / 2, d = TOWN.districts.find((t) => t.areas.some((a) => x >= a.min[0] && x <= a.max[0] && z >= a.min[1] && z <= a.max[1]));
      if (b.home === 'haveli') expect(['old', 'centre', 'colony', 'lutyens', 'ridge'], d?.name).toContain(d?.style);
      if (b.home === 'bungalow') expect(d?.style, d?.name).not.toBe('old');
    }
  });
});
