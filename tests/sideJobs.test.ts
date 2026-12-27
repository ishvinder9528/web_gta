import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import COATS from '../src/data/coats.json';
import { FARE_PLACES } from '../src/missions/Fares';
import { LANTERNS } from '../src/missions/Lanterns';
import { RACES, type RaceSpec } from '../src/missions/Races';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const line = (r: RaceSpec): { bot: Bot } => {
  const [x, z] = r.start, bot = play.open([], [{ model: 'coupe', x, z, heading: r.heading }]), car = bot.live.vehicles[0];
  bot.live.life.traffic.most = 0;
  bot.live.zoya.cash = 1000;
  bot.put(x + 3, z + 3);
  if (!car) throw new Error('No car');
  bot.take(car);
  expect(bot.game.prompt()).toContain(r.name);
  bot.game.act();
  return { bot };
};
const race = (bot: Bot, r: RaceSpec, style: { top: number; bold: number }): void => {
  const { races } = bot.game;
  for (let i = 0; i < r.gates.length && races.running; i++) {
    const [x, z] = r.gates[i] as [number, number], after = r.gates[i + 1] ?? [x, z];
    const d = Math.hypot(after[0] - x, after[1] - z) || 1, pace = style.top;
    bot.steer(() => ({ x, z, vx: ((after[0] - x) / d) * pace, vz: ((after[1] - z) / d) * pace }), null, { ...style, hold: 0, limit: 60, until: () => races.running?.gate !== i });
  }
};

describe('races', () => {
  it.each(RACES.map((r) => [r.name, r] as const))('%s can be won in a fast car', (_, r) => {
    const { bot } = line(r), paid = 1000 - r.fee;
    expect(bot.live.zoya.cash).toBe(paid);
    // Nobody moves before the flag.
    bot.live.controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    bot.wait(2);
    expect(bot.live.driving.vehicle?.speed).toBeLessThan(0.5);
    bot.wait(1.2);
    race(bot, r, { top: 23, bold: 1.2 });
    expect(bot.game.races.running).toBeNull();
    expect(bot.game.races.best[r.id]?.place).toBe(1);
    expect(bot.live.zoya.cash).toBe(paid + (r.prizes[0] as number));
  });

  it.each(RACES.map((r) => [r.name, r] as const))('%s is lost by someone who dawdles', (_, r) => {
    const { bot } = line(r);
    bot.wait(3.2);
    race(bot, r, { top: 9, bold: 0.6 });
    expect(bot.game.races.running).toBeNull();
    expect(bot.game.races.best[r.id]?.place).toBeGreaterThan(2);
    expect(bot.live.zoya.cash).toBeLessThanOrEqual(1000);
  });

  it('are over for someone who gets out, and too dear for someone who is broke', () => {
    const r = RACES[0] as RaceSpec, { bot } = line(r), { live, game } = bot, car = live.driving.vehicle;
    bot.wait(4);
    live.driving.eject();
    bot.wait(12);
    expect(game.races.running).toBeNull();
    expect(game.races.best[r.id]).toBeUndefined();
    live.zoya.cash = 5;
    bot.put(r.start[0] + 3, r.start[1] + 3);
    if (!car) return;
    car.place({ x: r.start[0], y: 0, z: r.start[1] }, r.heading);
    bot.take(car);
    game.act();
    expect(game.races.running).toBeNull();
    expect(live.zoya.cash).toBe(5);
  });
});

describe('rickshaw fares', () => {
  const rank = (): Bot => {
    const bot = play.open([], [{ model: 'rickshaw', x: -300, z: 297, heading: Math.PI / 2 }]), cab = bot.live.vehicles[0];
    bot.put(-300, 294);
    if (!cab) throw new Error('No rickshaw');
    bot.take(cab);
    expect(bot.game.prompt()).toBe('Take fares');
    bot.game.act();
    return bot;
  };

  it('are picked up, carried and paid for by distance', () => {
    const bot = rank(), { game: { fares, people }, game, live } = bot;
    bot.live.life.traffic.most = 0;
    bot.wait(5, () => fares.fare !== null);
    const fare = fares.fare;
    if (!fare) throw new Error('Nobody wants a rickshaw');
    expect(people.length + 1).toBe(game.people.length);
    const before = live.zoya.cash;
    bot.driveTo(fare.from.x, fare.from.z, { hold: 4, top: 12, limit: 90, until: () => fare.aboard });
    expect(fare.aboard).toBe(true);
    expect(game.people).toHaveLength(people.length);
    bot.driveTo(...fare.to.at, { hold: 3, top: 14, limit: 120, until: () => fares.carried > 0 });
    expect(fares.carried).toBe(1);
    expect(live.zoya.cash).toBeGreaterThan(before + 40);
  });

  it('give up on a driver who does not turn up, and go somewhere else', () => {
    const bot = rank(), { fares } = bot.game;
    bot.wait(5, () => fares.fare !== null);
    const first = fares.fare;
    if (first) first.left = 0.1;
    bot.wait(8, () => fares.fare !== first && fares.fare !== null);
    expect(fares.fare).not.toBe(first);
    expect(fares.carried).toBe(0);
  });

  it('all go to places on a road', () => {
    const { live } = play.open();
    for (const { name, at: [x, z] } of FARE_PLACES) expect(live.life.lanes.spotsNear(x, z, 8).length, name).toBeGreaterThan(0);
  });
});

describe('lanterns still to be found', () => {
  it('are counted by district, and circled once she has half of them', () => {
    const { game } = play.open(), { lanterns } = game, sum = (key: 'found' | 'all'): number => lanterns.tracker.tally.reduce((n, t) => n + t[key], 0);
    expect([sum('found'), sum('all'), lanterns.tracker.searches.length]).toEqual([0, 20, 0]);
    for (let i = 0; i < 9; i++) lanterns.found.add(i);
    expect([sum('found'), lanterns.tracker.searches.length]).toEqual([9, 0]);
    lanterns.found.add(9);
    const { searches, lit } = lanterns.tracker;
    expect([searches.length, lit.length]).toEqual([10, 10]);
    // Each circle has its lantern in it, but not in the middle, which would give it away.
    LANTERNS.slice(10).forEach(([x, z], i) => {
      const c = searches[i], off = Math.hypot(x - (c?.x ?? 0), z - (c?.z ?? 0));
      expect(off).toBeLessThan(c?.r ?? 0);
      expect(off).toBeGreaterThan(8);
    });
  });
});

describe('a mark of her own', () => {
  it('has a line to it along the roads, and goes away on arrival', () => {
    const bot = play.open([], [{ model: 'coupe', x: -100, z: 303, heading: -1.57 }]), { game, live } = bot, car = live.vehicles[0];
    if (!car) throw new Error('No car');
    bot.take(car);
    game.setPin([-405, -200]);
    const { line } = game.guide, last = line.at(-1) as [number, number];
    expect(game.marks[0]).toMatchObject({ kind: 'pin', main: true });
    expect(line.length).toBeGreaterThan(40);
    expect(Math.hypot(last[0] + 405, last[1] + 200)).toBeLessThan(75);
    // No gaps, and never off the road.
    line.forEach(([x, z], i) => {
      const [px, pz] = line[i - 1] ?? [x, z];
      expect(Math.hypot(x - px, z - pz)).toBeLessThan(9);
      expect(live.life.lanes.spotsNear(x, z, 5).length + live.life.lanes.connectors.filter((c) => Math.hypot(c.path.at(c.path.length / 2, { x: 0, y: 0, z: 0, tx: 0, tz: 0 }).x - x) < 20).length).toBeGreaterThan(0);
    });
    expect(game.guide.street).toBe('Ghat Road');
    bot.put(-400, -200);
    bot.wait(0.5);
    expect(game.pin).toBeNull();
    expect(game.guide.line).toEqual([]);
  });
  it('leads to the job otherwise, and nowhere without one', () => {
    const bot = play.open(['low-tide', 'hot-chai', 'dead-air']), { game } = bot;
    bot.wait(0.5);
    expect(game.guide.line).toEqual([]);
    bot.accept('oriel');
    bot.wait(0.5);
    expect(game.guide.line.length).toBeGreaterThan(20);
  });
  it('is found quickly, wherever it is', () => {
    const { game } = play.open(), spent = Array.from({ length: 30 }, (_, i) => {
      const t = performance.now();
      game.setPin([-600 + i * 40, i % 2 ? 300 : -200]);
      return performance.now() - t;
    }).sort((a, b) => a - b);
    expect(spent[15]).toBeLessThan(8);
  });
});

describe('lanterns', () => {
  it('are picked up on foot, once each, and the last one earns a coat', () => {
    const bot = play.open(), { game, live } = bot, before = live.zoya.cash;
    expect(LANTERNS).toHaveLength(20);
    LANTERNS.forEach(([x, z], i) => {
      bot.put(x, z);
      expect(game.lanterns.found.has(i), `lantern ${i}`).toBe(true);
    });
    expect(live.zoya.cash).toBe(before + 20 * 25 + 300 + 1000);
    expect(game.shops.coats.has('lantern')).toBe(true);
    expect(COATS.some((c) => c.id === 'lantern')).toBe(true);
    bot.put(...(LANTERNS[0] as [number, number]));
    expect(live.zoya.cash).toBe(before + 20 * 25 + 300 + 1000);
  }, 120000);
});
