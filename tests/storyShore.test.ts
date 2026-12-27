import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Bot } from './support/bot';
import { shortest } from './support/route';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());

/** The parts of the ferry's engine, in the order given. */
const collect = (bot: Bot, places: [number, number][]): void => { for (const [x, z] of places) bot.put(x, z); };
const PARTS: [number, number][] = [[-56, 338], [-212, 5], [-336, 62]];
const FERRY: [number, number] = [-319, 370.4];
const use = (bot: Bot, x: number, z: number, seconds: number): void => {
  bot.put(x, z);
  expect(bot.game.prompt()).not.toBe('');
  bot.game.act();
  bot.wait(seconds + 0.3);
};
/** Tea at the wheel: early on the brake and wide round the corners. */
const GENTLE = { bold: 0.45, top: 9, brake: 0.65, hold: 1, limit: 170 };
/** The bot does not stop at red lights, so the streets are kept empty for it. */
const quiet = (bot: Bot): Bot => {
  bot.live.life.traffic.most = 0;
  return bot;
};
const serve = (bot: Bot, x: number, z: number, style = GENTLE): void => {
  const at = bot.stepNow;
  bot.driveTo(x, z, { ...style, until: () => bot.stepNow !== at });
};

describe('Low Tide', () => {
  it('is won by finding three parts and fitting them, and pays', () => {
    const bot = play.open(), { game, live } = bot, before = live.zoya.cash;
    bot.accept('oriel');
    use(bot, ...FERRY, 1.2);
    expect(bot.stepNow).toBe(1);
    expect(game.clock?.name).toBe('Tide');
    expect(game.items).toHaveLength(3);
    collect(bot, PARTS);
    expect(bot.stepNow).toBe(2);
    use(bot, ...FERRY, 3);
    expect([...game.missions.done]).toEqual(['low-tide']);
    expect(live.zoya.cash).toBe(before + 300);
    expect(game.missions.open.map((m) => m.id)).toEqual(['hot-chai', 'dead-air']);
  });

  it('is lost when the tide turns, and can be tried again from the search', () => {
    const bot = play.open(), { game } = bot;
    bot.accept('oriel');
    use(bot, ...FERRY, 1.2);
    bot.put(...(PARTS[0] as [number, number]));
    if (game.missions.running?.clock) game.missions.running.clock.left = 0.2;
    bot.wait(1);
    expect(game.missions.running).toBeNull();
    expect(game.menu?.text).toMatch(/tide/i);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(1);
    expect(game.items).toHaveLength(3);
    expect(game.clock?.left).toBeGreaterThan(200);
    collect(bot, PARTS);
    use(bot, ...FERRY, 3);
    expect(game.missions.done.has('low-tide')).toBe(true);
  });

  it('leaves time to spare for a careful driver', () => {
    const { live: { town } } = play.open(), roads = town.roads;
    if (!roads) throw new Error('This town has no roads');
    const nearest = ([x, z]: [number, number]): string => {
      const all = roads.edges.flatMap((e) => [{ id: e.data.from, p: e.points[0] }, { id: e.data.to, p: e.points[e.points.length - 1] }]);
      return all.reduce((a, b) => (Math.hypot((a.p?.x ?? 0) - x, (a.p?.z ?? 0) - z) <= Math.hypot((b.p?.x ?? 0) - x, (b.p?.z ?? 0) - z) ? a : b)).id;
    };
    const stops = [FERRY, ...PARTS, FERRY].map(nearest);
    let metres = 0;
    stops.slice(1).forEach((to, i) => {
      const path = shortest(roads, stops[i] as string, to);
      path.slice(1).forEach((b, k) => { metres += roads.edges.find((e) => (e.data.from === path[k] && e.data.to === b) || (e.data.to === path[k] && e.data.from === b))?.length ?? 0; });
    });
    // Eight metres a second is 29 km/h. Fifteen seconds at each stop to get out and look.
    expect(metres / 8 + 45).toBeLessThan(300);
  });

  it('is given up when Zoya is knocked out, and still on offer afterwards', () => {
    const bot = play.open(), { game, live } = bot;
    bot.accept('oriel');
    live.zoya.health.hurt(500, { x: 0, z: 0 });
    bot.wait(8, () => game.menu !== null);
    expect(game.menu?.title).toBe('Low Tide');
    bot.choose('Leave it for now');
    expect(game.menu).toBeNull();
    expect(game.missions.offerFrom('oriel')?.id).toBe('low-tide');
  });
});

describe('Hot Chai', () => {
  it('is won by driving gently, with a bonus for what is left in the urns', () => {
    const bot = quiet(play.open(['low-tide'])), { game, live } = bot, before = live.zoya.cash;
    bot.accept('oriel');
    bot.take(game.fleet.get('urns').vehicle);
    serve(bot, -360, 88);
    serve(bot, -320, -212);
    expect(game.missions.running?.cargo).toBeGreaterThan(80);
    bot.driveTo(181, -186, { ...GENTLE, hold: 0, until: () => Math.hypot(live.here.x - 181, live.here.z + 186) < 7 });
    serve(bot, 190, -172);
    expect(game.missions.failed?.reason).toBeUndefined();
    expect(game.missions.done.has('hot-chai')).toBe(true);
    expect(live.zoya.cash).toBeGreaterThan(before + 450);
  });

  it('is lost by driving like a racer, and starts again with full urns', () => {
    const bot = quiet(play.open(['low-tide'])), { game } = bot;
    bot.accept('oriel');
    bot.take(game.fleet.get('urns').vehicle);
    const wild = { bold: 1.6, top: 30, brake: 1, hold: 1, limit: 100 };
    serve(bot, -360, 88, wild);
    if (game.missions.running) serve(bot, -320, -212, wild);
    expect(game.missions.failed?.reason).toMatch(/tea/);
    bot.wait(0.1);
    bot.choose('Start again');
    expect(bot.stepNow).toBe(0);
    expect(game.missions.running?.cargo).toBe(100);
    bot.take(game.fleet.get('urns').vehicle);
    serve(bot, -360, 88);
    expect(bot.stepNow).toBe(2);
    // From the second stop on, a failure goes back to that stop, at the wheel.
    game.missions.fail('A test');
    bot.wait(0.1);
    bot.choose('Try again from here');
    expect(bot.stepNow).toBe(2);
    expect(game.fleet.of(bot.live.driving.vehicle)?.id).toBe('urns');
    expect(bot.live.here.x).toBeCloseTo(-360, -1.2);
  });
});
