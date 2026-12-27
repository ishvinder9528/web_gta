import type { FxLayer } from '../render/Fx';
import { rotate, type Vehicle } from './Vehicle';

const SMOKE = '#d6dcd8', DUST = '#a99a78', MUD = '#6f7a58', SPRAY = '#cfeee6', MIST = '#a9d2cc';

/** Smoke, dust and spray from the wheels, and the wake of a boat. */
export class VehicleFx {
  private debt = 0;

  constructor(private readonly fx: FxLayer) {}

  private wake(boat: Vehicle, speed: number): void {
    const { position: p, rotation: q } = boat.current, { length, width } = boat.spec.size, afloat = p.y + 0.5;
    for (const side of [1, -1]) {
      const stern = rotate(q, { x: side * width * 0.3, y: 0, z: -length * 0.48 }), bow = rotate(q, { x: side * width * 0.32, y: 0, z: length * 0.2 });
      // Flecks of foam lie flat behind the stern, and spray leaves the bow at speed.
      this.fx.burst({ x: p.x + stern.x, y: afloat, z: p.z + stern.z }, 5, SPRAY, 0.9 + speed * 0.05, 0.3, 2.4, 0.7);
      if (speed > 7) this.fx.burst({ x: p.x + bow.x, y: afloat, z: p.z + bow.z }, 3, SPRAY, 1.6 + speed * 0.06, 2.4, 1.7);
    }
  }

  step(vehicle: Vehicle, wetness: number, dt: number): void {
    const speed = vehicle.speed;
    if (speed < 2) return;
    // Emission is paid for by time, so it looks the same whatever the step rate.
    this.debt += dt * 22;
    if (this.debt < 1) return;
    this.debt -= 1;
    if (vehicle.wheels.length === 0) {
      this.wake(vehicle, speed);
      return;
    }
    const v = vehicle.velocity;
    const trail = { x: v.x * 0.18, y: 0, z: v.z * 0.18 };
    for (const w of vehicle.wheels) {
      if (!w.grounded) continue;
      if (w.puddle) {
        if (speed > 4) this.fx.burst(w.contact, Math.min(6, Math.ceil(speed / 4)), SPRAY, 1 + speed * 0.12, 1.6 + speed * 0.11, 1.8);
      } else if (w.surface === 'earth') {
        const loose = w.slide > 0.2 || (!w.front && speed > 9);
        if (loose) this.fx.puff(w.contact, trail, wetness > 0.5 ? MUD : DUST, 7, 0.55);
      } else if (w.slide > 0.35 && !w.front) {
        this.fx.puff(w.contact, trail, SMOKE, 9 + w.slide * 5, 0.8);
      } else if (wetness > 0.4 && !w.front && speed > 13) {
        this.fx.puff(w.contact, trail, MIST, 5, 0.32);
      }
    }
  }
}
