import type { Vec3 } from '../core/math';

export interface Cloud extends Vec3 {
  radius: number;
  left: number;
  age: number;
}

/** Clouds nobody can see through. */
export class Smoke {
  readonly clouds: Cloud[] = [];

  add(at: Vec3, radius: number, seconds: number): void {
    this.clouds.push({ x: at.x, y: at.y, z: at.z, radius, left: seconds, age: 0 });
  }

  step(dt: number): void {
    for (const c of this.clouds) {
      c.left -= dt;
      c.age += dt;
    }
    while (this.clouds[0] && this.clouds[0].left <= 0) this.clouds.shift();
  }

  /** How far it reaches now: it takes a moment to billow out, and thins at the end. */
  static size(c: Cloud): number {
    return c.radius * Math.min(1, 0.35 + c.age * 1.1, 0.4 + c.left * 0.6);
  }

  /** Whether a line of sight passes through a cloud. */
  hides(from: Vec3, to: Vec3): boolean {
    const dx = to.x - from.x, dz = to.z - from.z, d2 = dx * dx + dz * dz || 1;
    return this.clouds.some((c) => {
      const t = Math.max(0, Math.min(1, ((c.x - from.x) * dx + (c.z - from.z) * dz) / d2));
      return Math.abs(c.y - to.y) < 4 && Math.hypot(from.x + dx * t - c.x, from.z + dz * t - c.z) < Smoke.size(c) * 0.85;
    });
  }
}
