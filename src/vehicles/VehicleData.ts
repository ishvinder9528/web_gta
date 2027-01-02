import type { Rng } from '../core/Rng';
import { CITY } from '../data/city';
import data from '../data/vehicles.json';
import type { Surface } from '../render/shaders/common';

export type ModelId = keyof typeof data.models;
export type Tuning = typeof data.base;
export type TuningKey = keyof Tuning;

export interface WheelLayout {
  radius: number;
  width: number;
  /** Distance between the wheels of an axle. 0 means one wheel in the middle. */
  trackFront: number;
  trackRear: number;
  front: number;
  rear: number;
}

export interface VehicleSpec {
  id: ModelId;
  name: string;
  /** How common it is. 0 is never chosen at random: boats, and jeeps, which are the police's. */
  weight: number;
  /** Sudden speed change, in m/s, that takes it from new to wrecked. */
  strength: number;
  colors: string[];
  size: { length: number; width: number; height: number };
  /** Solid parts: width, height, length, bottom, and middle along the vehicle. */
  boxes: [number, number, number, number, number][];
  /** Null for boats. */
  wheels: WheelLayout | null;
  /** Where the driver can be seen sitting, on open vehicles. */
  seat: [number, number, number] | null;
  /** The shared values with this model's own on top. */
  tuning: Tuning;
}

export const COMMON = data.common;
export const DAMAGE = data.damage;
export const BASE_TUNING: Tuning = data.base;

type RawSpec = Omit<VehicleSpec, 'id' | 'tuning'> & { tuning: Partial<Tuning> };
const specs = new Map<string, VehicleSpec>(Object.entries(data.models as unknown as Record<ModelId, RawSpec>).map(
  ([id, raw]) => [id, { ...raw, id: id as ModelId, tuning: { ...data.base, ...raw.tuning } }],
));
export const MODELS: readonly VehicleSpec[] = [...specs.values()];

export function vehicleSpec(id: string): VehicleSpec {
  const spec = specs.get(id);
  if (!spec) throw new Error(`Unknown vehicle "${id}"`);
  return spec;
}

/** Whether a model fits a parking bay with room to open a door. */
export const fitsBay = ({ size }: VehicleSpec, [width, length]: readonly [number, number]): boolean =>
  size.width + 0.8 <= width && size.length + 0.25 <= length;

/** Random model, rarer ones less often. */
export function chooseModel(rng: Rng, allowed: (spec: VehicleSpec) => boolean): VehicleSpec {
  const often = (m: VehicleSpec): number => CITY.look?.traffic[m.id] ?? m.weight, list = MODELS.filter((m) => often(m) > 0 && allowed(m));
  let left = rng.next() * list.reduce((sum, m) => sum + often(m), 0);
  const found = list.find((m) => (left -= often(m)) < 0) ?? list[list.length - 1];
  if (!found) throw new Error('No vehicle model fits');
  return found;
}

export function surfaceFeel(surface: Surface): { grip: number; drag: number } {
  const table: Partial<Record<Surface, { grip: number; drag: number }>> = data.surfaces;
  return table[surface] ?? data.surfaces.earth;
}
