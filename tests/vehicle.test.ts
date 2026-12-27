import { describe, expect, it } from 'vitest';
import { PlayerController } from '../src/characters/PlayerController';
import { Rng } from '../src/core/Rng';
import ranges from '../src/data/tuningRanges.json';
import trackData from '../src/data/testTrack.json';
import { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { Driving } from '../src/vehicles/Driving';
import { MODELS, vehicleSpec } from '../src/vehicles/VehicleData';
import { buildArea, type Area, type AreaData } from '../src/world/Area';
import { Wetness } from '../src/world/Wetness';
import { autopilot, DT, flatRig, KMH, rigFor, type Rig } from './support/driving';

const degrees = (radians: number): number => (radians * 180) / Math.PI;

async function trackRig(wet: number, x = -36, z = 41, heading = Math.PI / 2): Promise<{ rig: Rig; area: Area }> {
  const physics = await PhysicsWorld.create();
  const area = buildArea(trackData as unknown as AreaData, physics);
  const wetness = new Wetness(area.data.seed);
  wetness.level = wet;
  const rig = rigFor(physics, {
    surfaceAt: area.surfaceAt, waterSurfaceAt: area.waterSurfaceAt,
    isPuddle: (px, pz) => wetness.isPuddle(px, pz) && !area.raisedAt(px, pz), wetness: () => wet,
  }, x, z, heading);
  return { rig, area };
}

describe('saloon handling', () => {
  it('sits level and still', async () => {
    const rig = await flatRig();
    expect(Math.abs(rig.car.current.position.y)).toBeLessThan(0.03);
    expect(rig.tilt()).toBeLessThan(0.3);
    expect(rig.car.speed).toBeLessThan(0.02);
    expect(rig.car.wheels.every((w) => w.grounded)).toBe(true);
  });

  it('accelerates, tops out and stops as tuned', async () => {
    const { car, drive } = await flatRig();
    const sixty = drive(10, { throttle: 1 }, () => car.speed * KMH > 60);
    expect(sixty).toBeGreaterThan(1.5);
    expect(sixty).toBeLessThan(3.3);
    drive(10, { throttle: 1 });
    expect(car.speed).toBeGreaterThan(car.tuning.topSpeed - 1.5);
    expect(car.speed).toBeLessThan(car.tuning.topSpeed + 0.5);
    const from = car.current.position.z;
    drive(6, { brake: 1 }, () => car.speed < 0.3);
    expect(car.current.position.z - from).toBeLessThan(32);
  });

  it('reverses once stopped, and the throttle brakes it from reverse', async () => {
    const { car, drive } = await flatRig();
    drive(3, { brake: 1 });
    expect(car.forwardSpeed).toBeLessThan(-5);
    expect(car.forwardSpeed).toBeGreaterThan(-car.tuning.reverseSpeed - 0.5);
    drive(0.2, { throttle: 1 });
    expect(car.braking).toBe(true);
    drive(3, { throttle: 1 });
    expect(car.forwardSpeed).toBeGreaterThan(5);
  });

  it('steers left and right correctly, with less lock at speed', async () => {
    const slow = await flatRig(), fast = await flatRig();
    slow.drive(0.8, { throttle: 0.4 });
    slow.drive(0.5, { steer: 1, throttle: 0.3 });
    expect(slow.car.current.position.x).toBeGreaterThan(0);
    fast.drive(6, { throttle: 1 });
    fast.drive(0.5, { steer: 1, throttle: 1 });
    expect(fast.car.steerAngle).toBeGreaterThan(0);
    expect(fast.car.steerAngle).toBeLessThan(slow.car.steerAngle * 0.6);
  });

  it('loses the specified share of grip on wet roads and in puddles', async () => {
    const pull = async (wetness: number, puddle: boolean): Promise<number> => {
      const { car, drive } = await flatRig('asphalt', wetness, puddle);
      // Slide it sideways and see how hard the tyres can push back.
      car.body.setLinvel({ x: 9, y: 0, z: 0 }, true);
      drive(DT, {});
      const before = car.velocity.x;
      drive(0.1, {});
      return before - car.velocity.x;
    };
    const dry = await pull(0, false);
    expect((await pull(1, false)) / dry).toBeCloseTo(0.8, 1);
    expect((await pull(1, true)) / dry).toBeCloseTo(0.65, 1);
  });

  it('swings round on the handbrake', async () => {
    const { car, drive } = await flatRig('asphalt', 1);
    drive(10, { throttle: 1 }, () => car.speed * KMH > 50);
    const from = car.heading;
    drive(0.75, { steer: 1, handbrake: true });
    expect(degrees(Math.abs(car.heading - from))).toBeGreaterThan(75);
  });

  it.each([['dry', 0], ['wet', 1]] as const)('holds a power slide without spinning, then straightens (%s)', async (_, wet) => {
    const { car, drive } = await flatRig('asphalt', wet);
    // Full grip is the default and does not power slide. Looser tyres, set with the sliders, still do.
    Object.assign(car.tuning, { grip: 1.3, slideGrip: 0.82, bodyRoll: 0.65 });
    drive(10, { throttle: 1 }, () => car.speed > 15);
    drive(0.35, { steer: 1, handbrake: true });
    drive(0.6, { steer: 0.6, throttle: 1 });
    for (let i = 0; i < 30; i++) {
      drive(0.1, { steer: 0.6, throttle: 1 });
      expect(degrees(Math.abs(car.slipAngle))).toBeGreaterThan(12);
      expect(degrees(Math.abs(car.slipAngle))).toBeLessThan(50);
      expect(car.speed).toBeGreaterThan(9);
    }
    drive(1, { throttle: 1 });
    expect(degrees(Math.abs(car.slipAngle))).toBeLessThan(5);
  });

  it('does not tip over under any steering, at any speed', async () => {
    for (const surface of ['asphalt', 'earth'] as const) for (const target of [8, 16, 28]) {
      const rig = await flatRig(surface);
      rig.drive(8, { throttle: 1 }, () => rig.car.speed > target);
      for (let i = 0; i < 12; i++) {
        rig.drive(0.25, { throttle: 1, steer: i % 2 ? 1 : -1, handbrake: i % 5 === 4 });
        expect(rig.tilt()).toBeLessThan(15);
      }
    }
  });
});

describe('recovery', () => {
  it('rights itself after three seconds on its roof', async () => {
    const rig = await flatRig(), reasons: string[] = [];
    rig.events.on('vehicle:recovered', (e) => reasons.push(e.reason));
    rig.car.body.setTranslation({ x: 0, y: 1.6, z: 0 }, true);
    rig.car.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    rig.drive(2.5, {});
    expect(rig.tilt()).toBeGreaterThan(90);
    rig.drive(3, {});
    expect(reasons).toEqual(['overturned']);
    expect(rig.tilt()).toBeLessThan(2);
  });

  it('returns to dry land after going in the harbour', async () => {
    const { rig, area } = await trackRig(1, -40, 48, 0), reasons: string[] = [];
    rig.events.on('vehicle:recovered', (e) => reasons.push(e.reason));
    rig.drive(6, { throttle: 1 }, () => reasons.length > 0);
    expect(reasons).toEqual(['sunk']);
    const p = rig.car.current.position;
    expect(area.waterSurfaceAt(p.x, p.z)).toBeNull();
  });
});

describe('test track', () => {
  it('has room to drive: no tight kinks, overlaps or obstacles on the road', async () => {
    const { area } = await trackRig(0), track = area.track;
    if (!track) throw new Error('no track');
    for (const p of track.points) {
      expect(Math.abs(p.bend)).toBeLessThan(1 / (track.width / 2 + 2));
      for (const q of track.points) {
        const apart = Math.min(Math.abs(p.s - q.s), track.length - Math.abs(p.s - q.s));
        if (apart > 40 && Math.hypot(p.x - q.x, p.z - q.z) < track.width + 3) throw new Error(`Road overlaps near ${p.x}, ${p.z}`);
      }
    }
    const d = area.data, half = track.width / 2;
    for (const [x, z] of [...(d.trees ?? []), ...(d.lamps ?? [])].map((t) => t.at)) {
      expect(Math.min(...track.points.map((p) => Math.hypot(p.x - x, p.z - z)))).toBeGreaterThan(half + 1);
    }
    for (const b of d.buildings ?? []) for (const p of track.points) {
      const gap = Math.hypot(Math.max(b.min[0] - p.x, 0, p.x - b.max[0]), Math.max(b.min[1] - p.z, 0, p.z - b.max[1]));
      expect(gap).toBeGreaterThan(half + 1);
    }
  });

  it.each([['dry', 0], ['wet', 1]] as const)('can be lapped cleanly by a simple driver (%s)', async (_, wet) => {
    const { rig, area } = await trackRig(wet), track = area.track;
    if (!track) throw new Error('no track');
    let last = track.locate(-36, 41).s, travelled = 0, time = 0, wide = 0;
    while (travelled < track.length && time < 60) {
      rig.drive(DT, autopilot(rig.car, track));
      time += DT;
      const p = rig.car.current.position, at = track.locate(p.x, p.z), moved = at.s - last;
      travelled += moved - track.length * Math.round(moved / track.length);
      last = at.s;
      wide = Math.max(wide, Math.abs(at.offset));
    }
    expect(time).toBeLessThan(42);
    expect(wide).toBeLessThan(track.width / 2);
  });

  it('jumps the ramp and lands on its wheels', async () => {
    const { rig } = await trackRig(0, -24, 45);
    let highest = 0, air = 0;
    rig.drive(5, { throttle: 1 }, () => {
      highest = Math.max(highest, rig.car.current.position.y);
      if (!rig.car.grounded) air += DT;
      expect(rig.tilt()).toBeLessThan(30);
      return rig.car.current.position.x > 60;
    });
    expect(highest).toBeGreaterThan(0.9);
    expect(air).toBeGreaterThan(0.25);
    expect(rig.tilt()).toBeLessThan(5);
    expect(rig.car.wheels.every((w) => w.grounded)).toBe(true);
  });

  it('never drops through the ground in ten minutes of rough driving', async () => {
    const { rig, area } = await trackRig(1), rng = new Rng(31), track = area.track;
    if (!track) throw new Error('no track');
    let controls = { throttle: 1, brake: 0, steer: 0, handbrake: false }, lost = 0;
    rig.events.on('vehicle:recovered', () => lost++);
    for (let i = 0; i < 36000; i++) {
      if (i % 30 === 0) {
        controls = { throttle: rng.next() < 0.75 ? 1 : 0, brake: rng.next() < 0.15 ? 1 : 0, steer: rng.range(-1, 1), handbrake: rng.next() < 0.12 };
      }
      // Half careless laps, half random mashing.
      rig.drive(DT, i % 3600 < 1800 ? { ...autopilot(rig.car, track, 1.6), handbrake: controls.handbrake } : controls);
      const p = rig.car.current.position;
      if (!Number.isFinite(p.x + p.y + p.z) || p.y > 6 || Math.abs(p.x) > 123 || p.z < -93 || p.z > 79) throw new Error(`Lost at ${p.x} ${p.y} ${p.z}, step ${i}`);
      if (area.waterSurfaceAt(p.x, p.z) === null && p.y < -0.6 && p.z < 53) throw new Error(`Fell through at ${p.x} ${p.y} ${p.z}, step ${i}`);
    }
    expect(lost).toBeLessThan(40);
  }, 60000);
});

describe('getting in and out', () => {
  const setup = async () => {
    const { rig, area } = await trackRig(0);
    const player = new PlayerController(rig.physics, { waterSurfaceAt: area.waterSurfaceAt, wetnessAt: () => 0 }, rig.events, { x: -36, y: 0.05, z: 43 });
    rig.physics.step();
    player.step({ x: 0, z: 0, sprint: false, roll: false }, DT);
    return { rig, player, driving: new Driving(rig.physics, player, rig.events) };
  };

  it('offers a car only within reach', async () => {
    const { rig, player, driving } = await setup();
    expect(driving.candidate([rig.car])).toBe(rig.car);
    player.teleport({ x: -36, y: 0.05, z: 47 });
    expect(driving.candidate([rig.car])).toBeNull();
  });

  it('keeps you in at speed, and lets you out beside the car when slow', async () => {
    const { rig, player, driving } = await setup();
    driving.enter(rig.car);
    rig.drive(2, { throttle: 1 });
    expect(driving.leave()).toBe(false);
    rig.drive(3, { handbrake: true });
    expect(driving.leave()).toBe(true);
    const p = player.position, c = rig.car.current.position;
    const gap = Math.hypot(p.x - c.x, p.z - c.z);
    expect(gap).toBeGreaterThan(1);
    expect(gap).toBeLessThan(3.2);
    expect(player.active).toBe(true);
  });
});

describe('tuning file', () => {
  it.each(MODELS.map((m) => m.id))('has a slider in range for every value: %s', (id) => {
    const { tuning } = vehicleSpec(id);
    const sliders = Object.assign({}, ...Object.values(ranges)) as Record<string, [string, number, number, number]>;
    expect(Object.keys(sliders).sort()).toEqual(Object.keys(tuning).sort());
    for (const [key, value] of Object.entries(tuning)) {
      const [, min, max] = sliders[key] as [string, number, number, number];
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
    }
  });
});
