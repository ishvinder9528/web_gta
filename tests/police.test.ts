import { describe, expect, it } from 'vitest';
import { spot } from '../src/ai/LaneGraph';
import data from '../src/data/police.json';
import { NO_CONTROLS } from '../src/vehicles/Vehicle';
import { STILL } from './support/streets';
import { raise, wantedAt } from './support/wanted';

const D = Math.hypot;

describe('Officers on foot', () => {
  it('come to a tier 1 call and arrest someone who stands still', async () => {
    const live = await wantedAt(-300, -137, 1), { zoya } = live;
    let arrested = 0;
    live.events.on('player:arrested', () => arrested++);
    live.run(60, () => { if (live.life.police.heat.value > 0) live.life.police.heat.seenAt(live.here.x, live.here.z); return arrested > 0; });
    expect(arrested).toBe(1);
    expect(zoya.fate).toBe('arrested');
    live.run(data.arrest.holdSeconds + 0.2);
    const [x, z] = data.arrest.station as [number, number];
    expect(D(live.here.x - x, live.here.z - z)).toBeLessThan(2);
    expect(zoya.cash).toBe(data.startingCash - data.arrest.fine);
    expect(live.life.police.heat.value).toBe(0);
    expect(live.player.state).toBe('ground');
    live.run(3);
    expect(live.here.y).toBeGreaterThan(-0.1);
  }, 60000);

  it('lose their grip when she rolls away', async () => {
    const live = await wantedAt(-300, -137, 1), { police, people } = live.life;
    live.run(1);
    const { x, y, z } = live.here;
    people.addOfficer(x + 1, y, z, 0, false, true);
    let most = 0, after = 1;
    live.run(6, () => {
      most = Math.max(most, police.hold);
      if (police.hold > 0.5) live.intent = { x: 0, z: 1, sprint: true, roll: true };
      if (live.player.state === 'roll') after = Math.min(after, police.hold);
    });
    expect(most).toBeGreaterThan(0.5);
    expect(after).toBe(0);
    expect(live.zoya.fate).toBeNull();
  }, 60000);

  it('shoot from tier 3, and a roll goes under the bullet', async () => {
    const live = await wantedAt(-300, -137, 3), { people } = live.life, { x, y, z } = live.here;
    live.run(0.5);
    let fired = 0;
    live.events.on('shot:fired', () => fired++);
    people.addOfficer(x + 11, y, z, 0, true, true);
    live.run(20, () => live.zoya.health.value < 100);
    expect(live.zoya.health.value).toBeLessThan(100);
    expect(fired).toBeLessThan(9);

    // The same shot from three metres hits her standing and misses her rolling.
    const { shots } = live.life.police, pointBlank = (roll: boolean): number => {
      for (const o of people.officers) people.removeOfficer(o);
      shots.flying.length = 0;
      live.zoya.health.restore();
      live.intent = { x: 0, z: roll ? 1 : 0, sprint: false, roll };
      live.run(roll ? 1 / 60 : 0.5);
      const p = live.here;
      shots.fire({ x: p.x + 3, y: p.y + 0.8, z: p.z }, { x: p.x, y: p.y + 0.8, z: p.z });
      live.run(0.1);
      return live.zoya.health.value;
    };
    expect(pointBlank(false)).toBeLessThan(100);
    live.run(1);
    expect(pointBlank(true)).toBe(100);
  }, 60000);

  it('see a crime for themselves, without waiting for a report', async () => {
    const live = await wantedAt(-300, -137, 0), { x, y, z } = live.here;
    live.run(0.5);
    live.life.people.addOfficer(x + 8, y, z, 0, false, false);
    live.events.emit('crime:committed', { kind: 'assault', x, z });
    expect(live.life.police.heat.value).toBe(data.heat.crimes.assault);
    live.events.emit('crime:committed', { kind: 'carTheft', x: x + 300, z });
    expect(live.life.police.heat.value).toBe(data.heat.crimes.assault);
  }, 60000);
});

describe('Knockouts and coats', () => {
  it('puts her in the clinic without taking her money', async () => {
    const live = await wantedAt(-300, -137, 2);
    live.run(0.5);
    live.zoya.health.hurt(200, live.here);
    expect(live.zoya.fate).toBe('down');
    live.run(data.arrest.holdSeconds + 0.2);
    const [x, z] = data.arrest.clinic as [number, number];
    expect(D(live.here.x - x, live.here.z - z)).toBeLessThan(2);
    expect(live.zoya.cash).toBe(data.startingCash);
    expect(live.zoya.health.fraction).toBe(1);
  }, 60000);

  it('swaps her coat at every washing line, and she can stand by each', async () => {
    const live = await wantedAt(-300, -137, 0), lines = live.town.washing ?? [];
    expect(lines.length).toBe(5);
    for (const l of lines) {
      live.player.teleport({ x: l.x, y: 0.3, z: l.z + 1.2 });
      live.run(0.5);
      const had = live.zoya.coat;
      expect(live.player.state).toBe('ground');
      expect(live.zoya.swapCoat()).toBe(true);
      expect(live.zoya.coat).not.toBe(had);
    }
  }, 60000);
});

describe('Vehicles', () => {
  it('jeeps come at tier 2 and close in on a car that has stopped', async () => {
    const live = await wantedAt(-300, -137, 2, { parked: [{ model: 'saloon', x: -300, z: -132.8, heading: Math.PI / 2 }] }), { police } = live.life;
    live.driving.enter(live.vehicles[0]!);
    raise(live, 2);
    let nearest = Infinity, pulled = false;
    live.events.on('player:pulled', () => { pulled = true; });
    live.run(60, () => {
      police.heat.seenAt(live.here.x, live.here.z);
      for (const u of police.units) if (u.job === 'chase') nearest = Math.min(nearest, D(u.vehicle.current.position.x - live.here.x, u.vehicle.current.position.z - live.here.z));
      return pulled;
    });
    expect(nearest).toBeLessThan(17);
    expect(pulled).toBe(true);
    expect(live.driving.vehicle).toBeNull();
  }, 90000);

  it('sends boats at tier 4 when she is on the river', async () => {
    const live = await wantedAt(-300, -137, 0), { waterSurfaceAt } = live.town;
    // Out in the middle of the widest water nearby.
    let at: { x: number; z: number } | null = null;
    for (let x = -100; x < 200 && !at; x += 10) for (let z = -100; z < 200 && !at; z += 10) {
      if ([[0, 0], [14, 0], [-14, 0], [0, 40], [0, -40]].every(([a, b]) => waterSurfaceAt(x + a!, z + b!) !== null)) at = { x, z };
    }
    expect(at).not.toBeNull();
    live.player.teleport({ x: at!.x, y: (waterSurfaceAt(at!.x, at!.z) ?? 0) - 0.8, z: at!.z });
    live.run(0.3);
    raise(live, 4);
    let near = Infinity;
    live.run(45, () => {
      if (live.zoya.fate) return true;
      live.life.police.heat.seenAt(live.here.x, live.here.z);
      for (const u of live.life.police.units) if (u.boat && u.job === 'chase') near = Math.min(near, D(u.vehicle.current.position.x - live.here.x, u.vehicle.current.position.z - live.here.z));
    });
    expect(near).toBeLessThan(26);
  }, 90000);

  it('throws the driver out of a patrol jeep she takes', async () => {
    const live = await wantedAt(-300, -137, 2), { police } = live.life;
    live.run(25, () => { police.heat.seenAt(live.here.x, live.here.z); return police.units.some((u) => u.job === 'chase'); });
    const unit = police.units.find((u) => u.job === 'chase')!, officers = live.life.people.officers.length;
    live.driving.enter(unit.vehicle);
    expect(unit.job).toBe('taken');
    expect(live.life.controlsFor(unit.vehicle)).toBeNull();
    expect(live.life.people.officers.length).toBe(officers + 1);
  }, 60000);

  it('puts a roadblock across the road ahead at tier 3', async () => {
    const live = await wantedAt(-300, -137, 0, { parked: [{ model: 'coupe', x: -300, z: -130.6, heading: Math.PI / 2 }] }), { police, traffic } = live.life, car = live.vehicles[0]!;
    live.driving.enter(car);
    raise(live, 3);
    const found = new Set<string>();
    // Along every main road in turn, until one is blocked.
    for (const lane of traffic.graph.lanes.filter((l) => !l.rule.narrow && l.path.length > 110 && !l.edge.data.bridge).slice(0, 6)) {
      const at = lane.path.at(20, spot());
      car.place({ x: at.x, y: at.y, z: at.z }, Math.atan2(at.tx, at.tz));
      live.physics.focus(at.x, at.z);
      car.shove({ x: at.tx * 14, y: 0, z: at.tz * 14 }, { x: 0, y: 0, z: 0 });
      live.controls = { ...NO_CONTROLS, throttle: 0.3 };
      live.zoya.health.restore();
      live.run(5, () => {
        raise(live, 3);
        const blocking = police.units.filter((u) => u.job === 'block');
        if (blocking.length < 2) return;
        found.add('jeeps');
        for (const u of blocking) expect(D(u.vehicle.current.position.x - live.here.x, u.vehicle.current.position.z - live.here.z)).toBeGreaterThan(25);
        if (live.life.people.officers.some((o) => o.armed)) found.add('armed');
        return true;
      });
      if (found.size > 0) break;
    }
    expect([...found].sort()).toEqual(['armed', 'jeeps']);
  }, 60000);

  it('closes both bridges at tier 5 and opens them again', async () => {
    const live = await wantedAt(-300, -137, 5), { barriers, heat } = live.life.police;
    live.run(4, () => heat.seenAt(live.here.x, live.here.z));
    expect(barriers.gates).toHaveLength(4);
    expect(barriers.gates.every((g) => g.down === 1 && g.collider.isEnabled())).toBe(true);
    heat.clear();
    live.run(4);
    expect(barriers.gates.every((g) => g.down === 0 && !g.collider.isEnabled())).toBe(true);
    expect(live.life.traffic.share).toBe(1);
  }, 60000);
});

it('does nothing to someone who has done nothing', async () => {
  const live = await wantedAt(-300, -137, 0, { busy: true });
  live.intent = STILL;
  live.controls = NO_CONTROLS;
  live.player.setActive(false);
  live.run(40);
  expect(live.life.police.heat.value).toBe(0);
  expect(live.life.police.units.every((u) => u.job === 'free')).toBe(true);
}, 60000);
