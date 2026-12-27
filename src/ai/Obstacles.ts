import type { Vec3 } from '../core/math';
import { rotate, type Vehicle } from '../vehicles/Vehicle';

/** Round footprint of something that takes up room. Long vehicles are a row of these. */
export interface Disc {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  /** What it belongs to, so nobody avoids themselves. */
  owner: object;
  kind: 'traffic' | 'vehicle' | 'person' | 'player';
}

export function addVehicle(out: Disc[], v: Vehicle, kind: Disc['kind']): void {
  const { width, length } = v.spec.size, r = width / 2, n = Math.max(2, Math.ceil(length / width)), p = v.current.position;
  const f = rotate(v.current.rotation, { x: 0, y: 0, z: 1 }), reach = length / 2 - r;
  for (let i = 0; i < n; i++) {
    const k = reach * ((2 * i) / (n - 1) - 1);
    out.push({ x: p.x + f.x * k, y: p.y, z: p.z + f.z * k, vx: v.velocity.x, vz: v.velocity.z, r, owner: v, kind });
  }
}

export function addPerson(out: Disc[], owner: object, p: Vec3, vx: number, vz: number, r = 0.3, kind: Disc['kind'] = 'person'): void {
  out.push({ x: p.x, y: p.y, z: p.z, vx, vz, r, owner, kind });
}
