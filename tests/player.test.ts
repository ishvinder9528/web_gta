import { beforeEach, describe, expect, it } from 'vitest';
import { PlayerController, type PlayerIntent } from '../src/characters/PlayerController';
import { PlayerAnimator, screenAngle } from '../src/characters/PlayerSprite';
import { EventBus } from '../src/core/EventBus';
import type { Vec3 } from '../src/core/math';
import { Rng } from '../src/core/Rng';
import tuning from '../src/data/player.json';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { FORWARD } from '../src/render/PixelGrid';
import yard from '../src/data/testYard.json';
import { buildArea, type AreaData } from '../src/world/Area';

const DT = 1 / 60;
const still: PlayerIntent = { x: 0, z: 0, sprint: false, roll: false };
let physics: PhysicsWorld;
let player: PlayerController;
let events: EventBus;

const run = (seconds: number, intent: Partial<PlayerIntent>, until?: () => boolean): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    // A press lasts one step, as it does from the real input layer.
    player.step({ ...still, ...intent, roll: i === 0 && intent.roll === true }, DT);
    physics.step();
    if (until?.()) return;
  }
};
const put = (p: Vec3): void => {
  player.teleport(p);
  physics.step();
};

beforeEach(async () => {
  physics = await PhysicsWorld.create();
  const { waterSurfaceAt, spawn } = buildArea(yard as unknown as AreaData, physics);
  events = new EventBus();
  player = new PlayerController(physics, { waterSurfaceAt, wetnessAt: () => 0 }, events, spawn);
  physics.step();
});

describe('player on foot', () => {
  it('reaches walk and sprint speed, and stops', () => {
    run(0.6, { x: 1 });
    expect(player.speed).toBeCloseTo(tuning.walkSpeed, 1);
    run(0.6, { x: -1, sprint: true });
    expect(player.speed).toBeCloseTo(tuning.sprintSpeed, 1);
    run(0.4, {});
    expect(player.speed).toBeLessThan(0.05);
    expect(player.state).toBe('ground');
  });

  it.each([[90, false], [180, false], [90, true], [180, true]] as const)('answers a %i degree change of direction within a tenth of a second (sprint %s)', (turn, sprint) => {
    put({ x: -20, y: 0, z: 2 });
    run(0.6, { x: 1, sprint });
    const a = (turn * Math.PI) / 180, x = Math.cos(a), z = Math.sin(a), top = player.speed;
    run(0.1, { x, z, sprint });
    expect(player.velocity.x * x + player.velocity.z * z).toBeGreaterThan(top * 0.9);
    expect(Math.sin(player.heading) * x + Math.cos(player.heading) * z).toBeGreaterThan(0.99);
  });

  it('is thrown by a blast, lands and gets up', () => {
    put({ x: -20, y: 0, z: 2 });
    let highest = 0;
    player.throwBy({ x: -1, y: 6, z: 0 });
    run(1.5, {}, () => { highest = Math.max(highest, player.position.y); return false; });
    expect(highest).toBeGreaterThan(0.5);
    expect(player.position.x).toBeLessThan(-22);
    expect(player.state).toBe('ground');
  });

  it('drops to a walk once stamina is spent', () => {
    put({ x: -30, y: 0, z: 2 });
    run(5.4, { x: 1, sprint: true });
    expect(player.stamina.exhausted).toBe(true);
    expect(player.speed).toBeLessThan(tuning.walkSpeed + 0.1);
  });

  it('climbs kerbs without a vault', () => {
    const seen: string[] = [];
    events.on('player:state', (e) => seen.push(e.to));
    put({ x: 5, y: 0, z: 4 });
    run(1, { z: 1 });
    expect(player.position.y).toBeGreaterThan(0.12);
    expect(seen).not.toContain('vault');
  });

  it('is stopped by buildings', () => {
    put({ x: 8, y: 0.15, z: -4 });
    run(2, { z: -1, sprint: true });
    expect(player.position.z).toBeGreaterThan(-6);
    expect(player.speed).toBeLessThan(0.3);
  });

  it('rolls a fixed distance, costs stamina, and dodges early on', () => {
    const x = player.position.x;
    run(0.1, { x: -1, roll: true });
    expect(player.state).toBe('roll');
    expect(player.invulnerable).toBe(true);
    run(0.5, {});
    expect(player.state).toBe('ground');
    expect(x - player.position.x).toBeGreaterThan(2);
    expect(x - player.position.x).toBeLessThan(4);
    expect(player.stamina.value).toBeLessThan(100);
  });
});

describe('vaulting', () => {
  it('clears a low wall on Space', () => {
    put({ x: -13, y: 0, z: 11.8 });
    run(0.3, { x: 1 });
    run(0.7, { x: 1, roll: true });
    expect(player.position.x).toBeGreaterThan(-11.4);
    expect(player.position.y).toBeLessThan(0.1);
  });

  it('clears it from the other side while sprinting, with no press', () => {
    put({ x: -9.5, y: 0, z: 11.8 });
    run(1, { x: -1, sprint: true });
    expect(player.position.x).toBeLessThan(-12.3);
  });

  it('climbs onto a deep crate instead of through it', () => {
    put({ x: 24.4, y: 0, z: 12 });
    run(0.2, { x: 1 });
    run(0.8, { x: 1, roll: true }, () => player.state === 'ground' && player.position.y > 0.9);
    expect(player.position.y).toBeCloseTo(1, 1);
  });

  it('refuses a building', () => {
    put({ x: 8, y: 0.15, z: -5.4 });
    run(0.8, { z: -1, roll: true });
    expect(player.position.z).toBeGreaterThan(-6);
  });
});

describe('water', () => {
  it('swims slowly after going off the pier, then climbs out at the quay', () => {
    const splashes: number[] = [];
    events.on('player:splash', (e) => splashes.push(e.size));
    put({ x: -1, y: 0, z: 21 });
    run(2, { x: 1 }, () => player.state === 'swim');
    expect(player.state).toBe('swim');
    expect(splashes).toHaveLength(1);
    run(1.5, { x: 1 });
    expect(player.speed).toBeLessThanOrEqual(tuning.swim.speed + 0.01);
    expect(player.position.y).toBeGreaterThan(-2.2);
    run(8, { z: -1 }, () => player.state === 'ground');
    expect(player.state).toBe('ground');
    expect(player.position.y).toBeGreaterThan(-0.05);
  });

  it('walks out up the slipway', () => {
    put({ x: 11.7, y: -2, z: 25 });
    run(0.5, {});
    expect(player.state).toBe('swim');
    run(10, { z: -1 }, () => player.position.z < 15);
    expect(player.state).toBe('ground');
    expect(player.position.y).toBeGreaterThan(-0.05);
  });
});

describe('soak', () => {
  it('survives ten minutes of random input without falling out, sticking or leaving bounds', () => {
    const rng = new Rng(99);
    let furthest = 0, frozen = 0, worstFreeze = 0;
    let intent: PlayerIntent = still;
    for (let i = 0; i < 36000; i++) {
      if (i % 40 === 0) {
        const a = rng.range(0, Math.PI * 2);
        intent = { x: Math.sin(a), z: Math.cos(a), sprint: rng.next() < 0.5, roll: false };
      }
      player.step({ ...intent, roll: rng.next() < 0.02 }, DT);
      physics.step();
      const { x, y, z } = player.position;
      if (!Number.isFinite(x + y + z) || y < -3.4 || y > 6) throw new Error(`Bad position ${x} ${y} ${z} at step ${i}`);
      furthest = Math.max(furthest, Math.abs(x), Math.abs(z));
      frozen = player.speed < 0.02 && player.state !== 'vault' ? frozen + 1 : 0;
      worstFreeze = Math.max(worstFreeze, frozen);
    }
    expect(furthest).toBeLessThan(43);
    expect(worstFreeze).toBeLessThan(60 * 5);
  }, 60000);
});

describe('animation', () => {
  it('faces the right way on screen', () => {
    expect(Math.abs(screenAngle(Math.atan2(FORWARD.x, FORWARD.z)))).toBeCloseTo(Math.PI, 6);
    expect(screenAngle(Math.atan2(-FORWARD.x, -FORWARD.z))).toBeCloseTo(0, 6);
  });
  it('picks clips from state', () => {
    const animator = new PlayerAnimator();
    animator.update(player, 0);
    expect(animator.clip).toBe('idle');
    run(0.5, { x: 1, sprint: true });
    animator.update(player, 1);
    expect(animator.clip).toBe('run');
  });
});
