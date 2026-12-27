import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import COATS from '../src/data/coats.json';
import { SHOPS } from '../src/missions/Shops';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

const shop = (id: string) => SHOPS.find((s) => s.id === id) as (typeof SHOPS)[number];
const enter = (bot: Bot, id: string): void => {
  bot.put(...shop(id).at);
  bot.game.act();
  expect(bot.game.menu?.title).toBe(shop(id).name);
};
/** At the wheel of a saloon, in the doorway of a garage. */
const garage = (): Bot => {
  const [x, z] = shop('terminal-garage').at, bot = play.open([], [{ model: 'saloon', x, z, heading: 0 }]), car = bot.live.vehicles[0];
  bot.live.zoya.cash = 5000;
  bot.put(x + 2.5, z);
  if (!car) throw new Error('No car');
  bot.live.damage.hurt(car, 50);
  bot.take(car);
  bot.game.act();
  expect(bot.game.menu?.title).toBe('Ghat Motors');
  return bot;
};

describe('garages', () => {
  it('mend a car for the price of its damage', () => {
    const bot = garage(), { live, game } = bot, car = live.vehicles[0];
    if (!car) return;
    const price = game.menu?.items[0]?.price ?? 0;
    expect(price).toBeGreaterThan(90);
    bot.choose('Repair');
    expect(live.damage.of(car).health).toBe(100);
    expect(live.zoya.cash).toBe(5000 - price);
    expect(() => bot.choose('Repair')).toThrow();
    bot.choose('Leave');
    expect(game.menu).toBeNull();
  });

  it('respray it, so the police look for the wrong car', () => {
    const bot = garage(), { live, game } = bot, { heat } = live.life.police;
    heat.value = 60;
    heat.seenAt(0, 0);
    expect(heat.disguised).toBe(false);
    bot.choose('Respray');
    bot.choose('Plum');
    expect(live.zoya.cash).toBe(4910);
    expect(heat.disguised).toBe(true);
    expect(() => bot.choose('Plum')).toThrow();
    bot.choose('Back');
    expect(game.menu?.title).toBe('Ghat Motors');
  });

  it('fit parts to every vehicle of that kind she drives, and to nobody else\'s', () => {
    const bot = garage(), { live, game } = bot, car = live.vehicles[0];
    if (!car) return;
    bot.choose('Upgrades');
    for (const n of [1, 2, 3]) bot.choose(`Engine ${n}`);
    expect(() => bot.choose('Engine 3')).toThrow();
    bot.choose('Frame 1');
    expect(car.fittings.engine).toBeGreaterThan(0.2);
    expect(live.zoya.cash).toBe(5000 - 200 - 450 - 900 - 160);
    game.menu = null;
    live.driving.eject();
    bot.wait(0.1);
    expect(car.fittings.engine).toBe(0);
    bot.take(car);
    expect(car.fittings.engine).toBeGreaterThan(0.2);
  });

  it('sell nothing to someone without the money', () => {
    const bot = garage();
    bot.live.zoya.cash = 10;
    bot.choose('Upgrades');
    expect(bot.game.menu?.items.filter((i) => i.price !== undefined).every((i) => i.off)).toBe(true);
    expect(bot.game.menu?.items.some((i) => i.label === 'Back' && !i.off)).toBe(true);
  });

  it('are for vehicles only', () => {
    const bot = play.open();
    bot.put(...shop('terminal-garage').at);
    expect(bot.game.prompt()).toBe('');
  });
});

describe('the other shops', () => {
  it('sell coats, and remember which are hers', () => {
    const bot = play.open(), { live, game } = bot, plum = COATS.findIndex((c) => c.id === 'plum');
    live.zoya.cash = 1000;
    enter(bot, 'tailor');
    bot.choose(`The ${COATS[plum]?.name} coat`);
    expect(live.zoya.coat).toBe(plum);
    expect(live.zoya.cash).toBe(1000 - (COATS[plum]?.price ?? 0));
    const paid = live.zoya.cash;
    bot.choose(`The ${COATS[0]?.name} coat`);
    bot.choose(`The ${COATS[plum]?.name} coat`);
    expect(live.zoya.cash).toBe(paid);
    expect(game.menu?.items.find((i) => i.label.includes(COATS.find((c) => c.price === null)?.name ?? '?'))?.off).toBe(true);
  });

  it('sell tools and rounds, but no more than she can carry', () => {
    const bot = play.open(), { arsenal } = bot.live.life.combat;
    bot.live.zoya.cash = 5000;
    enter(bot, 'chandler');
    expect(arsenal.has('pistol')).toBe(false);
    bot.choose('Pistol');
    expect(arsenal.has('pistol')).toBe(true);
    for (let i = 0; i < 40; i++) {
      const item = bot.game.menu?.items.find((o) => o.label === '16 for the pistol');
      if (!item) break;
      bot.game.menu = item.pick();
    }
    expect(bot.game.menu?.items.some((i) => i.label === 'Pistol rounds' && i.off)).toBe(true);
    const cash = bot.live.zoya.cash;
    expect(cash).toBeGreaterThan(3500);
  });
});

describe('safehouses', () => {
  it('are bought once, let her sleep, and lose the police', () => {
    const bot = play.open(), { live, game } = bot;
    live.zoya.cash = 1300;
    enter(bot, 'loft');
    bot.choose('Buy it');
    expect(live.zoya.cash).toBe(100);
    live.sky.hour = 20;
    live.life.police.heat.value = 30;
    live.zoya.health.hurt(40, { x: 0, z: 0 });
    bot.choose('Sleep for 8 hours');
    expect(live.sky.hour).toBeCloseTo(4, 1);
    expect(live.zoya.health.value).toBe(100);
    expect(live.life.police.heat.value).toBe(0);
    expect(game.menu).toBeNull();
    enter(bot, 'loft');
    bot.choose('Wardrobe');
    expect(game.menu?.items.length).toBeGreaterThan(1);
  });

  it.each(['loft', 'terrace'])('keep a car parked at the %s until she takes it away', (id) => {
    const { bay } = shop(id);
    if (!bay) throw new Error('No bay');
    const [x, z] = bay.at, bot = play.open([], [{ model: 'saloon', x, z, heading: bay.heading }]), { game: { shops }, live } = bot, car = live.vehicles[0];
    if (!car) return;
    bot.put(x, z + 3);
    // It fits: nothing knocks it or throws it out.
    expect(live.hits.filter((h) => h.id === car.id)).toHaveLength(0);
    expect(Math.hypot(car.current.position.x - x, car.current.position.z - z)).toBeLessThan(0.5);
    bot.take(car);
    live.driving.eject();
    expect(shops.kept).toEqual({});
    shops.houses.add(id);
    bot.take(car);
    live.driving.eject();
    expect(shops.kept[id]?.model).toBe('saloon');
    bot.take(car);
    expect(shops.kept).toEqual({});
  });
});
