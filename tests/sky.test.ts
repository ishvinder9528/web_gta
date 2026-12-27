import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import data from '../src/data/sky.json';
import { Sky, WEATHERS, type WeatherId } from '../src/world/Sky';
import { Wetness } from '../src/world/Wetness';

const sky = (hour?: number, weather?: WeatherId, seed = 1): { sky: Sky; events: EventBus } => {
  const events = new EventBus();
  return { sky: new Sky(seed, events, hour, weather), events };
};
const run = (s: Sky, seconds: number, each?: () => void): void => { for (let i = 0; i < seconds * 60; i++) { s.step(1 / 60); each?.(); } };

describe('the clock', () => {
  it('goes round once in 18 minutes', () => {
    const { sky: s } = sky(6);
    run(s, 9 * 60);
    expect(s.hour).toBeCloseTo(18, 1);
    run(s, 9 * 60);
    expect(s.hour).toBeCloseTo(6, 1);
  });
  it('reads like a clock, and stops when held', () => {
    const { sky: s } = sky(23.99);
    expect(s.clock).toBe('23:50');
    s.held = true;
    run(s, 5);
    expect(s.clock).toBe('23:50');
  });
});

describe('light through the day', () => {
  it('never jumps: shadows fade out before the sun hands over to the moon', () => {
    const { sky: s } = sky(0, 'clear');
    s.held = true;
    let last = s.light();
    const jumps: string[] = [];
    for (let h = 0; h < 24; h += 0.01) {
      s.hour = h;
      const now = s.light(), turned = Math.acos(Math.min(1, now.toSun.x * last.toSun.x + now.toSun.y * last.toSun.y + now.toSun.z * last.toSun.z));
      if (Math.abs(now.power - last.power) > 0.03) jumps.push(`power at ${h.toFixed(2)}`);
      if (turned > 0.02 && Math.max(now.power, last.power) > 0.02) jumps.push(`shadow at ${h.toFixed(2)}`);
      if (now.bands.some((b, i) => b.some((v, c) => Math.abs(v - (last.bands[i]?.[c] ?? 0)) > 0.02))) jumps.push(`colour at ${h.toFixed(2)}`);
      expect(Math.hypot(now.toSun.x, now.toSun.y, now.toSun.z)).toBeCloseTo(1, 6);
      last = now;
    }
    expect(jumps).toEqual([]);
  });
  it('throws morning shadows one way and evening shadows the other, longer than at noon', () => {
    const at = (h: number) => sky(h, 'clear').sky.light().toSun;
    expect(at(7.5).x).toBeGreaterThan(0.3);
    expect(at(17).x).toBeLessThan(-0.3);
    expect(at(12).y).toBeGreaterThan(at(7.5).y + 0.2);
  });
  it('has lamps and windows lit at night and not at noon, unless a storm darkens the day', () => {
    const at = (h: number, w: WeatherId) => sky(h, w).sky.light();
    expect([at(12, 'clear').lamps, at(12, 'clear').windows]).toEqual([0, 0]);
    expect(at(21, 'clear').lamps).toBe(1);
    expect(at(20, 'clear').windows).toBeGreaterThan(at(2, 'clear').windows);
    expect(at(12, 'storm').lamps).toBeGreaterThan(0.5);
    expect(at(22, 'clear').dark).toBe(1);
    expect(at(12, 'clear').dark).toBeLessThan(0.2);
  });
});

describe('weather', () => {
  it('visits every kind within an hour of play, each for a while', () => {
    const { sky: s, events } = sky(7, 'drizzle', 9), seen = new Set<string>([s.weather]);
    let last = 0, t = 0, shortest = Infinity;
    events.on('sky:weather', ({ weather }) => { seen.add(weather); shortest = Math.min(shortest, t - last); last = t; });
    run(s, 3600, () => { t += 1 / 60; });
    expect([...seen].sort()).toEqual([...WEATHERS].sort());
    expect(shortest).toBeGreaterThan(55);
  });
  it('only ever changes gradually', () => {
    const { sky: s } = sky(12, 'clear');
    s.turn('storm');
    let last = s.rain, most = 0;
    run(s, 12, () => { most = Math.max(most, Math.abs(s.rain - last)); last = s.rain; });
    expect(most).toBeLessThan(0.01);
    expect(s.rain).toBe(1);
  });
  it('soaks the ground quickly and dries it slowly, and puddles follow', () => {
    const { sky: s } = sky(12, 'clear'), ground = new Wetness(7), puddles = (): number => {
      ground.level = s.wet;
      let n = 0;
      for (let i = 0; i < 4000; i++) if (ground.isPuddle(i * 0.37, i * 0.91)) n++;
      return n;
    };
    const dry = puddles();
    s.held = true;
    s.turn('downpour');
    run(s, 25);
    const soaked = puddles();
    expect(soaked).toBeGreaterThan(dry * 3);
    s.turn('clear');
    run(s, 25);
    expect(puddles()).toBeGreaterThan(soaked * 0.5);
    run(s, 110);
    expect(puddles()).toBeLessThan(dry * 1.3);
  });
  it('has lightning only in storms, never more than one flash in seven seconds, and none when turned off', () => {
    const { sky: s, events } = sky(22, 'storm'), at: number[] = [];
    let t = 0;
    s.held = true;
    events.on('sky:lightning', () => {
      at.push(t);
      expect(s.light(true).bands[0]?.[0]).toBeGreaterThan((s.light(false).bands[0]?.[0] ?? 0) * 2);
    });
    run(s, 120, () => { t += 1 / 60; });
    expect(at.length).toBeGreaterThan(5);
    at.slice(1).forEach((v, i) => expect(v - (at[i] as number)).toBeGreaterThanOrEqual(data.storm.every[0] as number - 0.1));
    s.turn('drizzle', true);
    const before = at.length;
    run(s, 60);
    expect(at).toHaveLength(before);
  });
  it('empties the streets and shortens sight at night and in storms', () => {
    const at = (h: number, w: WeatherId) => sky(h, w).sky.conditions, noon = at(12, 'clear');
    expect(noon).toEqual({ rain: 0, sight: 1, crowd: 1, traffic: 1 });
    expect(at(2, 'clear').crowd).toBeLessThan(0.3);
    expect(at(12, 'storm').crowd).toBeLessThan(0.5);
    expect(at(23, 'storm').sight).toBeLessThan(0.55);
  });
});
