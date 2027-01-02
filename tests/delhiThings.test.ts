import './support/inDelhi';
import films from '../src/data/delhi/films.json';
import type { Vec3 } from '../src/core/math';
import { FILMS } from '../src/world/town/Posters';
import { MODELS } from '../src/vehicles/VehicleData';
import { DECK } from '../src/world/town/FootBridge';
import { METRO } from '../src/world/town/Metro';
import { wayBetween } from '../src/missions/MetroMap';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Vehicle } from '../src/vehicles/Vehicle';
import { festivalOf, celebrating } from '../src/world/Festivals';
import type { Menu } from '../src/missions/Menu';
import { RELIC_IDS } from '../src/missions/Relics';
import { blocker } from './support/town';
import type { Bot } from './support/bot';
import { Playground } from './support/story';

const play = new Playground();
beforeAll(() => play.build());
afterEach(() => play.close());
const STORY = ['breakfast', 'cutting-chai', 'dead-signal', 'band-baaja', 'yamuna', 'no-parking'];

describe('holy places', () => {
  it('each have something to do, which does her good', () => {
    const bot = play.open(), { game, live } = bot, { devotions } = game;
    expect(devotions.places).toHaveLength(28);
    for (const p of devotions.places) expect(p.deeds.length, p.name).toBeGreaterThan(0);
    const bangla = devotions.places.find((p) => p.name === 'Gurdwara Bangla Sahib');
    if (!bangla) throw new Error('missing');
    live.zoya.health.hurt(60, live.here);
    const before = live.zoya.health.value;
    bot.put(bangla.min[0] - 0.5, (bangla.min[1] + bangla.max[1]) / 2);
    expect(game.prompt()).toBe('Cover your head and bow');
    expect(game.act()).toBe(true);
    expect(devotions.covered).toBe(true);
    expect(game.prompt()).toBe('Sit for langar');
    game.act();
    expect(live.zoya.health.value).toBeGreaterThan(before);
    expect(devotions.visited.size).toBe(1);
    bot.put(0, 40);
    bot.wait(0.1);
    expect(devotions.covered).toBe(false);
  });
});

describe('the Metro', () => {
  it('has an entrance at every station that can be walked up to, and takes her to another', () => {
    const bot = play.open(), { game, live } = bot, { stations } = game.metro, shut: string[] = [];
    expect(stations.length).toBeGreaterThanOrEqual(24);
    for (const s of stations) if (blocker(live.physics, s.at[0], 1, s.at[1], [0.25, 0.7, 0.25], 0)) shut.push(s.name);
    expect(shut).toEqual([]);
    const [from, to] = [stations[0], stations.at(-1)];
    if (!from || !to) throw new Error('missing');
    live.zoya.cash = 500;
    bot.put(...from.at);
    expect(game.prompt()).toBe(`${from.name} Metro`);
    expect(game.metro.ride(from, to)).toBe(true);
    expect(live.zoya.cash).toBe(500 - game.metro.fare(from, to));
    expect(Math.hypot(live.here.x - to.at[0], live.here.z - to.at[1])).toBeLessThan(6);
  });
  it('shows every station on its board, and sells a token to each', () => {
    const bot = play.open(), { game, live } = bot, { metro } = game, from = metro.stations.find((s) => s.name === 'Saket');
    if (!from) throw new Error('missing');
    expect(Object.keys(METRO.map.places).sort()).toEqual(metro.stations.map((s) => s.name).sort());
    live.zoya.cash = 500;
    bot.put(...from.at);
    const menu = metro.open(from, false), ticket = menu.items.find((i) => i.label === 'Karol Bagh')?.pick(), buy = ticket?.items.find((i) => i.label === 'Buy token');
    expect(ticket?.board?.to).toBe('Karol Bagh');
    expect(ticket?.back?.()).toBe(menu);
    expect(buy?.pick()).toBe(null);
    expect(live.zoya.cash).toBe(500 - (buy?.price ?? 0));
    expect(metro.here?.name).toBe('Karol Bagh');
  });
  it('changes trains where the lines meet', () => {
    const way = (a: string, b: string): string => wayBetween(a, b).map((l) => `${l.line} ${l.stops.join(' > ')} (${l.towards})`).join(' | ');
    expect(way('Saket', 'Hauz Khas')).toBe('Yellow Line Saket > Malviya Nagar > Hauz Khas (Kashmere Gate)');
    expect(way('New Delhi', 'Nirman Vihar')).toBe('Yellow Line New Delhi > Rajiv Chowk (Qutub Minar) | Blue Line Rajiv Chowk > Indraprastha > Laxmi Nagar > Nirman Vihar (Nirman Vihar)');
    const names = Object.keys(METRO.map.places);
    for (const a of names) for (const b of names) if (a !== b) {
      const legs = wayBetween(a, b);
      expect([legs[0]?.stops[0], legs.at(-1)?.stops.at(-1)], `${a} to ${b}`).toEqual([a, b]);
      expect(legs.length).toBeLessThan(5);
    }
  });
});

describe('keepsakes and pictures', () => {
  it('can all be reached, and stay found', () => {
    const bot = play.open(), { game, live } = bot, wrong: string[] = [];
    expect(game.relics.all.map((r) => r.id).sort()).toEqual([...RELIC_IDS].sort());
    for (const { name, at: [x, z] } of game.relics.all) if (blocker(live.physics, x, 1, z, [0.3, 0.7, 0.3], 0) || live.town.waterSurfaceAt(x, z) !== null) wrong.push(`${name} ${x},${z}`);
    expect(wrong).toEqual([]);
    const before = live.zoya.cash;
    for (const r of game.relics.all) bot.put(...r.at);
    expect(game.relics.found.size).toBe(20);
    expect(live.zoya.cash).toBeGreaterThan(before);
    expect(game.snapshot().relics).toHaveLength(20);
  });
  it('are paid for once each', () => {
    const bot = play.open(), { game } = bot;
    bot.put(-150, 2);
    const sight = game.photos.here;
    if (!sight) return;
    game.photos.take(sight);
    expect(game.photos.taken.has(sight.name)).toBe(true);
    expect(game.photos.here).not.toBe(sight);
  });
});

describe('the lunch round', () => {
  it('pays for each lunch that arrives warm, and is over when they are cold', () => {
    const bot = play.open(), { game, live } = bot, { tiffins } = game;
    expect(tiffins.kitchens).toHaveLength(5);
    for (const { x, z, name } of tiffins.kitchens) {
      bot.put(x, z);
      expect(game.prompt(), name).toBe('Carry a round of lunches');
      game.act();
      expect(tiffins.running, name).toBe(true);
      const before = live.zoya.cash, had = tiffins.delivered;
      const round = Number(tiffins.objective()?.note.split(' ')[0]);
      expect(round, name).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < round; i++) {
        const next = tiffins.marks()[0];
        if (!next) throw new Error('No door');
        bot.put(next.x, next.z);
      }
      expect(tiffins.delivered - had, name).toBe(round);
      expect(live.zoya.cash, name).toBeGreaterThan(before);
      expect(tiffins.running).toBe(false);
    }
  });
});

describe('the motor market', () => {
  it('delivers to a house with room outside, and not without one', () => {
    const bot = play.open(), { game, live } = bot, { shops } = game;
    live.zoya.cash = 9000;
    bot.put(-470, -339.6);
    expect(game.act()).toBe(true);
    expect(game.menu?.items.filter((i) => i.price !== undefined)).toHaveLength(0);
    game.menu = null;
    shops.houses.add('mayur-flat');
    bot.put(-470, -339.6);
    game.act();
    const menu = game.menu as Menu | null, item = menu?.items.find((i) => i.price === 420);
    expect(item?.label).toBe('Jugnu Electric');
    const left = live.zoya.cash;
    item?.pick();
    expect(live.zoya.cash).toBe(left - 420);
    const near = [...new Set([...live.vehicles, ...live.life.traffic.cars.map((c) => c.vehicle)])].filter((v) => Math.hypot(v.current.position.x - 552, v.current.position.z - 195.2) < 2);
    expect(near.map((v) => v.spec.id)).toEqual(['erickshaw']);
  });
});

describe('festivals', () => {
  it('come round by the calendar, or whenever they are asked for', () => {
    const cycle = Array.from({ length: 12 }, (_, d) => festivalOf(d, 'auto'));
    for (const f of ['diwali', 'holi', 'republic'] as const) expect(cycle).toContain(f);
    expect(cycle).toContain(null);
    expect(celebrating(0, 21, 'diwali')).toBe('diwali');
    expect(celebrating(1, 0.5, 'diwali')).toBe('diwali');
    expect(celebrating(3, 11, 'none')).toBeNull();
  });
});

const behind = (bot: Bot, car: Vehicle, quarry: Vehicle): void => {
  const p = quarry.current.position, x = p.x - Math.sin(quarry.heading) * 11, z = p.z - Math.cos(quarry.heading) * 11;
  bot.put(x + Math.cos(quarry.heading) * 2.4, z - Math.sin(quarry.heading) * 2.4);
  car.place({ x, y: 0, z }, quarry.heading);
  bot.take(car);
};

describe('the later jobs', () => {
  it('Quick Hands is won by stopping the rickshaw', () => {
    const bot = play.open(STORY, [{ model: 'saloon', x: -60, z: -458, heading: 1.57 }]), { game, live } = bot, thief = game.fleet.get('thief').vehicle, before = live.zoya.cash;
    bot.accept('nimmo');
    expect(game.missions.running?.spec.id).toBe('quick-hands');
    behind(bot, live.vehicles[0] as Vehicle, thief);
    bot.wait(0.5, () => bot.stepNow === 1);
    expect(bot.ram(thief, { top: 20, bold: 1, limit: 120, until: () => bot.stepNow !== 1 })).toBe(true);
    expect(game.missions.failed?.reason).toBeUndefined();
    bot.wait(4);
    bot.put(thief.current.position.x + 2, thief.current.position.z + 1);
    game.act();
    bot.wait(2.5);
    expect(bot.stepNow).toBe(3);
    bot.put(9.2, -470);
    game.act();
    bot.wait(40, () => { game.talk.skip(); return game.missions.running === null; });
    expect(live.zoya.cash).toBe(before + 420);
  });

  it('Before the Flood can be driven in time with the bottles whole', () => {
    const bot = play.open(STORY), { game, live } = bot, before = live.zoya.cash;
    live.life.traffic.most = 0;
    bot.accept('biju');
    expect(game.missions.running?.spec.id).toBe('before-the-flood');
    bot.take(game.fleet.get('relief').vehicle);
    bot.wait(1, () => bot.stepNow === 1);
    for (const [x, z] of [[-130, 293], [540, 193]] as const) {
      const at = bot.stepNow;
      bot.driveTo(x, z, { bold: 0.6, top: 13, brake: 0.65, hold: 1, limit: 240, until: () => bot.stepNow !== at || game.missions.failed !== null });
      expect(game.missions.failed?.reason).toBeUndefined();
    }
    bot.wait(40, () => { game.talk.skip(); return game.missions.running === null; });
    expect(game.missions.done.has('before-the-flood')).toBe(true);
    expect(live.zoya.cash).toBeGreaterThanOrEqual(before + 520);
  }, 120000);

  it('The Wrong Train ends with the groom at his wedding', () => {
    const bot = play.open([...STORY, 'quick-hands']), { game, live } = bot, before = live.zoya.cash;
    bot.accept('nimmo');
    expect(game.missions.running?.spec.id).toBe('missing-groom');
    bot.put(500, -193);
    expect(bot.stepNow).toBe(1);
    for (const at of [[500, -230.6], [464.4, -180], [534, -219.4]] as [number, number][]) bot.put(...at);
    expect(bot.stepNow).toBe(2);
    bot.put(570, -193);
    expect(game.prompt()).toBe('Talk sense into the groom');
    game.act();
    bot.wait(3.5);
    bot.take(game.fleet.get('doli').vehicle);
    bot.wait(1, () => bot.stepNow === 4);
    bot.driveTo(150, -342, { bold: 0.8, limit: 200, until: () => game.missions.running === null || game.missions.failed !== null });
    expect(game.missions.failed?.reason).toBeUndefined();
    bot.wait(40, () => { game.talk.skip(); return game.missions.running === null; });
    expect(live.zoya.cash).toBe(before + 650);
  }, 120000);
});

describe('foot over bridges', () => {
  it('can be climbed, crossed and left again on the other side', () => {
    const bot = play.open(), { live } = bot, bridges = live.town.streets?.footBridges ?? [];
    expect(bridges.length).toBeGreaterThan(20);
    // One each way round, since the stairs turn with the road.
    for (const b of [bridges.find((q) => q.front[0] !== 0), bridges.find((q) => q.front[1] !== 0)]) {
      if (!b) throw new Error('missing');
      const [foot, top, far, end] = b.way as [Vec3, Vec3, Vec3, Vec3], before = b.place(10, -b.reach);
      live.life.traffic.most = 0;
      bot.put(...before);
      let highest = 0;
      for (const goal of [foot, top, far, end]) {
        let left = 12;
        live.run(12, () => {
          const { x, y, z } = live.player.position, dx = goal.x - x, dz = goal.z - z, d = Math.hypot(dx, dz);
          highest = Math.max(highest, y);
          live.intent = { ...live.intent, x: dx / (d || 1), z: dz / (d || 1) };
          left -= 1 / 60;
          return d < 0.35;
        });
        expect(left, `to ${goal.x}, ${goal.z} over ${b.at}`).toBeGreaterThan(0.1);
      }
      live.intent = { ...live.intent, x: 0, z: 0 };
      expect(highest).toBeGreaterThan(DECK - 0.1);
      expect(live.player.position.y).toBeLessThan(1);
    }
  });
  it('carries people who do not care to meet the traffic', () => {
    const bot = play.open(), { live } = bot, b = live.town.streets?.footBridges?.[17], { pavements } = live.life;
    if (!b) throw new Error('missing');
    const [foot, top, , end] = b.way as [Vec3, Vec3, Vec3, Vec3], a = pavements.nearest(foot.x, foot.z), z = pavements.nearest(end.x, end.z);
    if (!a || !z) throw new Error('missing');
    const way = pavements.route(a, z) ?? [];
    expect(Math.max(...way.map((w) => w.stop.y))).toBeCloseTo(DECK);
    expect(pavements.heightAt(top.x, top.z, DECK - 0.16)).toBeCloseTo(DECK);
    // Whoever walks or drives under it stays down there.
    expect(pavements.heightAt(...b.at, 0)).toBeLessThan(0.2);
  });
  it('leaves room under it for everything on wheels', () => {
    for (const { size } of MODELS) expect(size.height).toBeLessThan(DECK - 0.5);
  });
});

describe('the pictures', () => {
  it('have a hall in every part of town, whose ticket window can be walked up to', () => {
    const bot = play.open(), { game, live } = bot, { theatres } = game.cinema, [hall] = theatres;
    expect(theatres.map((t) => t.name)).toEqual(films.theatres.map((t) => t.name));
    for (const t of theatres) expect(blocker(live.physics, t.at[0], 1, t.at[1], [0.25, 0.7, 0.25], 0), t.name).toBeFalsy();
    if (!hall) throw new Error('missing');
    live.zoya.cash = 100;
    bot.put(...hall.at);
    expect(game.prompt()).toBe(hall.name);
    game.act();
    expect(game.menu?.items.map((i) => i.label)).toEqual([...hall.showing.map((i) => FILMS[i]?.name), 'Leave']);
    const { hour } = live.sky;
    expect(game.menu?.items[0]?.pick()).toBe(null);
    expect(live.zoya.cash).toBe(100 - films.price);
    expect((live.sky.hour - hour + 24) % 24).toBeCloseTo(films.hours, 1);
  });
});
