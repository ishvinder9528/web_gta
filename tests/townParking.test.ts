import { beforeAll, describe, expect, it } from 'vitest';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { fitsBay, MODELS, vehicleSpec } from '../src/vehicles/VehicleData';
import { TOWN, type Town } from '../src/world/town/Town';
import { rigFor } from './support/driving';
import { pathThrough } from './support/route';
import { blocker, follow, makeTown, surroundings } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

describe('car parks', () => {
  it('have bays that fit the vehicles in them, with room to open a door', () => {
    expect(town.bays.length).toBeGreaterThan(80);
    for (const b of town.bays) {
      expect(blocker(physics, b.at[0], 1.2, b.at[1], [b.size[0] / 2 - 0.05, 0.9, b.size[1] / 2 - 0.05], b.heading), `${b.lot} ${b.at}`).toBeNull();
    }
  });

  it('put a vehicle only where it fits, and boats only on water', () => {
    const vehicles = town.data.vehicles ?? [];
    expect(new Set(vehicles.map((v) => v.model)).size).toBe(10);
    for (const { model, at: [x, z], heading } of vehicles) {
      const spec = vehicleSpec(model), bay = town.bays.find((b) => b.at[0] === x && b.at[1] === z);
      if (bay) expect(fitsBay(spec, bay.size), `${model} in ${bay.lot}`).toBe(true);
      const { width, length } = spec.size;
      if (spec.wheels) expect(town.waterSurfaceAt(x, z), `${model} at ${x}, ${z}`).toBeNull();
      else for (const d of [-1, 0, 1]) expect(town.waterSurfaceAt(x + Math.sin(heading) * d * length * 0.5, z + Math.cos(heading) * d * length * 0.5)).not.toBeNull();
      expect(blocker(physics, x, spec.wheels ? 1.2 : -0.6, z, [width / 2 + 0.15, 0.5, length / 2 + 0.1], heading), `${model} at ${x}, ${z}`).toBeNull();
    }
  });

  it.each(TOWN.parking.map((p) => [p.name, p] as const))('%s: its longest vehicle can drive from its bay to the road', async (name, lot) => {
    const bays = town.bays.filter((b) => b.lot === name), { drive } = lot;
    const out = [(drive.min[0] + drive.max[0]) / 2, (drive.min[1] + drive.max[1]) / 2] as const;
    const model = MODELS.filter((m) => m.weight > 0 && fitsBay(m, lot.bay) && (!lot.models || lot.models.includes(m.id))).reduce((a, b) => (a.size.length > b.size.length ? a : b)).id;
    for (const bay of [bays[1], bays[bays.length - 2]]) {
      if (!bay) throw new Error('no bay');
      const dir = Math.cos(bay.heading), nose = bay.at[1] + dir * (bay.size[1] / 2 + 1.2);
      const beside = drive.min[1] >= lot.max[1] - 0.1;
      const lane = beside ? nose + dir * 2.5 : out[1], way = Math.sign(out[0] - bay.at[0]);
      const raw = [{ x: bay.at[0], z: bay.at[1] }, { x: bay.at[0], z: bay.at[1] + dir * 2.4 }];
      const turn = Math.abs(lane - (raw[1]?.z ?? 0));
      for (let k = 1; k <= 8; k++) {
        const a = (k / 8) * (Math.PI / 2);
        raw.push({ x: bay.at[0] + way * turn * (1 - Math.cos(a)), z: lane - dir * turn * (1 - Math.sin(a)) });
      }
      raw.push(beside ? { x: out[0] + way * 5, z: out[1] + 5 } : { x: out[0] + way * 12, z: lane });
      const rig = rigFor(physics, surroundings(town), bay.at[0], bay.at[1], bay.heading, model);
      const { time, hits } = follow(rig, pathThrough(raw), 25, 0.3);
      expect(hits, `bay at ${bay.at}`).toBe(0);
      expect(time, `bay at ${bay.at}`).toBeLessThan(20);
    }
  });
});
