import { describe, expect, it } from 'vitest';
import { Arsenal, TOOLS } from '../src/combat/Arsenal';
import { Smoke } from '../src/combat/Smoke';
import data from '../src/data/weapons.json';

describe('the tool belt', () => {
  it('has the six tools, and starts with what a ferry mechanic would carry', () => {
    const a = new Arsenal();
    expect(TOOLS.map((t) => t.id)).toEqual(['wrench', 'flare', 'pistol', 'shotgun', 'rifle', 'smoke']);
    expect(TOOLS.filter((t) => a.has(t.id)).map((t) => t.id)).toEqual(['wrench', 'flare', 'smoke']);
    expect(a.current).toBeNull();
  });
  it('takes only what she has, puts away what she takes twice, and scrolls past empty hooks', () => {
    const a = new Arsenal();
    expect(a.select('rifle')).toBe(false);
    a.select('flare');
    expect(a.current).toBe('flare');
    a.select('flare');
    expect(a.current).toBeNull();
    const seen = Array.from({ length: 4 }, () => (a.cycle(1), a.current));
    expect(seen).toEqual(['wrench', 'flare', 'smoke', null]);
    a.cycle(-1);
    expect(a.current).toBe('smoke');
  });
  it('moves rounds from pouch to magazine without losing any', () => {
    const a = new Arsenal();
    a.add('pistol', 20);
    a.select('pistol');
    expect([a.loaded('pistol'), a.spare('pistol')]).toEqual([8, 12]);
    for (let i = 0; i < 5; i++) expect(a.use()).toBe(true);
    expect(a.reload()).toBe(true);
    expect(a.use()).toBe(false);
    a.step(2);
    expect([a.loaded('pistol'), a.spare('pistol')]).toEqual([8, 7]);
    expect(a.reload()).toBe(false);
  });
  it('drops the reload when she changes tool, and never carries more than fits', () => {
    const a = new Arsenal();
    a.add('pistol', 500);
    expect(a.loaded('pistol') + a.spare('pistol')).toBe(64);
    a.select('pistol');
    a.use();
    a.reload();
    a.select('wrench');
    a.step(5);
    expect(a.loaded('pistol')).toBe(7);
    expect(a.add('pistol', 10)).toBe(1);
  });
});

describe('smoke', () => {
  it('blocks a line through it, not one beside it, and clears', () => {
    const s = new Smoke(), p = (x: number, z: number) => ({ x, y: 1, z });
    s.add({ x: 0, y: 0, z: 0 }, 4.6, 9);
    for (let i = 0; i < 120; i++) s.step(1 / 60);
    expect(s.hides(p(-10, 0), p(10, 0))).toBe(true);
    expect(s.hides(p(-10, 6), p(10, 6))).toBe(false);
    expect(s.hides(p(-10, 0), p(-6, 0))).toBe(false);
    for (let i = 0; i < 480; i++) s.step(1 / 60);
    expect(s.hides(p(-10, 0), p(10, 0))).toBe(false);
  });
});

it('no gun outranges what fits on the screen by much, and every blow of a combo builds to the last', () => {
  for (const { gun, melee } of TOOLS) {
    if (gun) expect(gun.range).toBeLessThan(46);
    if (melee) expect(melee.blows.at(-1)).toBe(Math.max(...melee.blows));
  }
  expect(data.fists.blows).toHaveLength(3);
});
