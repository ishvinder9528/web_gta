import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import data from '../src/data/police.json';
import { Health } from '../src/characters/Health';
import { Heat } from '../src/police/Heat';

const drain = (h: Heat, seconds: number, seen = false): void => { for (let i = 0; i < seconds * 60; i++) h.step(1 / 60, seen, false); };

describe('Heat', () => {
  it('rises through five tiers and stops at 100', () => {
    const h = new Heat(), tiers = new Set<number>();
    for (let i = 0; i < 40; i++) {
      h.report('carTheft', i * 5, 0);
      tiers.add(h.tier);
    }
    expect(h.value).toBe(100);
    expect(h.tier).toBe(5);
    expect(tiers).toContain(1);
  });

  it('counts one crime once, however many people report it', () => {
    const h = new Heat();
    expect(h.report('assault', 3, 4)).toBe(true);
    expect(h.report('assault', 3, 4)).toBe(false);
    expect(h.value).toBe(data.heat.crimes.assault);
  });

  it('holds while she is seen and drains to nothing once she is not', () => {
    const h = new Heat();
    h.report('explosion', 0, 0);
    h.report('officerHurt', 1, 0);
    const before = h.value;
    drain(h, 10, true);
    expect(h.value).toBe(before);
    h.unseen = 0;
    drain(h, 2);
    expect(h.value).toBe(before);
    drain(h, 60);
    expect(h.value).toBe(0);
    expect(h.known).toBeNull();
  });

  it('drains faster in another coat or another vehicle', () => {
    const left = (change: (h: Heat) => void): number => {
      const h = new Heat();
      h.look = { coat: 0, vehicle: 7 };
      h.report('explosion', 0, 0);
      h.report('explosion', 9, 0);
      change(h);
      drain(h, 9);
      return h.value;
    };
    const same = left(() => {});
    expect(left((h) => { h.look = { coat: 1, vehicle: 7 }; })).toBeLessThan(same - 8);
    expect(left((h) => { h.look = { coat: 0, vehicle: 8 }; })).toBeLessThan(same - 8);
    // Getting out does not change what she looks like.
    expect(left((h) => { h.look = { coat: 0, vehicle: null }; })).toBe(same);
  });
});

describe('Health', () => {
  it('comes back after a quiet spell, and announces a knockout once', () => {
    const events = new EventBus(), health = new Health(events);
    let down = 0;
    events.on('player:down', () => down++);
    health.hurt(40, { x: 0, z: 0 });
    for (let i = 0; i < 60 * 5; i++) health.step(1 / 60);
    expect(health.value).toBe(60);
    for (let i = 0; i < 60 * 12; i++) health.step(1 / 60);
    expect(health.value).toBe(100);
    health.hurt(500, { x: 0, z: 0 });
    health.hurt(5, { x: 0, z: 0 });
    expect(down).toBe(1);
    expect(health.down).toBe(true);
  });
});
