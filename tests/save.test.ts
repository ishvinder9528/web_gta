import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { read, Saves, upgrade, VERSION, type SaveData, type Shelf } from '../src/save/Save';
import { SHOPS } from '../src/missions/Shops';
import { Playground } from './support/story';

/** A stand-in for localStorage. */
class Drawer implements Shelf {
  readonly all = new Map<string, string>();
  full = false;
  getItem(key: string): string | null { return this.all.get(key) ?? null; }
  setItem(key: string, value: string): void {
    if (this.full) throw new Error('Quota exceeded');
    this.all.set(key, value);
  }
  removeItem(key: string): void { this.all.delete(key); }
}
const KEY = 'monsoon-mile.save';
const SOME: SaveData = {
  version: VERSION, cash: 420, coat: 'plum', coats: ['mustard', 'plum'], at: [-200, 0.2, 340], hour: 13.5, weather: 'storm', tools: { pistol: [8, 16] }, missions: ['low-tide'],
  checkpoint: { mission: 'hot-chai', step: 2, at: [-360, 0.2, 88], heading: 1, ride: 'urns', clock: { name: 'Tea goes cold', left: 120 }, cargo: 80, fleet: [{ id: 'urns', at: [-360, 88], heading: 1 }] },
  lanterns: [0, 7], houses: ['loft'], kept: { loft: { model: 'coupe', color: '#c9503c' } }, upgrades: { coupe: { engine: 2 } }, races: { kettle: { place: 1, seconds: 61.2 } }, fares: 3, pin: [-100, 300], taught: ['walk', 'run'],
  day: 4, relics: [], photos: ['Red Fort'], visited: ['Gurudwara Bangla Sahib'], lunches: 6,
};

describe('the save file', () => {
  it('comes back as it was written', () => {
    const drawer = new Drawer(), saves = new Saves(drawer);
    expect(saves.load()).toBeNull();
    expect(saves.store(SOME)).toBe(true);
    expect(new Saves(drawer).load()).toEqual(SOME);
    saves.erase();
    expect(saves.load()).toBeNull();
  });

  it('is set aside, not lost, when it cannot be read', () => {
    for (const bad of ['{ half a sa', '[]', 'null', '{"version":99}', '{"version":1}']) {
      const drawer = new Drawer();
      drawer.setItem(KEY, bad);
      expect(new Saves(drawer).load()).toBeNull();
      expect(drawer.getItem(`${KEY}.unreadable`)).toBe(bad);
    }
  });

  it('drops whatever this version of the game does not know, and keeps the rest', () => {
    const got = read({
      ...SOME, cash: -5, coat: 'invisible', coats: ['plum', 7], hour: 90, weather: 'snow', tools: { pistol: ['many', 1], shotgun: [2, 4], laser: [1, 1] }, missions: ['low-tide', 'moon'],
      checkpoint: { ...SOME.checkpoint, step: 40 }, lanterns: [3, 400, 'x'], houses: ['loft', 'castle', 'tailor'], kept: { loft: { model: 'tank', color: '#ffffff' } },
      upgrades: { coupe: { engine: 9, wings: 0 }, tank: { engine: 1 } }, races: { moon: { place: 1, seconds: 1 } }, fares: null,
    });
    expect(got).toMatchObject({ cash: 0, coat: 'mustard', coats: ['plum'], weather: 'drizzle', tools: { shotgun: [2, 4] }, missions: ['low-tide'], checkpoint: null, lanterns: [3], houses: ['loft'], kept: {}, upgrades: { coupe: { engine: 3 } }, races: {}, fares: 0 });
    expect(got.hour).toBeLessThan(24);
  });

  it('of the second version keeps everything, and starts with nothing seen', () => {
    const { day, relics, photos, visited, lunches, ...rest } = SOME;
    expect([day, relics, photos.length, visited.length, lunches]).toEqual([4, [], 1, 1, 6]);
    expect(read({ ...rest, version: 2 })).toEqual({ ...rest, day: 0, relics: [], photos: [], visited: [], lunches: 0 });
  });

  it('is brought up to date one version at a time', () => {
    const steps = { 1: (o: Record<string, unknown>) => ({ ...o, money: o['cash'] }), 2: (o: Record<string, unknown>) => ({ ...o, money: Number(o['money']) * 2 }) };
    expect(upgrade({ version: 1, cash: 5 }, 3, steps)).toEqual({ version: 3, cash: 5, money: 10 });
    expect(upgrade({ version: 2, money: 5 }, 3, steps)).toEqual({ version: 3, money: 10 });
    expect(() => upgrade({ version: 1 }, 3, { 1: steps[1] })).toThrow(/version 2/);
    expect(() => upgrade({ version: 4 }, 3, steps)).toThrow();
  });

  it('does without a browser that will not store anything', () => {
    const drawer = new Drawer(), saves = new Saves(drawer);
    drawer.full = true;
    expect(saves.store(SOME)).toBe(false);
    drawer.full = false;
    saves.close();
    expect(saves.store(SOME)).toBe(false);
    expect(drawer.all.size).toBe(0);
  });
});

describe('a saved game', () => {
  const play = new Playground();
  beforeAll(() => play.build());
  afterEach(() => play.close());

  it('puts everything back after a reload', () => {
    const first = play.open(), { game, live } = first, bay = SHOPS.find((s) => s.id === 'loft')?.bay;
    game.restore(SOME);
    expect(game.menu?.title).toBe('Welcome back');
    game.menu = null;
    live.sky.hour = SOME.hour;
    first.wait(0.05);
    const written = read(JSON.parse(JSON.stringify(game.snapshot())));
    play.close();
    const again = play.open(), car = again.live.vehicles.find((v) => v.spec.id === 'coupe') ?? again.live.vehicles[0];
    again.game.restore({ ...written, kept: SOME.kept }, () => car ?? null);
    expect(bay).toBeDefined();
    for (const key of ['cash', 'coat', 'coats', 'weather', 'missions', 'lanterns', 'houses', 'upgrades', 'races', 'fares', 'pin', 'taught'] as const) expect(again.game.snapshot()[key], key).toEqual(SOME[key]);
    expect(again.game.snapshot().tools).toMatchObject(SOME.tools);
    expect(Object.keys(again.game.snapshot().kept)).toEqual(['loft']);
    expect(again.live.here.x).toBeCloseTo(-200, 0);
    expect(again.live.here.z).toBeCloseTo(340, 0);
  });

  it('goes on in the middle of a mission', () => {
    const bot = play.open(), { game, live } = bot;
    game.restore(SOME);
    bot.choose('Carry on');
    bot.wait(0.5);
    expect(game.missions.running?.spec.id).toBe('hot-chai');
    expect(bot.stepNow).toBe(2);
    expect(game.fleet.of(live.driving.vehicle)?.id).toBe('urns');
    expect(game.clock?.left).toBeGreaterThan(110);
    expect(game.missions.running?.cargo).toBe(80);
    expect(live.here.x).toBeCloseTo(-360, 0);
    // And saving again keeps the same place.
    expect(game.snapshot().checkpoint).toEqual(SOME.checkpoint);
  });

  it('is written by itself, soon after anything that matters', () => {
    const bot = play.open(), { live } = bot;
    bot.wait(1);
    const before = live.saves.length;
    live.zoya.cash = 777;
    live.events.emit('cash:earned', { amount: 1, what: 'test' });
    bot.wait(1);
    expect(live.saves.length).toBe(before + 1);
    expect(live.saves[before]?.cash).toBe(777);
    bot.wait(21);
    expect(live.saves.length).toBe(before + 2);
  });

  it('never leaves her in the water', () => {
    const bot = play.open(['low-tide', 'hot-chai', 'dead-air', 'causeway']);
    bot.accept('oriel');
    bot.take(bot.game.fleet.get('skiff').vehicle);
    bot.sailTo(-330, 400, { limit: 20 });
    const { at: [x, , z] } = bot.game.snapshot();
    expect(bot.live.town.waterSurfaceAt(x, z)).toBeNull();
  });
});
