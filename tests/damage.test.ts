import { beforeEach, describe, expect, it } from 'vitest';
import type { DamageStage } from '../src/core/EventBus';
import { EventBus } from '../src/core/EventBus';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Damage } from '../src/vehicles/Damage';
import { Dents } from '../src/vehicles/Dents';
import { createVehicle } from '../src/vehicles/Boat';
import { NO_CONTROLS, type Vehicle, type VehicleControls } from '../src/vehicles/Vehicle';
import { DAMAGE, MODELS, vehicleSpec } from '../src/vehicles/VehicleData';
import { buildVehicle } from '../src/vehicles/VehicleMesh';
import { DT } from './support/driving';

let physics: PhysicsWorld, events: EventBus, cars: Vehicle[], damage: Damage, stages: [number, DamageStage][], blasts: number[], time: number;
const flat = { surfaceAt: () => 'asphalt' as const, isPuddle: () => false, waterSurfaceAt: () => null, wetness: () => 0 };

const add = (model: string, x: number, z: number, heading = 0): Vehicle => {
  const spec = vehicleSpec(model);
  const car = createVehicle(physics, spec, { ...spec.tuning }, flat, events, { x, y: 0, z }, heading, cars.length);
  cars.push(car);
  return car;
};
const run = (seconds: number, driven: Vehicle | null = null, controls: Partial<VehicleControls> = {}, near = true): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    for (const c of cars) c.step(c === driven ? { ...NO_CONTROLS, ...controls } : { ...NO_CONTROLS, handbrake: true }, DT);
    physics.step();
    for (const c of cars) c.afterStep();
    damage.step(DT, () => near);
    time += DT;
  }
};

beforeEach(async () => {
  physics = await PhysicsWorld.create();
  physics.addBox({ x: 0, y: -3, z: 0 }, { x: 500, y: 3, z: 500 });
  events = new EventBus();
  [cars, stages, blasts, time] = [[], [], [], 0];
  damage = new Damage(physics, events, cars);
  events.on('vehicle:stage', (e) => stages.push([e.id, e.stage]));
  events.on('vehicle:exploded', () => blasts.push(time));
});

describe('damage', () => {
  it.each(MODELS.filter((m) => m.wheels).map((m) => m.id))('%s is hurt but not finished by one crash at full speed', (id) => {
    const car = add(id, 0, 0);
    physics.addBox({ x: 0, y: 2, z: 130 }, { x: 20, y: 4, z: 1 });
    run(12, car, { throttle: 1 });
    const { health } = damage.of(car);
    // What goes no faster than a bicycle does itself no harm.
    if (car.tuning.topSpeed > 10) expect(health).toBeLessThan(80);
    expect(health).toBeGreaterThan(DAMAGE.burning);
  });

  it('ignores kerbs, braking and hard cornering', () => {
    const car = add('saloon', 0, 0);
    physics.addBox({ x: 0, y: 0.07, z: 60 }, { x: 20, y: 0.07, z: 20 });
    run(6, car, { throttle: 1 });
    run(1, car, { throttle: 1, steer: 1 });
    run(2, car, { brake: 1 });
    run(0.7, car, { handbrake: true, steer: 1 });
    expect(damage.of(car).health).toBe(100);
  });

  it('hurts both sides of a collision, the lighter one more', () => {
    const truck = add('truck', 0, 0), hatch = add('hatch', 0, 30);
    run(5, truck, { throttle: 1 });
    expect(damage.of(hatch).health).toBeLessThan(damage.of(truck).health);
    expect(damage.of(truck).health).toBeLessThan(100);
  });

  it('goes through loose parts, smoke, fire and an explosion five seconds later', () => {
    const car = add('saloon', 0, 0);
    run(0.5);
    damage.hurt(car, 40);
    expect(car.power).toBe(1);
    damage.hurt(car, 20);
    expect(car.power).toBe(DAMAGE.smokingPower);
    damage.hurt(car, 25);
    const from = time;
    expect(stages.map(([, s]) => s)).toEqual(['loose', 'smoking', 'burning']);
    run(4.9);
    expect(blasts).toHaveLength(0);
    run(0.2);
    expect((blasts[0] as number) - from).toBeCloseTo(5, 1);
    expect(car.wrecked).toBe(true);
  });

  it('loses speed when smoking', () => {
    const car = add('saloon', 0, 0);
    run(3, car, { throttle: 1 });
    const healthy = car.speed;
    car.place({ x: 0, y: 0, z: 0 }, 0);
    run(0.5);
    damage.hurt(car, 60);
    run(3, car, { throttle: 1 });
    expect(car.speed).toBeLessThan(healthy * 0.85);
  });
});

describe('explosions', () => {
  it('set off a row of parked cars one after another, but not one far away', () => {
    const row = [0, 2.8, 5.6, 8.4].map((x) => add('hatch', x, 0)), away = add('hatch', 30, 0);
    run(0.5);
    damage.explode(row[0] as Vehicle);
    run(16);
    expect(row.every((c) => c.wrecked)).toBe(true);
    expect(damage.of(away).health).toBe(100);
    // Fuses keep them apart, so there is time to run.
    expect((blasts[1] as number) - (blasts[0] as number)).toBeGreaterThan(4.9);
  });

  it('are mostly stopped by a wall', () => {
    const bomb = add('hatch', 0, 0), open = add('hatch', 0, 5), covered = add('hatch', -5, 0);
    physics.addBox({ x: -2.4, y: 1.5, z: 0 }, { x: 0.2, y: 1.5, z: 6 });
    run(0.5);
    damage.explode(bomb);
    expect(damage.of(covered).health).toBeGreaterThan(damage.of(open).health + 20);
  });

  it('leave wrecks on the ground, and replace them only once nobody is near', () => {
    const car = add('van', 4, 7, 1);
    run(0.5);
    damage.explode(car);
    run(3);
    expect(car.current.position.y).toBeGreaterThan(-0.6);
    expect(car.current.position.y).toBeLessThan(0.6);
    expect(car.speed).toBeLessThan(0.5);
    for (let i = 0; i < 60; i++) damage.step(1, () => true);
    expect(car.wrecked).toBe(true);
    damage.step(1, () => false);
    run(0.5);
    expect(car.wrecked).toBe(false);
    expect(damage.of(car).health).toBe(100);
    expect(Math.hypot(car.current.position.x - 4, car.current.position.z - 7)).toBeLessThan(0.2);
  });
});

describe('dents', () => {
  it('push metal in near the hit only, never too far, and can be put back exactly', () => {
    const { body } = buildVehicle(vehicleSpec('saloon'), '#c9503c', 40000);
    const read = (): number[] => Array.from(body.getAttribute('position').array);
    const before = read(), dents = new Dents(body);
    for (let i = 0; i < 9; i++) dents.press({ x: 0, y: 0.6, z: 2.1 }, { x: 0, y: 0, z: -1 }, 0.25, 1.2);
    const after = read();
    let most = 0;
    for (let i = 0; i < before.length; i += 3) {
      const moved = Math.hypot(...[0, 1, 2].map((a) => (after[i + a] as number) - (before[i + a] as number)));
      most = Math.max(most, moved);
      if ((before[i + 2] as number) < 0) expect(moved).toBe(0);
    }
    expect(most).toBeGreaterThan(0.15);
    expect(most).toBeLessThan(DAMAGE.dentMax + 1e-3);
    dents.scorch();
    dents.restore();
    expect(read()).toEqual(before);
  });
});
