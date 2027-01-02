import './support/inDelhi';
import { expect, it } from 'vitest';
import { LaneGraph } from '../src/ai/LaneGraph';
import { makeTown } from './support/town';

it('never leads a bus into a street it can only leave by a narrow lane', async () => {
  const { town } = await makeTown(), { lanes } = new LaneGraph(town.roads);
  for (const lane of lanes) if (!lane.tight) expect(lane.exits.some((e) => !e.to.tight), `${lane.edge.data.name} towards ${lane.junction.id}`).toBe(true);
  const chawri = lanes.filter((l) => l.edge.data.name === 'Chawri Bazar');
  expect(chawri.filter((l) => l.tight).map((l) => l.junction.id).sort()).toEqual(['chawri', 'jama']);
  // Most of the town is still open to them.
  expect(lanes.filter((l) => l.tight).length).toBeLessThan(lanes.length * 0.2);
});
