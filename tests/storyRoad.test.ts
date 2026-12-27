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
    // The bot wins about nine times in ten. Hemmed in by a pile-up it may need the second try, as a player would.
    for (let tries = 0; tries < 2 && bot.game.missions.running; tries++) {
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

  it('says when she is too far off, and forgets it once she is back', () => {
    const bot = meet(), { game, live } = bot, truck = game.fleet.get('truck').vehicle;
    bot.wait(40, () => /Back to the truck/.test(game.missions.objective?.note ?? ''));
    expect(game.missions.objective?.note).toMatch(/Back to the truck! \d+/);
    // The truck waits for her, and no jeep can break it meanwhile.
    bot.wait(3);
    expect(truck.speed).toBeLessThan(1);
    expect(game.missions.meters[0]?.value).toBeGreaterThan(0.5);
    const p = truck.current.position, car = live.driving.vehicle;
    car?.place({ x: p.x - Math.sin(truck.heading) * 12, y: 0.1, z: p.z - Math.cos(truck.heading) * 12 }, truck.heading);
    bot.wait(0.5);
    expect(game.missions.objective?.note).toBe('');
  });

  it('is lost when the truck is destroyed', () => {
    const bot = meet(), { game, live } = bot;
    live.damage.explode(game.fleet.get('truck').vehicle);
    bot.wait(3, () => game.missions.failed !== null);
    expect(game.missions.failed?.reason).toMatch(/burnt out/);
  });
});
