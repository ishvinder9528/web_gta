import { beforeAll, describe, expect, it } from 'vitest';
import { PlayerController } from '../src/characters/PlayerController';
import { EventBus } from '../src/core/EventBus';
import tuning from '../src/data/player.json';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { TOWN, type Town } from '../src/world/town/Town';
import { DT } from './support/driving';
import { makeTown, show } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => {
  ({ physics, town } = await makeTown());
});

describe('on foot', () => {
  const walker = (x: number, y: number, z: number): PlayerController => {
    show(physics, x, z);
    return new PlayerController(physics, { waterSurfaceAt: town.waterSurfaceAt, wetnessAt: () => 0 }, new EventBus(), { x, y, z });
  };
  const walk = (p: PlayerController, x: number, z: number, seconds: number): void => {
    for (let i = 0; i < seconds * 60; i++) {
      physics.focus(p.position.x, p.position.z);
      p.step({ x, z, sprint: false, roll: false }, DT);
      physics.step();
    }
  };

  it('starts in the open, on the ground', () => {
    const p = walker(...TOWN.spawn);
    walk(p, 0, 0, 1);
    expect(p.state).toBe('ground');
    const from = { ...p.position };
    walk(p, 0, 1, 1);
    expect(p.position.z - from.z).toBeGreaterThan(2);
  });

  it.each([
    ['Dock Road', -190, 358, 1, 0], ['Ghat Road', -80, 303, -1, 0], ['Kettle Lane', -200, 2, 1, 0], ['Lantern Street', -280, -90, 1, 0],
    ['Drum Street', -225, 20, 0, 1], ['Terrace Street', -390, -225, 1, 0], ['Siding Track', 200, -120, 1, 0],
  ] as const)('never stutters on open ground, walking or running: %s', (_, x, z, dx, dz) => {
    for (const sprint of [false, true]) {
      const p = walker(x, 0.1, z), pace = sprint ? tuning.sprintSpeed : tuning.walkSpeed;
      p.stamina.drain = () => {};
      let slowest = Infinity, bob = 0;
      for (let i = 0; i < 720; i++) {
        physics.focus(p.position.x, p.position.z);
        const from = { ...p.position };
        p.step({ x: dx, z: dz, sprint, roll: false }, DT);
        physics.step();
        if (i < 20) continue;
        slowest = Math.min(slowest, Math.hypot(p.position.x - from.x, p.position.z - from.z) / DT);
        bob = Math.max(bob, Math.abs(p.position.y - from.y));
      }
      p.setActive(false);
      expect(slowest).toBeGreaterThan(pace * 0.85);
      expect(bob).toBeLessThan(0.01);
    }
  });

  it('steps up kerbs, and walks down the ghat into the river and back out', () => {
    const ghat = TOWN.landmarks.find((l) => l.kind === 'ghat');
    if (!ghat) throw new Error('no ghat');
    const p = walker(ghat.at[0] - 1.5, 0.1, ghat.at[1]);
    let vaulted = false;
    walk(p, 1, 0, 2.2);
    expect(p.position.y).toBeLessThan(-0.6);
    walk(p, 1, 0, 2);
    expect(p.state).toBe('swim');
    for (let i = 0; i < 90; i++) {
      walk(p, -1, 0, 0.1);
      vaulted ||= p.state === 'vault';
    }
    expect(vaulted).toBe(false);
    expect(p.state).toBe('ground');
    expect(p.position.y).toBeGreaterThan(-0.4);
  });

  it('can climb out of the water at a quay', () => {
    const quay = TOWN.landmarks.find((l) => l.kind === 'crane')?.at ?? [0, 0];
    const p = walker(quay[0], -1.8, quay[1] + 12);
    walk(p, 0, -1, 7);
    expect(p.state).toBe('ground');
    expect(p.position.y).toBeGreaterThan(-0.1);
  });
});
