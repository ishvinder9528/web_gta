import './support/inDelhi';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MISSIONS, type SteerStep } from '../src/missions/MissionData';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const GATES = (MISSIONS.find((m) => m.id === 'yamuna')?.steps.find((s) => s.do === 'steer') as SteerStep).gates;
const steal = (): Bot => {
  const bot = play.open(['breakfast', 'cutting-chai', 'dead-signal', 'band-baaja']), { game } = bot;
  bot.accept('nimmo');
  bot.take(game.fleet.get('skiff').vehicle);
  expect(bot.stepNow).toBe(1);
  for (const [x, z] of [[300, -380], [324, -270], [324, -190], [368, -50], [374, 20], [374, 110], [412, 190], [500, 290], [528, 380]] as const) bot.sailTo(x, z, { hold: 0, limit: 60 });
  bot.sailTo(504, 441, { hold: 6, until: () => bot.stepNow === 2 });
  bot.stop();
  expect(game.prompt()).toBe('Haul the ledgers aboard');
  game.act();
  bot.wait(2.8);
  expect(bot.stepNow).toBe(3);
  return bot;
};
const run = (bot: Bot): void => {
  const { missions } = bot.game;
  let passed = 0;
  bot.live.events.on('gate:passed', () => passed++);
  GATES.forEach(([x, z], i) => bot.sailTo(x, z, { hold: 0, limit: 40, until: () => passed > i || missions.failed !== null }));
  expect(missions.failed?.reason).toBeUndefined();
  for (const [x, z] of [[298, -480], [298, -600], [298, -680]] as const) bot.sailTo(x, z, { hold: 0, limit: 30, until: () => bot.stepNow > 4 || missions.failed !== null || Math.hypot(bot.live.here.x - x, bot.live.here.z - z) < 12 });
  expect(missions.failed?.reason).toBeUndefined();
  expect(bot.stepNow).toBe(5);
  bot.sailTo(254, -460, { hold: 2, limit: 60, until: () => bot.stepNow !== 5 });
  expect(missions.done.has('yamuna')).toBe(true);
};

describe('Down the Yamuna', () => {
  it('is won by keeping to the channel at full speed', () => {
    const bot = steal(), before = bot.live.zoya.cash;
    run(bot);
    expect(bot.live.zoya.cash).toBe(before + 900);
  });

  it('is lost by dawdling, and can be run again', () => {
    const bot = steal(), { game } = bot;
    bot.wait(80, () => game.menu !== null);
    expect(game.menu?.text).toMatch(/aboard/);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(3);
    run(bot);
  });
});
