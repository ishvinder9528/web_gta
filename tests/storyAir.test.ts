import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MISSIONS, type SignalStep } from '../src/missions/MissionData';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const HIDES = (MISSIONS.find((m) => m.id === 'dead-air')?.steps.find((s) => s.do === 'signal') as SignalStep).hides;
const CAR = [{ model: 'saloon', x: 500, z: -2, heading: 1.57 }];
const signal = (bot: Bot): number => bot.game.meters.find((m) => m.name === 'Signal')?.value ?? -1;

/** Up to the van, in a car behind it. */
function find(bot: Bot): void {
  const { game, live } = bot, van = game.fleet.get('van').vehicle, p = van.current.position, car = live.vehicles[0];
  if (!car) throw new Error('No car');
  const x = p.x - Math.sin(van.heading) * 11, z = p.z - Math.cos(van.heading) * 11;
  bot.put(x + Math.cos(van.heading) * 2.4, z - Math.sin(van.heading) * 2.4);
  car.place({ x, y: 0, z }, van.heading);
  bot.take(car);
}

function disable(bot: Bot): void {
  const { game } = bot, van = game.fleet.get('van').vehicle;
  expect(bot.ram(van, { top: 30, bold: 1.1, limit: 110, until: () => bot.stepNow !== 2 })).toBe(true);
  expect(game.missions.failed?.reason).toBeUndefined();
  expect(bot.stepNow).toBe(3);
  bot.wait(4);
  const p = van.current.position;
  bot.put(p.x + 2.3, p.z + 1);
  expect(game.prompt()).toBe('Rip out the jammer');
  game.act();
  bot.wait(2.4);
  expect(game.missions.done.has('dead-air')).toBe(true);
}

describe('Dead Air', () => {
  it.each(HIDES.map((h, i) => [h.near, i] as const))('is won with the van hidden in %s', (_, i) => {
    const bot = play.open(['low-tide'], CAR), { rng } = (bot.game as unknown as { world: { rng: { pick<T>(l: readonly T[]): T } } }).world, pick = rng.pick.bind(rng);
    rng.pick = (list) => (list === (HIDES as unknown) ? list[i] as never : pick(list));
    bot.accept('biju');
    bot.put(536, 6);
    expect(bot.stepNow).toBe(1);
    // The meter climbs all the way there, and nothing on screen says where that is.
    expect(bot.game.marks).toHaveLength(0);
    const { x, z } = bot.game.fleet.get('van').vehicle.current.position, heard: number[] = [];
    for (const far of [0.3, 0.6, 0.85]) {
      bot.put(536 + (x - 536) * far, 6 + (z - 6) * far);
      heard.push(signal(bot));
    }
    expect(heard[1]).toBeGreaterThan(heard[0] as number);
    if ((heard[2] as number) >= 0) expect(heard[2]).toBeGreaterThan(heard[1] as number);
    find(bot);
    expect(bot.stepNow).toBe(2);
    disable(bot);
  });

  it('is lost if the van gets away, and can be tried again', () => {
    const bot = play.open(['low-tide'], CAR);
    bot.accept('biju');
    bot.put(536, 6);
    find(bot);
    bot.wait(60, () => bot.game.menu !== null);
    expect(bot.game.menu?.text).toMatch(/got away/);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(1);
    find(bot);
    disable(bot);
  });
});
