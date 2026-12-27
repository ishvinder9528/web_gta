import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import sides from '../src/data/sideJobs.json';
import { CAST, FLEET, MISSIONS, type Line, type Step } from '../src/missions/MissionData';
import { FARE_PLACES } from '../src/missions/Fares';
import { LANTERNS } from '../src/missions/Lanterns';
import { RACES } from '../src/missions/Races';
import { SHOPS } from '../src/missions/Shops';
import { USE } from '../src/world/town/GroundMap';
import { Playground } from './support/story';

const lines = (s: Step): readonly Line[] => [...(s.say ?? []), ...(s.do === 'talk' ? s.lines : [])];
const spoken = MISSIONS.flatMap((m) => [...m.intro, ...m.steps.flatMap(lines), ...m.outro].map((l) => ({ ...l, in: m.id })));
const words = (t: string): number => t.trim().split(/\s+/).length;

describe('the script', () => {
  it('keeps every spoken line under eighteen words', () => {
    const hides = MISSIONS.flatMap((m) => m.steps.flatMap((s) => (s.do === 'signal' ? s.hides.map((h) => `My other aerial says ${h.near}.`) : [])));
    const places = sides.fares.greetings.flatMap((g) => FARE_PLACES.map((p) => g.replace('%s', p.name)));
    expect(spoken.length).toBeGreaterThan(40);
    for (const text of [...spoken.map((l) => l.text), ...hides, ...places, ...sides.fares.thanks, sides.fares.late]) expect(words(text), text).toBeLessThan(18);
  });

  it('gives all four of the cast something to say, and nobody says anything twice', () => {
    for (const c of CAST) expect(spoken.some((l) => l.who === c.id), c.name).toBe(true);
    expect(new Set(spoken.map((l) => l.text)).size).toBe(spoken.length);
  });

  it('opens every mission in turn, starting from none', () => {
    const done = new Set<string>();
    for (let i = 0; i < MISSIONS.length; i++) {
      const next = MISSIONS.find((m) => !done.has(m.id) && m.needs.every((n) => done.has(n)));
      expect(next).toBeDefined();
      if (next) done.add(next.id);
    }
    expect(done.size).toBe(5);
  });

  it('can fail each of them, says why, and only uses vehicles that exist', () => {
    const ids = new Set(FLEET.map((f) => f.id));
    for (const m of MISSIONS) {
      for (const s of m.steps) {
        expect(s.text.length, m.id).toBeGreaterThan(5);
        if ('vehicle' in s && s.vehicle) expect(ids.has(s.vehicle), s.vehicle).toBe(true);
        if (s.clock) expect(s.clock.late.length).toBeGreaterThan(10);
      }
      for (const v of m.setup ?? []) expect(ids.has(v.vehicle)).toBe(true);
      expect(m.reward).toBeGreaterThan(0);
    }
  });
});

describe('the places', () => {
  const play = new Playground();
  beforeAll(() => play.build());
  afterEach(() => play.close());

  it('are open ground, or water where a boat is needed', () => {
    const { live: { town } } = play.open(), land = (what: string, [x, z]: readonly [number, number]): void => {
      expect(town.map.useAt(x, z), `${what} ${x},${z}`).not.toBe(USE.built);
      expect(town.waterSurfaceAt(x, z), `${what} ${x},${z}`).toBeNull();
    };
    const sea = (what: string, [x, z]: readonly [number, number]): void => expect(town.waterSurfaceAt(x, z), `${what} ${x},${z}`).not.toBeNull();
    SHOPS.forEach((s) => land(s.name, s.at));
    LANTERNS.forEach((p, i) => land(`lantern ${i}`, p));
    RACES.forEach((r) => land(r.name, r.start));
    for (const m of MISSIONS) for (const s of m.steps) {
      if (s.do === 'collect') s.items.forEach((i) => land(i.name, i.at));
      else if (s.do === 'signal') s.hides.forEach((h) => land(h.near, h.at));
      else if (s.do === 'steer') s.gates.forEach((g) => sea('gate', g));
      else if ((s.do === 'go' || s.do === 'use') && s.at) (s.by === 'boat' ? sea : land)(s.text, s.at);
      else if (s.do === 'deliver') land(s.text, s.at);
    }
  });

  it('are far enough apart that one button means one thing', () => {
    const { live: { life } } = play.open(), spots = [...SHOPS.filter((s) => s.kind !== 'garage').map((s) => ({ n: s.name, at: s.at, r: 3.2 })), ...life.guests?.people.map((p) => ({ n: p.id, at: [p.x, p.z] as const, r: 2.8 })) ?? []];
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), `${a.n}, ${b.n}`).toBeGreaterThan(a.r + b.r)));
  });
});
