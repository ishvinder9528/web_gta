import type { EventBus } from '../core/EventBus';
import type { Rng } from '../core/Rng';
import cfg from '../data/traffic.json';
import police from '../data/police.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { createVehicle } from '../vehicles/Boat';
import type { Vehicle, VehicleSurroundings } from '../vehicles/Vehicle';
import { chooseModel, vehicleSpec, type Tuning, type VehicleSpec } from '../vehicles/VehicleData';

/** Vehicles for traffic, waiting far out of sight. `tuningOf` lets them share live tuning with parked ones. */
export function trafficPool(
  physics: PhysicsWorld, surroundings: VehicleSurroundings, events: EventBus, rng: Rng, firstId: number, tuningOf: (spec: VehicleSpec) => Tuning,
): Vehicle[] {
  return waiting(Array.from({ length: cfg.population.pool }, () => chooseModel(rng, () => true)), physics, surroundings, events, firstId, tuningOf);
}

/** Jeeps and boats for the police, waiting in the same place. */
export function patrolPool(physics: PhysicsWorld, surroundings: VehicleSurroundings, events: EventBus, firstId: number, tuningOf: (spec: VehicleSpec) => Tuning): Vehicle[] {
  const { jeepPool, boatPool } = police.units;
  return waiting([...Array<string>(jeepPool).fill('jeep'), ...Array<string>(boatPool).fill('speedboat')].map(vehicleSpec), physics, surroundings, events, firstId, tuningOf);
}

function waiting(
  specs: VehicleSpec[], physics: PhysicsWorld, surroundings: VehicleSurroundings, events: EventBus, firstId: number, tuningOf: (spec: VehicleSpec) => Tuning,
): Vehicle[] {
  return specs.map((spec, i) => {
    const id = firstId + i;
    const vehicle = createVehicle(physics, spec, tuningOf(spec), surroundings, events, { x: 5000 + id * 12, y: 0, z: 5000 }, 0, id);
    vehicle.wake(false);
    return vehicle;
  });
}
