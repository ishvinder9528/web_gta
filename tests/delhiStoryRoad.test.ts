import './support/inDelhi';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MISSIONS, type SignalStep } from '../src/missions/MissionData';
import type { Vehicle } from '../src/vehicles/Vehicle';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const HIDES = (MISSIONS.find((m) => m.id === 'dead-signal')?.steps.find((s) => s.do === 'signal') as SignalStep).hides;
const GENTLE = { bold: 0.45, top: 9, brake: 0.65, hold: 1, limit: 170 };
const use = (bot: Bot, x: number, z: number, seconds: number): void => {
  bot.put(x, z);
  expect(bot.game.prompt()).not.toBe('');
  bot.game.act();
  bot.wait(seconds + 0.3);
};
const serve = (bot: Bot, x: number, z: number, style = GENTLE): void => {
  const at = bot.stepNow;
  bot.driveTo(x, z, { ...style, until: () => bot.stepNow !== at });
};
/** Comes up behind a vehicle in a car. */
const tail = (bot: Bot, car: Vehicle, quarry: Vehicle, back = 11): void => {
  const p = quarry.current.position, x = p.x - Math.sin(quarry.heading) * back, z = p.z - Math.cos(quarry.heading) * back;
  bot.put(x + Math.cos(quarry.heading) * 2.4, z - Math.sin(quarry.heading) * 2.4);
  car.place({ x, y: 0, z }, quarry.heading);
  bot.take(car);
};

describe('Breakfast Rush', () => {
  const PARTS: [number, number][] = [[-165, -454.4], [-88, -476], [12, -405.6]];

  it('is won by finding three things and fixing the stove', () => {
    const bot = play.open(), { game, live } = bot, before = live.zoya.cash;
    bot.accept('nimmo');
    use(bot, 14, -471, 1.2);
    expect(game.clock?.name).toBe('Breakfast');
    for (const p of PARTS) bot.put(...p);
    expect(bot.stepNow).toBe(2);
    use(bot, 14, -471, 3);
    expect(live.zoya.cash).toBe(before + 300);
    expect(game.missions.open.map((m) => m.id)).toEqual(['cutting-chai', 'dead-signal']);
  });

  it('is lost when breakfast is over, and can be tried again', () => {
    const bot = play.open(), { game } = bot;
    bot.accept('nimmo');
    use(bot, 14, -471, 1.2);
    if (game.missions.running?.clock) game.missions.running.clock.left = 0.2;
    bot.wait(1);
    expect(game.menu?.text).toMatch(/Breakfast/);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(1);
  });
});

describe('Cutting Chai', () => {
  const STOPS: [number, number][] = [[-100, -280], [0, 44], [-225, 232]];

  it('is won by driving gently through New Delhi', () => {
    const bot = play.open(['breakfast']), { game, live } = bot, before = live.zoya.cash;
    live.life.traffic.most = 0;
    bot.accept('nimmo');
    bot.take(game.fleet.get('urns').vehicle);
    for (const [x, z] of STOPS) serve(bot, x, z);
    expect(game.missions.failed?.reason).toBeUndefined();
    expect(game.missions.done.has('cutting-chai')).toBe(true);
    expect(live.zoya.cash).toBeGreaterThan(before + 400);
  });

  it('is lost by driving like a racer', () => {
    const bot = play.open(['breakfast']), { game } = bot;
    bot.live.life.traffic.most = 0;
    bot.accept('nimmo');
    bot.take(game.fleet.get('urns').vehicle);
    for (const [x, z] of STOPS) if (game.missions.running) serve(bot, x, z, { bold: 1.6, top: 30, brake: 1, hold: 1, limit: 100 });
    expect(game.missions.failed?.reason).toMatch(/tea/);
  });
});

describe('Dead Signal', () => {
  const CAR = [{ model: 'saloon', x: 300, z: 481, heading: 1.57 }];
  const disable = (bot: Bot): void => {
    const { game } = bot, van = game.fleet.get('van').vehicle;
    expect(bot.ram(van, { top: 30, bold: 1.1, limit: 110, until: () => bot.stepNow !== 2 })).toBe(true);
    expect(game.missions.failed?.reason).toBeUndefined();
    bot.wait(4);
    bot.put(van.current.position.x + 2.3, van.current.position.z + 1);
    expect(game.prompt()).toBe('Rip out the jammer');
    game.act();
    bot.wait(2.4);
    expect(game.missions.done.has('dead-signal')).toBe(true);
  };

  it.each(HIDES.map((h, i) => [h.near, i] as const))('is won with the van hidden in %s', (_, i) => {
    const bot = play.open(['breakfast'], CAR), { rng } = (bot.game as unknown as { world: { rng: { pick<T>(l: readonly T[]): T } } }).world, pick = rng.pick.bind(rng);
    rng.pick = (list) => (list === (HIDES as unknown) ? list[i] as never : pick(list));
    bot.accept('biju');
    bot.put(276, 472);
    expect(bot.stepNow).toBe(1);
    const van = bot.game.fleet.get('van').vehicle, { x, z } = van.current.position, heard = [0.2, 0.5, 0.8].map((far) => {
      bot.put(276 + (x - 276) * far, 472 + (z - 472) * far);
      return bot.game.meters.find((m) => m.name === 'Signal')?.value ?? 1;
    });
    expect(heard[2]).toBeGreaterThan(heard[0] as number);
    tail(bot, bot.live.vehicles[0] as Vehicle, van);
    expect(bot.stepNow).toBe(2);
    disable(bot);
  });

  it('is lost if the van gets away', () => {
    const bot = play.open(['breakfast'], CAR);
    bot.accept('biju');
    bot.put(276, 472);
    tail(bot, bot.live.vehicles[0] as Vehicle, bot.game.fleet.get('van').vehicle);
    bot.wait(70, () => bot.game.menu !== null);
    expect(bot.game.menu?.text).toMatch(/got away/);
  });
});

describe('No Parking', () => {
  const DONE = MISSIONS.map((m) => m.id).slice(0, 5);
  const start = (): { bot: Bot; boss: Vehicle } => {
    const bot = play.open(DONE, [{ model: 'coupe', x: -190, z: -84.4, heading: 1.57 }]), boss = bot.game.fleet.get('boss').vehicle;
    bot.accept('nimmo');
    tail(bot, bot.live.vehicles[0] as Vehicle, boss);
    bot.wait(0.5, () => bot.stepNow === 1);
    expect(bot.stepNow).toBe(1);
    return { bot, boss };
  };

  it('is won by stopping the car and taking the money home', () => {
    const { bot, boss } = start(), { game, live } = bot, before = live.zoya.cash;
    expect(bot.ram(boss, { top: 30, bold: 1.1, limit: 130, until: () => bot.stepNow !== 1 })).toBe(true);
    expect(game.missions.failed?.reason).toBeUndefined();
    bot.wait(4);
    use(bot, boss.current.position.x + 2.3, boss.current.position.z + 1, 2);
    expect(bot.stepNow).toBe(3);
    bot.put(9.2, -470);
    expect(game.prompt()).toBe('Talk to Nimmo Chachi');
    game.act();
    bot.wait(40, () => { game.talk.skip(); return game.missions.running === null; });
    expect(game.missions.done.has('no-parking')).toBe(true);
    expect(live.zoya.cash).toBe(before + 1200);
    expect(game.missions.open.map((m) => m.id)).toEqual(['quick-hands', 'before-the-flood', 'missing-groom']);
  });

  it('is lost when the car gets away', () => {
    const { bot } = start();
    bot.wait(70, () => bot.game.menu !== null);
    expect(bot.game.menu?.text).toMatch(/got away/);
  });
});
