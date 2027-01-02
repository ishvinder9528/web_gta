import './support/inDelhi';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import outfits from '../src/data/outfits.json';
import pickups from '../src/data/delhi/pickups.json';
import sounds from '../src/data/sounds.json';
import { CITY } from '../src/data/city';
import { CAST, FLEET, MISSIONS, type Line, type Step } from '../src/missions/MissionData';
import { FARE_PLACES } from '../src/missions/Fares';
import { LANTERNS } from '../src/missions/Lanterns';
import { RACES } from '../src/missions/Races';
import { SHOPS } from '../src/missions/Shops';
import { fitsBay, MODELS, vehicleSpec } from '../src/vehicles/VehicleData';
import { USE } from '../src/world/town/GroundMap';
import { TOWN } from '../src/world/town/Town';
import { rigFor } from './support/driving';
import { pathThrough } from './support/route';
import { Playground } from './support/story';
import { blocker, follow, surroundings } from './support/town';

const lines = (s: Step): readonly Line[] => [...(s.say ?? []), ...(s.do === 'talk' ? s.lines : [])];
const spoken = MISSIONS.flatMap((m) => [...m.intro, ...m.steps.flatMap(lines), ...m.outro]);
const words = (t: string): number => t.trim().split(/\s+/).length;
const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

describe('the script', () => {
  it('is set in Delhi, with everyone in it heard, seen and dressed', () => {
    expect(CITY.name).toBe('Delhi');
    // Those whose id begins with an x are only dressed up. They have no lines.
    for (const c of CAST.filter(({ id }) => !id.startsWith('x'))) {
      expect(spoken.some((l) => l.who === c.id), c.name).toBe(true);
      expect(Object.keys(sounds.speech)).toContain(c.id);
    }
    for (const l of spoken) expect(CAST.some((c) => c.id === l.who), l.who).toBe(true);
    for (const f of FLEET) {
      vehicleSpec(f.model);
      if (f.driver) expect(outfits.some((o) => o.name === f.driver), f.driver).toBe(true);
    }
  });

  it('keeps every line under eighteen words, and says nothing twice', () => {
    const hides = MISSIONS.flatMap((m) => m.steps.flatMap((s) => (s.do === 'signal' ? s.hides.map((h) => `My other aerial says ${h.near}.`) : [])));
    const { fares } = CITY.sides, hails = fares.greetings.flatMap((g) => FARE_PLACES.map((p) => g.replace('%s', p.name)));
    for (const text of [...spoken.map((l) => l.text), ...hides, ...hails, ...fares.thanks, fares.late, ...Object.values(CITY.lessons)]) expect(words(text), text).toBeLessThan(18);
    expect(new Set(spoken.map((l) => l.text)).size).toBe(spoken.length);
  });

  it('opens all nine missions in turn, starting from none', () => {
    const done = new Set<string>();
    for (const _ of MISSIONS) done.add(MISSIONS.find((m) => !done.has(m.id) && m.needs.every((n) => done.has(n)))?.id ?? 'none');
    expect(done).toEqual(new Set(MISSIONS.map((m) => m.id)));
    expect(done.size).toBe(9);
  });
});

describe('the places', () => {
  it('are open ground, or water where a boat is needed', () => {
    const { live: { town } } = play.open(), wrong: string[] = [];
    const land = (what: string, [x, z]: readonly number[]): void => {
      if (town.map.useAt(x as number, z as number) === USE.built || town.waterSurfaceAt(x as number, z as number) !== null) wrong.push(`${what} ${x},${z}`);
    };
    const sea = (what: string, [x, z]: readonly number[]): void => {
      if (town.waterSurfaceAt(x as number, z as number) === null) wrong.push(`${what} is dry ${x},${z}`);
    };
    SHOPS.forEach((s) => land(s.name, s.at));
    SHOPS.forEach((s) => 'bay' in s && s.bay && land(`${s.name} bay`, s.bay.at));
    LANTERNS.forEach((p, i) => land(`lantern ${i}`, p));
    RACES.forEach((r) => land(r.name, r.start));
    pickups.forEach((p) => land(p.tool, p.at));
    for (const m of MISSIONS) for (const s of m.steps) {
      if (s.do === 'collect') s.items.forEach((i) => land(i.name, i.at));
      else if (s.do === 'signal') s.hides.forEach((h) => land(h.near, h.at));
      else if (s.do === 'steer') s.gates.forEach((g) => sea('gate', g));
      else if ((s.do === 'go' || s.do === 'use') && s.at) (s.by === 'boat' ? sea : land)(s.text, s.at);
      else if (s.do === 'deliver') land(s.text, s.at);
    }
    expect(wrong).toEqual([]);
  });

  it('can be stood on, with nothing solid there', () => {
    const { live: { town, physics } } = play.open(), wrong: string[] = [];
    const spots = [...LANTERNS, ...pickups.map((p) => p.at), ...SHOPS.map((s) => s.at), CITY.station, CITY.clinic, ...MISSIONS.flatMap((m) => m.steps.flatMap((s) => (s.do === 'collect' ? s.items.map((i) => i.at) : [])))];
    for (const [x, z] of spots as [number, number][]) if (blocker(physics, x, 1, z, [0.3, 0.7, 0.3], 0) || town.waterSurfaceAt(x, z) !== null) wrong.push(`${x},${z}`);
    expect(wrong).toEqual([]);
  });

  it('are far enough apart that one button means one thing, and fares wait beside a road', () => {
    const { live: { life } } = play.open(), spots = [...SHOPS.filter((s) => s.kind !== 'garage').map((s) => ({ n: s.name, at: s.at, r: 3.2 })), ...life.guests?.people.map((p) => ({ n: p.id, at: [p.x, p.z] as const, r: 2.8 })) ?? []];
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), `${a.n}, ${b.n}`).toBeGreaterThan(a.r + b.r)));
    for (const { name, at: [x, z] } of FARE_PLACES) expect(life.lanes.spotsNear(x, z, 8).length, name).toBeGreaterThan(0);
  });
});

describe('car parks', () => {
  it('have vehicles of every kind in the city, each where it fits', () => {
    const { live: { town, physics } } = play.open(), vehicles = town.data.vehicles ?? [], wrong: string[] = [];
    expect(new Set(vehicles.map((v) => v.model)).size).toBe(12);
    for (const { model, at: [x, z], heading } of vehicles) {
      const spec = vehicleSpec(model), { width, length } = spec.size;
      for (const d of [-1, 0, 1]) if ((town.waterSurfaceAt(x + Math.sin(heading) * d * length * 0.5, z + Math.cos(heading) * d * length * 0.5) === null) !== Boolean(spec.wheels)) wrong.push(`${model} at ${x}, ${z}: water`);
      if (blocker(physics, x, spec.wheels ? 1.2 : -0.6, z, [width / 2 + 0.15, 0.5, length / 2 + 0.1], heading)) wrong.push(`${model} at ${x}, ${z}: blocked`);
    }
    expect(wrong).toEqual([]);
  });

  it.each(TOWN.parking.map((p) => [p.name, p] as const))('%s: its longest vehicle can drive from its bay to the road', (name, lot) => {
    const { live: { town, physics } } = play.open();
    const bays = town.bays.filter((b) => b.lot === name), { drive } = lot, out = [(drive.min[0] + drive.max[0]) / 2, (drive.min[1] + drive.max[1]) / 2] as const;
    const model = MODELS.filter((m) => m.weight > 0 && fitsBay(m, lot.bay) && (!lot.models || lot.models.includes(m.id))).reduce((a, b) => (a.size.length > b.size.length ? a : b)).id;
    for (const bay of [bays[1], bays[bays.length - 2]]) {
      if (!bay) throw new Error('no bay');
      const dir = Math.cos(bay.heading), nose = bay.at[1] + dir * (bay.size[1] / 2 + 1.2), beside = drive.min[1] >= lot.max[1] - 0.1;
      const lane = beside ? nose + dir * 2.5 : out[1], way = Math.sign(out[0] - bay.at[0]), raw = [{ x: bay.at[0], z: bay.at[1] }, { x: bay.at[0], z: bay.at[1] + dir * 2.4 }];
      const turn = Math.abs(lane - (raw[1]?.z ?? 0));
      for (let k = 1; k <= 8; k++) {
        const a = (k / 8) * (Math.PI / 2);
        raw.push({ x: bay.at[0] + way * turn * (1 - Math.cos(a)), z: lane - dir * turn * (1 - Math.sin(a)) });
      }
      raw.push(beside ? { x: out[0] + way * 5, z: out[1] + 5 } : { x: out[0] + way * 12, z: lane });
      const { time, hits } = follow(rigFor(physics, surroundings(town), bay.at[0], bay.at[1], bay.heading, model), pathThrough(raw), 25, 0.3);
      expect(hits, `bay at ${bay.at}`).toBe(0);
      expect(time, `bay at ${bay.at}`).toBeLessThan(20);
    }
  });
});
