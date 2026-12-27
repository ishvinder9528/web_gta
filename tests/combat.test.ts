import { describe, expect, it } from 'vitest';
import { NO_FIGHT } from '../src/combat/Combat';
import type { ToolId } from '../src/combat/Arsenal';
import type { GameEvents } from '../src/core/EventBus';
import { VIEW } from '../src/render/PixelGrid';
import places from '../src/data/pickups.json';
import weapons from '../src/data/weapons.json';
import { arm, bystander, press, SQUARE } from './support/fight';
import type { LiveTown } from './support/streets';
import { wantedAt } from './support/wanted';
import { show } from './support/town';

const { x, z } = SQUARE;
/** Nobody about, and Zoya with her feet on the ground. */
async function quiet(): Promise<LiveTown> {
  const live = await wantedAt(x, z, 0);
  live.run(0.4);
  return live;
}

describe('hands and wrench', () => {
  it('knocks someone out with punches, and the third blow of a combo floors them', async () => {
    const live = await quiet(), p = bystander(live, x + 0.8, z), moods: string[] = [];
    live.fight = { ...NO_FIGHT, aim: { x: x + 5, z }, attack: true };
    live.run(0.9, () => { if (moods.at(-1) !== p.mood) moods.push(p.mood); });
    expect(moods).toContain('reel');
    expect(moods).toContain('tumble');
    expect(live.life.combat.swing).not.toBeNull();
  });
  it('the wrench needs fewer blows, and reaches further than a fist', async () => {
    const live = await quiet(), p = bystander(live, x + 1.3, z);
    press(live, { x: x + 5, z });
    expect(p.health).toBe(55);
    arm(live, 'wrench', 0);
    press(live, { x: x + 5, z });
    expect(p.health).toBe(29);
  });
  it('misses whoever is behind her', async () => {
    const live = await quiet(), p = bystander(live, x - 0.8, z);
    press(live, { x: x + 5, z });
    expect(p.health).toBe(55);
  });
  it('does not slow her down', async () => {
    const live = await quiet(), far = (hit: boolean): number => {
      live.player.teleport({ x: x - 4, y: 0.1, z });
      live.intent = { x: 1, z: 0, sprint: false, roll: false };
      live.fight = { ...NO_FIGHT, aim: { x: x + 30, z }, attack: hit };
      live.run(1.5);
      return live.player.position.x - x;
    };
    const free = far(false);
    expect(far(true)).toBeCloseTo(free, 1);
  });
});

describe('guns', () => {
  it.each<[ToolId, number]>([['flare', 5], ['pistol', 12], ['shotgun', 6], ['rifle', 14]])('the %s hits someone %d m away', async (tool, d) => {
    const live = await quiet(), p = bystander(live, x + d, z);
    arm(live, tool);
    press(live, { x: x + d, z });
    expect(p.health).toBeLessThan(55);
  });
  it('the shotgun is far stronger close up than far off', async () => {
    const live = await quiet(), hurt = (d: number): number => {
      const p = bystander(live, x + d, z);
      p.health = 1000;
      arm(live, 'shotgun');
      live.life.combat.arsenal.reload();
      live.run(1.6);
      Object.assign(p, { x: x + d, z, mood: 'idle', vx: 0, vz: 0 });
      press(live, { x: x + d, z }, 0.6);
      p.active = false;
      return 1000 - p.health;
    };
    const near = hurt(2.5), far = hurt(13);
    expect(near).toBeGreaterThan(80);
    expect(far).toBeLessThan(near * 0.6);
  });
  it('fires in bursts of three from the rifle, and one at a time from the pistol', async () => {
    const live = await quiet(), fired: Record<string, number> = {};
    live.events.on('weapon:fired', () => { const t = live.life.combat.arsenal.current ?? ''; fired[t] = (fired[t] ?? 0) + 1; });
    arm(live, 'rifle');
    press(live, { x: x + 20, z });
    arm(live, 'pistol');
    press(live, { x: x + 20, z });
    expect(fired).toEqual({ rifle: 3, pistol: 1 });
  });
  it('reloads by itself when empty, and says so when there is nothing left', async () => {
    const live = await quiet(), said: string[] = [];
    live.events.on('weapon:empty', ({ tool }) => said.push(tool));
    live.life.combat.arsenal.current = 'flare';
    for (let i = 0; i < 5; i++) press(live, { x: x + 20, z }, 1.9);
    expect(live.life.combat.arsenal.loaded('flare') + live.life.combat.arsenal.spare('flare')).toBe(0);
    expect(said).toEqual(['flare']);
  });
  it('wrecks a car in the end, and that counts as hers', async () => {
    const live = await wantedAt(x, z, 0, { parked: [{ model: 'saloon', x: x + 9, z, heading: 0 }] }), car = live.vehicles[0], blown: number[] = [];
    if (!car) throw new Error('No car');
    live.events.on('vehicle:exploded', ({ id }) => blown.push(id));
    live.run(0.5);
    arm(live, 'flare', 12);
    press(live, { x: x + 9, z }, 1.6);
    expect(live.damage.of(car).health).toBeLessThan(100);
    expect(live.life.shots.holed.get(car.id)).toBe('zoya');
    for (let i = 0; i < 6; i++) press(live, { x: x + 9, z }, 1.6);
    live.run(6);
    expect(blown).toContain(car.id);
  });
  it('a flare keeps burning where it falls', async () => {
    const live = await quiet();
    arm(live, 'flare', 4);
    press(live, { x: x + 12, z }, 2);
    const e = live.life.shots.embers[0];
    if (!e) throw new Error('No flare on the ground');
    const p = bystander(live, e.x + 0.5, e.z);
    live.run(0.6);
    expect(p.health).toBeLessThan(55);
    live.run(weapons.ember.seconds);
    expect(live.life.shots.embers).toHaveLength(0);
  });
});

describe('what others make of it', () => {
  it('gunfire is a crime only when someone sees or hears of it', async () => {
    const alone = await quiet();
    arm(alone, 'pistol');
    press(alone, { x: x + 20, z }, 1);
    expect(alone.life.police.heat.value).toBe(0);
    const seen = await quiet(), p = bystander(seen, x + 9, z + 6);
    let most = 0;
    p.civic = 1;
    arm(seen, 'pistol');
    press(seen, { x: x + 20, z }, 0);
    seen.run(14, () => { most = Math.max(most, seen.life.police.heat.value); });
    expect(most).toBeGreaterThan(5);
  });
  it('people run from it', async () => {
    const live = await quiet(), p = bystander(live, x + 8, z + 5);
    arm(live, 'pistol');
    press(live, { x: x + 20, z }, 0.3);
    expect(['flee', 'report']).toContain(p.mood);
  });
  it('smoke hides her from the police', async () => {
    const spot = async (smoke: boolean): Promise<boolean> => {
      const live = await wantedAt(x, z, 1);
      live.life.people.addOfficer(x + 16, 0.1, z, 30, false, true);
      if (smoke) live.life.smoke.add({ x, y: 0, z }, 4.6, 9);
      live.run(1.5);
      live.life.police.spotted = false;
      live.run(0.3);
      return live.life.police.spotted;
    };
    expect([await spot(false), await spot(true)]).toEqual([true, false]);
  });
  it('an armed officer drops the pistol when knocked out, and she can pick it up', async () => {
    const live = await quiet(), o = live.life.people.addOfficer(x + 1, 0.1, z, 30, true, true);
    if (!o) throw new Error('No officer');
    live.life.people.strike(o, { x: 0, z: 0 }, 200);
    live.run(0.5);
    expect(live.life.combat.arsenal.has('pistol')).toBe(true);
    expect(live.life.pickups.list.some((p) => p.dropped)).toBe(false);
  });
  it('armed officers get behind a van and lean out to shoot', async () => {
    const live = await wantedAt(x, z, 3, { parked: [{ model: 'van', x: x + 11, z, heading: 0 }] }), seen = new Set<string>();
    let hidden = 0, shots = 0;
    live.events.on('shot:fired', ({ by }) => { if (by === 'police') shots++; });
    const o = live.life.people.addOfficer(x + 15, 0.1, z + 1, 30, true, true);
    arm(live, 'pistol');
    live.run(14, () => {
      live.zoya.health.restore();
      if (o?.active && o.mood === 'duty') { seen.add(o.arms); if (o.arms === 'crouch') hidden++; }
    });
    expect([...seen]).toEqual(expect.arrayContaining(['crouch', 'aim']));
    expect(hidden).toBeGreaterThan(60);
    expect(shots).toBeGreaterThan(2);
  });
});

describe('pickups', () => {
  it('lie in the open, in view and within reach, four of each', async () => {
    const live = await quiet(), bad: string[] = [], count: Record<string, number> = {};
    for (const { tool, at: [px = 0, pz = 0] } of places) {
      count[tool] = (count[tool] ?? 0) + 1;
      show(live.physics, px, pz);
      if (live.physics.capsuleBlocked({ x: px, y: 0.15, z: pz }, 0.5, 1.5)) bad.push(`${px},${pz} blocked`);
      if (live.physics.ray({ x: px, y: 0.6, z: pz }, { x: -VIEW.x, y: -VIEW.y, z: -VIEW.z }, 60)) bad.push(`${px},${pz} hidden`);
    }
    expect(bad).toEqual([]);
    expect(count).toEqual({ pistol: 4, shotgun: 4, rifle: 4, flare: 4, smoke: 4 });
  });
  it('are taken by walking over them, and come back', async () => {
    const live = await quiet(), taken: GameEvents['pickup:taken'][] = [], p = live.life.pickups.list.find((q) => q.tool === 'shotgun');
    if (!p) throw new Error('No shotgun');
    live.events.on('pickup:taken', (e) => taken.push(e));
    live.physics.focus(p.x, p.z);
    live.player.teleport({ x: p.x, y: p.y + 0.1, z: p.z });
    live.run(0.5);
    expect(taken).toEqual([{ tool: 'shotgun', rounds: 8, fresh: true }]);
    expect(p.away).toBeGreaterThan(90);
    live.life.pickups.step(weapons.pickup.returns, null);
    expect(p.away).toBe(0);
  });
});

describe('aim assist', () => {
  /** Someone after her, 12 m away, with her pointing some degrees to the side. */
  const off = async (degrees: number, set: (live: LiveTown, p: ReturnType<typeof bystander>) => void): Promise<number> => {
    const live = await quiet(), p = bystander(live, x + 12, z), a = (degrees * Math.PI) / 180;
    arm(live, 'pistol');
    set(live, p);
    live.fight = { ...NO_FIGHT, aim: { x: x + 12 * Math.cos(a), z: z + 12 * Math.sin(a) } };
    live.run(1 / 60);
    // Degrees between her aim and the person.
    return Math.abs(((live.life.combat.heading - Math.atan2(p.x - live.player.position.x, p.z - live.player.position.z)) * 180) / Math.PI);
  };
  it('settles on a foe she nearly points at, and only then', async () => {
    const foe = (on: boolean) => (live: LiveTown, p: ReturnType<typeof bystander>): void => { live.life.combat.assist = on; p.mood = 'fight'; };
    expect(await off(10, foe(true))).toBeLessThan(3);
    expect(await off(10, foe(false))).toBeGreaterThan(8);
    expect(await off(30, foe(true))).toBeGreaterThan(25);
  });
  it('never turns her on a bystander', async () => {
    expect(await off(10, (live) => { live.life.combat.assist = true; })).toBeGreaterThan(8);
  });
});
