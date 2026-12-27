import { expect, it } from 'vitest';
import { arm, bystander, press, SQUARE } from './support/fight';
import { wantedAt } from './support/wanted';

const { x, z } = SQUARE;

it('fewer people and cars are out at night', async () => {
  const out = async (share: number): Promise<[number, number]> => {
    const live = await wantedAt(x, z, 0, { busy: true });
    live.life.restart(live.here);
    live.conditions = { crowd: share, traffic: share };
    live.run(0.1);
    live.life.restart(live.here);
    live.run(8);
    return [live.life.people.active, live.driven.length];
  };
  const [day, night] = [await out(1), await out(0.25)];
  expect(night[0]).toBeLessThan(day[0] * 0.5);
  expect(night[1]).toBeLessThan(day[1] * 0.6);
});

it('officers and witnesses see less far in the dark', async () => {
  const seen = async (sight: number): Promise<boolean> => {
    const live = await wantedAt(x, z, 1);
    live.conditions = { sight };
    const o = live.life.people.addOfficer(x - 15, 0.1, z, 30, false, true);
    if (!o) throw new Error('No officer');
    live.run(0.1);
    o.heading = Math.PI / 2;
    live.life.police.spotted = false;
    live.run(0.2);
    return live.life.police.spotted;
  };
  expect([await seen(1), await seen(0.6)]).toEqual([true, false]);
  const witness = await wantedAt(x, z, 0), p = bystander(witness, x + 13, z + 13);
  witness.conditions = { sight: 0.5 };
  witness.run(0.4);
  Object.assign(p, { x: x + 13, z: z + 13, mood: 'idle', civic: 1 });
  arm(witness, 'pistol');
  press(witness, { x: x - 20, z }, 0.1);
  expect(p.mood).not.toBe('report');
});
