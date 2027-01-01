import './support/inDelhi';
import { beforeAll, describe, expect, it } from 'vitest';
import { Health } from '../src/characters/Health';
import { EventBus } from '../src/core/EventBus';
import type { Stage } from '../src/missions/Stage';
import { Tapris } from '../src/missions/Tapris';
import { OUTFITS } from '../src/characters/PeopleArt';
import { CITY } from '../src/data/city';
import type { Look } from '../src/data/look';
import menu from '../src/data/delhi/tapris.json';
import hindi from '../src/data/delhi/words.json';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { STALLS } from '../src/world/town/Bazaar';
import { USE } from '../src/world/town/GroundMap';
import { landmarkArea } from '../src/world/town/Landmarks';
import { stallArea } from '../src/world/town/StallPlanner';
import { TOWN, type Town } from '../src/world/town/Town';
import { blocker, makeTown } from './support/town';

let physics: PhysicsWorld, town: Town;
const look = CITY.look as Look;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

describe('the streets of Delhi', () => {
  it('have something at the roadside nearly everywhere, and tea most of all', () => {
    const { stalls } = town.plan, count = new Map<string, number>();
    for (const s of stalls) count.set(s.kind, (count.get(s.kind) ?? 0) + 1);
    for (const kind of Object.keys(STALLS)) expect(count.get(kind) ?? 0, kind).toBeGreaterThan(0);
    expect(count.get('tapri')).toBeGreaterThan(40);
    for (const d of TOWN.districts) if (['old', 'east'].includes(d.style ?? '')) {
      expect(stalls.some((s) => town.placeAt?.(...s.at) === d.name), d.name).toBe(true);
    }
  });

  it('keep every stall off the roads, the pavements and the holy ground', () => {
    const marks = TOWN.landmarks.filter((l) => l.holy).map((l) => landmarkArea(l));
    for (const s of town.plan.stalls) {
      const a = stallArea(s), where = `${s.kind} ${s.at.map(Math.round).join()}`;
      expect(town.map.every(a, 0, (use) => use === USE.built), where).toBe(true);
      for (const r of [...marks, ...(TOWN.clear ?? [])]) expect(a.max[0] <= r.min[0] || a.min[0] >= r.max[0] || a.max[1] <= r.min[1] || a.min[1] >= r.max[1], where).toBe(true);
    }
  });

  it('let her walk up to each of them', () => {
    const shut: string[] = [];
    for (const s of town.plan.stalls) {
      if (!(s.kind in menu)) continue;
      const deep = STALLS[s.kind].size[1] / 2 + 0.6, [x, z] = [s.at[0] + s.front[0] * deep, s.at[1] + s.front[1] * deep];
      const free = [-1, -0.5, 0, 0.5, 1].some((k) => !blocker(physics, x + s.front[1] * k, 1.1, z - s.front[0] * k, [0.25, 0.7, 0.25], 0));
      if (!free) shut.push(`${s.kind} ${x.toFixed(1)},${z.toFixed(1)}`);
    }
    expect(shut).toEqual([]);
  });

  it('only name things that exist', () => {
    const names = new Set(OUTFITS.map((o) => o.name)), ids = new Set(TOWN.districts.map((d) => d.id));
    for (const f of town.plan.folk) expect(names, f.outfit).toContain(f.outfit);
    for (const s of Object.values(look.streets)) for (const k of s.kinds) expect(Object.keys(STALLS), k).toContain(k);
    for (const [id, word] of Object.entries(look.names)) {
      expect(ids, id).toContain(id);
      expect(Object.keys(hindi), word).toContain(word);
      expect(town.plan.stalls.some((s) => s.words?.[0] === word), word).toBe(true);
    }
    for (const t of Object.values(menu)) for (const l of t.lines) expect(l.split(' ').length, l).toBeLessThan(18);
  });
});

describe('stopping for tea', () => {
  const visit = (cash: number, hurt: number) => {
    const events = new EventBus(), news: string[] = [], spent: number[] = [], health = new Health(events), tea = town.plan.stalls.find((s) => s.kind === 'tapri');
    if (!tea) throw new Error('No tea');
    health.hurt(hurt, { x: 0, z: 0 });
    events.on('cash:spent', ({ amount }) => spent.push(amount));
    const zoya = { cash, health, here: { x: tea.at[0] + tea.front[0] * 2.6, y: 0, z: tea.at[1] + tea.front[1] * 2.6 } }, stage = {
      ride: null as unknown, world: { zoya, events, life: { streets: town.streets } },
      news: (t: string) => news.push(t),
    };
    return { stage, zoya, news, spent, tapris: new Tapris(stage as unknown as Stage) };
  };

  it('costs ten rupees and does her good', () => {
    const { tapris, zoya, news, spent } = visit(50, 60), before = zoya.health.value, treat = tapris.here;
    expect(treat && tapris.prompt(treat)).toBe('Cutting chai, Rs 10');
    if (treat) tapris.take(treat);
    expect(zoya.cash).toBe(40);
    expect(spent).toEqual([10]);
    expect(zoya.health.value).toBe(before + 30);
    expect(news).toHaveLength(1);
    // One glass at a time.
    expect(tapris.here).toBeNull();
    tapris.step(5);
    expect(tapris.here).not.toBeNull();
  });

  it('is not served on credit, or through a car window', () => {
    const { tapris, zoya, stage, spent } = visit(5, 60), before = zoya.health.value, treat = tapris.here;
    if (treat) tapris.take(treat);
    expect([zoya.cash, zoya.health.value, spent.length]).toEqual([5, before, 0]);
    tapris.step(5);
    stage.ride = {};
    expect(tapris.here).toBeNull();
  });
});
