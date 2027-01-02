import { describe, expect, it } from 'vitest';
import { PlayerController } from '../src/characters/PlayerController';
import { Rng } from '../src/core/Rng';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Boat } from '../src/vehicles/Boat';
import { Driving } from '../src/vehicles/Driving';
import { chooseModel, MODELS, vehicleSpec } from '../src/vehicles/VehicleData';
import { buildVehicle } from '../src/vehicles/VehicleMesh';
import { DT, flatRig, KMH, rigFor, seaRig, type Rig } from './support/driving';

const degrees = (radians: number): number => (radians * 180) / Math.PI;
const LAND = MODELS.filter((m) => m.wheels).map((m) => m.id);

describe('the thirteen models', () => {
  it('are all there, on two, three or four wheels, or none', () => {
    expect(MODELS).toHaveLength(13);
    const wheels = async (id: string): Promise<number> => (id === 'speedboat' ? 0 : (await flatRig('asphalt', 0, false, id)).car.wheels.length);
    return Promise.all(MODELS.map((m) => wheels(m.id))).then((n) => expect([...n].sort()).toEqual([0, 2, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4]));
  });

  it.each(LAND)('%s stands level, pulls away, stops and reverses', async (id) => {
    const rig = await flatRig('asphalt', 0, false, id), { car, drive } = rig;
    expect(Math.abs(car.current.position.y)).toBeLessThan(0.03);
    expect(rig.tilt()).toBeLessThan(0.5);
    expect(car.wheels.every((w) => w.grounded)).toBe(true);
    expect(drive(6, { throttle: 1 }, () => car.speed > car.tuning.topSpeed * 0.75)).toBeLessThan(4);
    drive(12, { throttle: 1 });
    expect(car.speed).toBeGreaterThan(car.tuning.topSpeed * 0.94);
    expect(car.speed).toBeLessThan(car.tuning.topSpeed + 0.5);
    const from = car.current.position.z;
    drive(6, { brake: 1 }, () => car.speed < 0.4);
    expect(car.current.position.z - from).toBeLessThan(30);
    drive(4, { brake: 1 });
    expect(car.forwardSpeed).toBeLessThan(-1.5);
  });

  it.each(LAND)('%s stays under control at full speed: a tap is a nudge, and letting go goes straight', async (id) => {
    const { car, drive } = await flatRig('asphalt', 1, false, id);
    drive(12, { throttle: 1 });
    const from = car.heading;
    drive(0.15, { throttle: 1, steer: 1 });
    drive(0.25, { throttle: 1 });
    const settled = car.heading;
    drive(1, { throttle: 1 });
    expect(degrees(settled - from)).toBeGreaterThan(1);
    expect(degrees(settled - from)).toBeLessThan(3.5);
    expect(Math.abs(degrees(car.heading - settled))).toBeLessThan(0.6);
  });

  it.each(LAND)('%s does not tip over or slide off under wild steering', async (id) => {
    for (const surface of ['asphalt', 'earth'] as const) for (const target of [8, 16, 28]) {
      const rig = await flatRig(surface, 1, false, id);
      rig.drive(8, { throttle: 1 }, () => rig.car.speed > target);
      for (let i = 0; i < 12; i++) {
        rig.drive(0.25, { throttle: 1, steer: i % 2 ? 1 : -1, handbrake: i % 5 === 4 });
        expect(rig.tilt()).toBeLessThan(15);
      }
    }
  });

  it.each(LAND)('%s has full tyre grip: a hard corner at speed does not slide', async (id) => {
    const { car, drive } = await flatRig('asphalt', 0, false, id);
    expect(car.tuning.grip).toBe(2.5);
    drive(12, { throttle: 1 });
    drive(1, { throttle: 1, steer: 1 });
    expect(Math.abs(degrees(car.slipAngle))).toBeLessThan(11);
    drive(0.5, { throttle: 1 });
    expect(Math.abs(degrees(car.slipAngle))).toBeLessThan(2);
  });

  it('have bodywork inside their stated size, and parts that can come off', () => {
    MODELS.forEach((spec, i) => {
      const g = buildVehicle(spec, spec.colors[0] as string, 40000 + i * 2);
      expect(g.parts.length, spec.id).toBeGreaterThanOrEqual(spec.tuning.topSpeed > 10 ? 3 : 1);
      for (const geometry of [g.body, ...g.parts.map((p) => p.geometry)]) {
        geometry.computeBoundingBox();
        const b = geometry.boundingBox;
        if (!b) throw new Error('empty');
        expect(Math.max(-b.min.x, b.max.x), spec.id).toBeLessThan(spec.size.width / 2 + 0.2);
        expect(Math.max(-b.min.z, b.max.z), spec.id).toBeLessThan(spec.size.length / 2 + 0.3);
        expect(b.max.y, spec.id).toBeLessThan(spec.size.height + 0.35);
      }
    });
  });

  it('turn up as often as their weight says, rare ones least', () => {
    const rng = new Rng(5), seen = new Map<string, number>();
    for (let i = 0; i < 4000; i++) {
      const { id } = chooseModel(rng, () => true);
      seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    expect(seen.has('speedboat')).toBe(false);
    // Jeeps are the police's, so an ordinary one is never seen.
    expect(seen.has('jeep')).toBe(false);
    expect(seen.get('coupe')).toBeLessThan(seen.get('van') as number);
    expect(seen.get('van')).toBeLessThan(seen.get('rickshaw') as number);
  });
});

describe('speedboat', () => {
  it('floats level, planes, turns both ways and stops', async () => {
    const rig = await seaRig(), { car, drive } = rig;
    expect(car.current.position.y).toBeGreaterThan(-1.45);
    expect(car.current.position.y).toBeLessThan(-1.15);
    expect(rig.tilt()).toBeLessThan(4);
    drive(8, { throttle: 1 });
    expect(car.speed * KMH).toBeGreaterThan(55);
    const from = car.heading;
    drive(1.5, { throttle: 1, steer: 1 });
    const left = car.heading;
    expect(left - from).toBeGreaterThan(0.4);
    drive(2.5, { throttle: 1, steer: -1 });
    expect(car.heading).toBeLessThan(left - 0.4);
    expect(rig.tilt()).toBeLessThan(25);
    expect(drive(6, { brake: 1 }, () => car.speed < 0.6)).toBeLessThan(5);
  });

  const quay = async (): Promise<Rig> => {
    const physics = await PhysicsWorld.create();
    physics.addBox({ x: 0, y: -3, z: -50 }, { x: 100, y: 3, z: 50 });
    physics.addBox({ x: 0, y: -6.2, z: 50 }, { x: 100, y: 3, z: 50 });
    const sea = { surfaceAt: () => 'paving' as const, isPuddle: () => false, wetness: () => 1, waterSurfaceAt: (_: number, z: number) => (z > 0 ? -0.9 : null) };
    const rig = rigFor(physics, sea, 0, 1.6, Math.PI / 2, 'speedboat');
    rig.drive(1, {});
    return rig;
  };

  it('cannot climb on to the quay, and is put back afloat if it is ever stranded', async () => {
    const rig = await quay();
    rig.car.place({ x: 0, y: -1.3, z: 12 }, Math.PI);
    rig.drive(5, { throttle: 1 });
    expect(rig.car.current.position.z).toBeGreaterThan(0);
    rig.car.body.setTranslation({ x: 0, y: 0.5, z: -8 }, true);
    const reasons: string[] = [];
    rig.events.on('vehicle:recovered', (e) => reasons.push(e.reason));
    rig.drive(5, {});
    expect(reasons).toEqual(['aground']);
    expect(rig.car.current.position.z).toBeGreaterThan(0);
  });

  it('can be boarded from the quay or the water, and left on to dry land first', async () => {
    const rig = await quay();
    expect(rig.car).toBeInstanceOf(Boat);
    const surroundings = { waterSurfaceAt: (_: number, z: number) => (z > 0 ? -0.9 : null), wetnessAt: () => 0 };
    const player = new PlayerController(rig.physics, surroundings, rig.events, { x: 0, y: 0.05, z: -0.5 });
    const driving = new Driving(rig.physics, player, rig.events);
    const settle = (n: number): void => {
      for (let i = 0; i < n; i++) {
        if (player.active) player.step({ x: 0, z: 0, sprint: false, roll: false }, DT);
        rig.drive(DT, {});
      }
    };
    settle(5);
    expect(driving.candidate([rig.car])).toBe(rig.car);
    driving.enter(rig.car);
    settle(5);
    expect(driving.leave()).toBe(true);
    settle(30);
    expect(player.state).toBe('ground');
    expect(player.position.z).toBeLessThan(0);
    // Out in the middle there is only water.
    driving.enter(rig.car);
    rig.car.place({ x: 0, y: -1.3, z: 30 }, 0);
    settle(60);
    expect(driving.leave()).toBe(true);
    settle(60);
    expect(player.state).toBe('swim');
    expect(driving.candidate([rig.car])).toBe(rig.car);
  });
});

describe('open vehicles', () => {
  it('show their driver', () => {
    expect(MODELS.filter((m) => m.seat).map((m) => m.id)).toEqual(['scooter', 'erickshaw', 'cyclerickshaw', 'speedboat']);
    expect(vehicleSpec('scooter').seat?.[1]).toBeGreaterThan(0.5);
  });
});
