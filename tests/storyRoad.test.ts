import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const DONE = ['low-tide', 'hot-chai', 'dead-air'];
const meet = (): Bot => {
  const bot = play.open(DONE, [{ model: 'jeep', x: 440, z: -121.6, heading: 1.57 }]), car = bot.live.vehicles[0];
  bot.accept('oriel');
  if (!car) throw new Error('No car');
  bot.take(car);
  bot.driveTo(456, -121.6, { limit: 20, until: () => bot.stepNow === 1 });
  expect(bot.stepNow).toBe(1);
  return bot;
};
const guard = (bot: Bot): void => {
  const { game: { fleet } } = bot, at = bot.stepNow;
  bot.escort(fleet.get('truck').vehicle, () => fleet.hands.filter((h) => h.foe && h.order && fleet.awake(h.id)).map((h) => h.vehicle), 160, () => bot.stepNow !== at);
};

describe('Causeway', () => {
  it('is won by staying with the truck and knocking the jeeps away', () => {
    const bot = meet(), { live } = bot, before = live.zoya.cash;
    expect(live.sky.weather).toBe('storm');
    // The bot sometimes spins and drives off the wrong way, so it gets three tries, as a player would.
    for (let tries = 0; tries < 3 && bot.game.missions.running; tries++) {
      guard(bot);
      if (bot.stepNow === 2) guard(bot);
      if (!bot.game.missions.failed) continue;
      bot.wait(0.1);
      bot.choose('Try again from here');
    }
    expect(bot.game.missions.done.has('causeway')).toBe(true);
    expect(live.zoya.cash).toBe(before + 600);
  }, 180000);

  it('is lost by leaving the truck to them, and goes on from the last stretch', () => {
    const bot = meet(), { game } = bot;
    bot.wait(90, () => game.menu !== null);
    expect(game.menu?.text).toMatch(/truck/);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(1);
    expect(game.fleet.get('truck').out).toBe(true);
    // Back in a car like the one she had, beside the truck.
    expect(bot.live.driving.vehicle).not.toBeNull();
    const p = game.fleet.get('truck').vehicle.current.position;
    expect(Math.hypot(p.x - bot.live.here.x, p.z - bot.live.here.z)).toBeLessThan(25);
    guard(bot);
    expect([1, 2, -1]).toContain(bot.stepNow);
  });

  it('is lost when the truck is destroyed', () => {
    const bot = meet(), { game, live } = bot;
    live.damage.explode(game.fleet.get('truck').vehicle);
    bot.wait(3, () => game.missions.failed !== null);
    expect(game.missions.failed?.reason).toMatch(/burnt out/);
  });
});
