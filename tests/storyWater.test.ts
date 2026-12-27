import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MISSIONS, type SteerStep } from '../src/missions/MissionData';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const GATES = (MISSIONS.find((m) => m.id === 'high-water')?.steps.find((s) => s.do === 'steer') as SteerStep).gates;
/** As far as having the crates aboard. */
const steal = (): Bot => {
  const bot = play.open(['low-tide', 'hot-chai', 'dead-air', 'causeway']), { game } = bot;
  bot.accept('oriel');
  bot.take(game.fleet.get('skiff').vehicle);
  expect(bot.stepNow).toBe(1);
  bot.sailTo(-596, 366, { hold: 6, until: () => bot.stepNow === 2 });
  bot.stop();
  expect(game.prompt()).toBe('Haul the crates aboard');
  game.act();
  bot.wait(2.8);
  expect(bot.stepNow).toBe(3);
  expect(game.missions.load?.kind).toBe('crate');
  return bot;
};
const run = (bot: Bot): void => {
  const { missions } = bot.game;
  let passed = 0;
  bot.live.events.on('gate:passed', () => passed++);
  GATES.forEach(([x, z], i) => bot.sailTo(x, z, { hold: 0, limit: 40, until: () => passed > i || missions.failed !== null }));
  expect(missions.failed?.reason).toBeUndefined();
  expect(bot.stepNow).toBeGreaterThanOrEqual(4);
  bot.sailTo(96, -100, { hold: 0, limit: 25, until: () => bot.stepNow > 4 || missions.failed !== null });
  bot.sailTo(96, -250, { hold: 0, limit: 40, until: () => bot.stepNow > 4 || missions.failed !== null });
  expect(bot.stepNow).toBe(5);
  bot.sailTo(57, 0, { hold: 2, limit: 60, until: () => bot.stepNow !== 5 });
  expect(missions.done.has('high-water')).toBe(true);
};

describe('High Water', () => {
  it('is won by keeping to the channel at full speed', () => {
    const bot = steal(), before = bot.live.zoya.cash;
    run(bot);
    expect(bot.live.zoya.cash).toBe(before + 900);
  });

  it('is lost by dawdling, and can be run again with the crates still aboard', () => {
    const bot = steal(), { game } = bot;
    bot.wait(80, () => game.menu !== null);
    expect(game.menu?.text).toMatch(/aboard/);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(3);
    expect(game.fleet.of(bot.live.driving.vehicle)?.id).toBe('skiff');
    expect(game.missions.load?.kind).toBe('crate');
    run(bot);
  });
});
