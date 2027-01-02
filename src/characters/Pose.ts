import type { Vec3 } from '../core/math';

/** How a figure is standing, in radians and metres. Index 0 is its left, 1 its right. */
export interface Pose {
  /** Forward swing of each hip and shoulder, and the bend that follows it. */
  hips: [number, number];
  knees: [number, number];
  arms: [number, number];
  elbows: [number, number];
  armSpread: number;
  /** Lowers the hips by bending both legs. */
  sink: number;
  lean: number;
  /** Swing of anything loose at the back, such as a braid. */
  braid: number;
}

export const REST: Pose = { hips: [0, 0], knees: [0, 0], arms: [0.05, 0.05], elbows: [0.2, 0.2], armSpread: 0.07, sink: 0, lean: 0, braid: 0 };

/** Height of the hips, and the height that bodies are drawn for. What is above moves up with the hips. */
const HIP = 0.7, DRAWN = 0.62;
const THIGH = 0.33, SHIN = 0.31;

/** Joints of a posed figure standing at the origin, facing +z. */
export class Skeleton {
  private readonly s: number;
  private readonly c: number;

  constructor(readonly pose: Pose) {
    this.s = Math.sin(pose.lean);
    this.c = Math.cos(pose.lean);
  }

  /** A point above the hips, which tips forward with the lean. */
  up(x: number, y: number, z: number): Vec3 {
    const h = y - DRAWN;
    return { x, y: HIP - this.pose.sink + h * this.c - z * this.s, z: h * this.s + z * this.c };
  }

  leg(i: 0 | 1): { hip: Vec3; knee: Vec3; foot: Vec3 } {
    const a = this.pose.hips[i], k = a - this.pose.knees[i];
    const hip = { x: (i === 0 ? 1 : -1) * 0.1, y: HIP - this.pose.sink, z: 0 };
    const knee = { x: hip.x, y: hip.y - THIGH * Math.cos(a), z: THIGH * Math.sin(a) };
    return { hip, knee, foot: { x: hip.x, y: knee.y - SHIN * Math.cos(k), z: knee.z + SHIN * Math.sin(k) } };
  }

  arm(i: 0 | 1, width = 0.235): { shoulder: Vec3; elbow: Vec3; hand: Vec3 } {
    const side = i === 0 ? 1 : -1, spread = this.pose.armSpread;
    const a = this.pose.arms[i] + this.pose.lean * 0.4, e = a + this.pose.elbows[i];
    const shoulder = this.up(side * width, 1.1, 0);
    const elbow = { x: shoulder.x + side * spread, y: shoulder.y - 0.2 * Math.cos(a), z: shoulder.z + 0.2 * Math.sin(a) };
    return { shoulder, elbow, hand: { x: elbow.x + side * spread * 0.3, y: elbow.y - 0.2 * Math.cos(e), z: elbow.z + 0.2 * Math.sin(e) } };
  }
}

/** One moment of a walk or run, `t` from 0 to 1, and how far it lifts the body. */
export function stride(t: number, swing: number, bend: number, armSwing: number, elbow: number, lean: number): { pose: Pose; rise: number } {
  const a = t * Math.PI * 2, left = Math.sin(a), right = -left;
  return {
    pose: {
      ...REST,
      hips: [left * swing + lean * 0.3, right * swing + lean * 0.3],
      knees: [bend * Math.max(0, Math.cos(a)) + 0.08, bend * Math.max(0, -Math.cos(a)) + 0.08],
      arms: [right * armSwing, left * armSwing],
      elbows: [elbow, elbow],
      lean, braid: Math.sin(a) * 0.8,
      sink: 0.05 * Math.abs(left) * (swing / 0.6),
    },
    rise: 0.03 * Math.abs(Math.cos(a)) * (swing / 0.6),
  };
}
