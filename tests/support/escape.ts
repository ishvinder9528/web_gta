import { expect } from 'vitest';
import { spot, type Lane } from '../../src/ai/LaneGraph';
import { addPerson, addVehicle, type Disc } from '../../src/ai/Obstacles';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { PatrolCar } from '../../src/police/PatrolCar';
import { raise, wantedAt } from './wanted';

/**
 * Zoya drives off, turning at random, with traffic on the roads and nobody helping her. Whoever is at the
 * wheel here is a plain driver who takes no notice of the police, so a player should do better.
 */
async function getAway(tier: number, seed: number): Promise<{ seconds: number; fate: string | null; worst: number }> {
  const live = await wantedAt(-300, -137, 0, { busy: true, seed, parked: [{ model: 'coupe', x: -300, z: -130.6, heading: Math.PI / 2 }] });
  const first = live.vehicles[0]!, { police, traffic } = live.life, lanes = traffic.graph;
  live.driving.enter(first);
  raise(live, tier);
  const fresh = (v: Vehicle): PatrolCar => new PatrolCar(v, lanes, live.town.streets!.map, live.physics), discs: Disc[] = [];
  let car: Vehicle | null = first, driver = fresh(first);
  let goal: { x: number; z: number } | null = null, n = seed, worst = 0;
  live.run(240, () => {
    worst = Math.max(worst, police.heat.tier);
    if (police.heat.value === 0 || live.zoya.fate !== null) return true;
    if (car && (live.damage.of(car).stage === 'burning' || live.driving.vehicle !== car)) {
      if (live.driving.vehicle) live.driving.eject();
      car = null;
    }
    const p = live.here;
    if (!car) {
      // On foot: away from the fire, and into the nearest thing on wheels.
      const free = live.vehicles.filter((v) => v.spec.wheels && v.speed < 3 && live.damage.of(v).stage === 'sound' && Math.hypot(v.current.position.x - p.x, v.current.position.z - p.z) < 80);
      const away = (v: Vehicle): number => Math.hypot(v.current.position.x - p.x, v.current.position.z - p.z), next = free.sort((a, b) => away(a) - away(b))[0];
      if (next && live.driving.candidate(live.vehicles) === next) {
        live.driving.enter(next);
        car = next;
        driver = fresh(next);
        return false;
      }
      const dx = (next?.current.position.x ?? p.x + 1) - p.x, dz = (next?.current.position.z ?? p.z) - p.z, d = Math.hypot(dx, dz) || 1;
      live.intent = { x: dx / d, z: dz / d, sprint: true, roll: police.hold > 0.4 };
      return false;
    }
    if (!goal || Math.hypot(goal.x - p.x, goal.z - p.z) < 25) {
      // Somewhere far off, away from where she was last seen.
      const open = lanes.lanes.filter((l: Lane) => !l.rule.narrow && !lanes.closed.has(l.edge));
      let safest = -Infinity;
      for (let i = 0; i < 40; i++) {
        const l = open[(n = (n * 7919 + 13) % 104729) % open.length]!, at = l.path.at(l.path.length / 2, spot());
        const far = Math.hypot(at.x - p.x, at.z - p.z), chasers = police.units.filter((u) => u.job === 'chase' || u.job === 'block').map((u) => u.vehicle.current.position);
        // Away from every jeep in the chase, the way anyone would run.
        const ahead = chasers.reduce((sum, c) => sum + ((at.x - p.x) * (p.x - c.x) + (at.z - p.z) * (p.z - c.z)) / (far * (Math.hypot(p.x - c.x, p.z - c.z) || 1)), 0);
        const score = ahead + Math.min(1, far / 200);
        if (far > 100 && score > safest) [goal, safest] = [{ x: at.x, z: at.z }, score];
      }
    }
    discs.length = 0;
    for (const v of live.vehicles) if (v !== car && Math.hypot(v.current.position.x - p.x, v.current.position.z - p.z) < 60) addVehicle(discs, v, 'traffic');
    for (const q of live.walkers) addPerson(discs, q, q, q.vx, q.vz, 0.35, 'person');
    driver.drive({ x: goal!.x, z: goal!.z, vx: 0, vz: 0, hold: 2, top: 24, quarry: null, ram: false }, discs, 1 / 60);
    live.controls = driver.controls;
    return false;
  });
  return { seconds: live.time, fate: live.zoya.fate, worst };
}

/** Three tries from a tier. Being caught now and then is fair, never getting away is not, and neither is a stalemate. */
export async function canGetAway(tier: number): Promise<void> {
  let free = 0;
  for (const seed of [3, 8, 21]) {
    const { seconds, fate } = await getAway(tier, seed);
    expect(seconds).toBeLessThan(239);
    if (fate === null) free++;
  }
  expect(free).toBeGreaterThan(0);
}
