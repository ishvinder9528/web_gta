import './support/inDelhi';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const meet = (seed = 5): Bot => {
  const bot = play.open(['breakfast', 'cutting-chai', 'dead-signal'], [{ model: 'jeep', x: -478.6, z: -318, heading: 0 }], seed), car = bot.live.vehicles[0];
  bot.accept('nimmo');
  if (!car) throw new Error('No car');
  bot.take(car);
  bot.driveTo(-478.6, -300, { limit: 20, until: () => bot.stepNow === 1 });
  expect(bot.stepNow).toBe(1);
  return bot;
};
const guard = (bot: Bot): void => {
  const { game: { fleet } } = bot, at = bot.stepNow;
  bot.escort(fleet.get('truck').vehicle, () => fleet.hands.filter((h) => h.foe && h.order && fleet.awake(h.id)).map((h) => h.vehicle), 170, () => bot.stepNow !== at);
};

describe('The Wedding Band', () => {
  it('is won by staying with the truck and knocking the jeeps away', () => {
    const bot = meet(), { live, game } = bot, before = live.zoya.cash;
    expect(live.sky.weather).toBe('storm');
    for (let tries = 0; tries < 2 && game.missions.running; tries++) {
      guard(bot);
      if (bot.stepNow === 2) guard(bot);
      if (!game.missions.failed) continue;
      bot.wait(0.1);
      bot.choose('Try again from here');
    }
    expect(game.missions.failed?.reason).toBeUndefined();
    expect(game.missions.done.has('band-baaja')).toBe(true);
    expect(live.zoya.cash).toBe(before + 600);
  }, 180000);

  it('is lost by leaving the truck to them, and can be tried again', () => {
    const bot = meet(), { game } = bot;
    bot.wait(90, () => game.menu !== null);
    expect(game.menu?.text).toMatch(/truck/);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(1);
    expect(game.fleet.get('truck').out).toBe(true);
  });
});
