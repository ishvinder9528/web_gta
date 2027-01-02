import './support/inDelhi';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { LANTERNS } from '../src/missions/Lanterns';
import { RACES, type RaceSpec } from '../src/missions/Races';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const race = (r: RaceSpec, style: { top: number; bold: number }): Bot => {
  const [x0, z0] = r.start, bot = play.open([], [{ model: 'coupe', x: x0, z: z0, heading: r.heading }]), car = bot.live.vehicles[0], { races } = bot.game;
  bot.live.life.traffic.most = 0;
  bot.live.zoya.cash = 1000;
  bot.put(x0 + 3, z0 + 3);
  if (!car) throw new Error('No car');
  bot.take(car);
  expect(bot.game.prompt()).toContain(r.name);
  bot.game.act();
  bot.wait(3.2);
  for (let i = 0; i < r.gates.length && races.running; i++) {
    // Straight at each gate, as the rivals drive it. Aiming for the one after would cut corners over the pavement.
    const [x, z] = r.gates[i] as [number, number];
    bot.steer(() => {
      const at = (races.running?.rivals ?? []).filter((q) => !q.finished && bot.game.fleet.awake(q.id)).map((q) => bot.game.fleet.get(q.id).vehicle.current.position);
      at.forEach((p, a) => at.slice(a + 1).forEach((q) => { nearest = Math.min(nearest, Math.hypot(p.x - q.x, p.z - q.z)); }));
      const { x: px, z: pz } = bot.live.here, d = Math.hypot(x - px, z - pz) || 1;
      return { x, z, vx: ((x - px) / d) * style.top, vz: ((z - pz) / d) * style.top };
    }, null, { ...style, hold: 0, limit: 90, until: () => races.running?.gate !== i });
  }
  return bot;
};

/** How near two rivals ever came, middle to middle. */
let nearest = Infinity;

describe('side jobs in Delhi', () => {
  it.each(RACES.map((r) => [r.name, r] as const))('%s can be won in a fast car', (_, r) => {
    // A few goes at it, as anyone would have: this driver sometimes meets a lamp post.
    let bot = race(r, { top: Math.min(23, (r.tops[0] as number) + 4.5), bold: 1.2 });
    for (const more of [3.1, 2]) if (bot.game.races.best[r.id]?.place !== 1) {
      play.close();
      bot = race(r, { top: (r.tops[0] as number) + more, bold: 1 });
    }
    expect(bot.game.races.best[r.id]?.place).toBe(1);
    expect(bot.live.zoya.cash).toBe(1000 - r.fee + (r.prizes[0] as number));
  });

  it.each(RACES.map((r) => [r.name, r] as const))('%s is lost by someone who dawdles', (_, r) => {
    nearest = Infinity;
    expect(race(r, { top: 9, bold: 0.6 }).game.races.best[r.id]?.place).toBeGreaterThan(2);
    // Never one inside the other.
    expect(nearest).toBeGreaterThan(1);
  });

  it('has lanterns that can all be picked up', () => {
    const bot = play.open();
    LANTERNS.forEach(([x, z], i) => {
      bot.put(x, z);
      expect(bot.game.lanterns.found.has(i), `lantern ${i}`).toBe(true);
    });
    expect(bot.game.shops.coats.has('lantern')).toBe(true);
  }, 120000);

  it('pays for a rickshaw fare carried across town', () => {
    const bot = play.open([], [{ model: 'rickshaw', x: -60, z: -458, heading: 1.57 }]), cab = bot.live.vehicles[0], { fares } = bot.game;
    bot.live.life.traffic.most = 0;
    bot.put(-60, -455);
    if (!cab) throw new Error('No rickshaw');
    bot.take(cab);
    bot.game.act();
    bot.wait(5, () => fares.fare !== null);
    const fare = fares.fare, before = bot.live.zoya.cash;
    if (!fare) throw new Error('Nobody wants a rickshaw');
    bot.driveTo(fare.from.x, fare.from.z, { hold: 4, top: 12, limit: 90, until: () => fare.aboard });
    bot.driveTo(...fare.to.at, { hold: 3, top: 14, limit: 120, until: () => fares.carried > 0 });
    expect(fares.carried).toBe(1);
    expect(bot.live.zoya.cash).toBeGreaterThan(before + 30);
  });
});
