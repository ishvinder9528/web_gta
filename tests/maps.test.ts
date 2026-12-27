import { describe, expect, it } from 'vitest';
import { hexToRgb } from '../src/core/math';
import { MARK_COLORS, SAFE_COLORS } from '../src/missions/MarkColors';
import { FORWARD, RIGHT } from '../src/render/PixelGrid';
import { fitLabel, type Box } from '../src/ui/MapView';
import { hold, onMini } from '../src/ui/MiniMap';

describe('The small map', () => {
  it('turns with the view: right on the screen is right on the map, and away is up', () => {
    const right = onMini(RIGHT.x * 10, RIGHT.z * 10, 2), away = onMini(FORWARD.x * 10, FORWARD.z * 10, 2);
    expect([right.x, right.y].map((v) => Math.round(v))).toEqual([20, 0]);
    expect([away.x, away.y].map((v) => Math.round(v))).toEqual([0, -20]);
  });
  it('keeps far marks at the edge, in the right direction', () => {
    const near = hold({ x: 30, y: -20 }, 100, 60), far = hold({ x: 400, y: -200 }, 100, 60);
    expect(near).toEqual({ x: 30, y: -20, held: false });
    expect(far.held).toBe(true);
    expect(Math.abs(far.x)).toBeLessThanOrEqual(100);
    expect(far.x / far.y).toBeCloseTo(-2, 6);
  });
});

describe('Names on the large map', () => {
  const page: Box = { x: 0, y: 0, w: 400, h: 300 };
  it('go to the first side with room, and are left out when there is none', () => {
    expect(fitLabel(100, 100, 80, 14, 10, [], page)).toMatchObject({ x: 110 });
    expect(fitLabel(100, 100, 80, 14, 10, [{ x: 115, y: 90, w: 50, h: 20 }], page)).toMatchObject({ x: 10 });
    expect(fitLabel(390, 100, 80, 14, 10, [], page)).toMatchObject({ x: 300 });
    expect(fitLabel(100, 100, 80, 14, 10, [page], page)).toBeNull();
  });
});

describe('Marks for colour-blind eyes', () => {
  /** Machado and others (2009), full strength, on linear light. */
  const EYES = {
    protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  };
  const lab = (rgb: number[]): number[] => {
    const [r = 0, g = 0, b = 0] = rgb, f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const seen = (hex: string, eye: number[][]): number[] => {
    const linear = hexToRgb(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return lab(eye.map((row) => Math.min(1, Math.max(0, row.reduce((sum, k, i) => sum + k * (linear[i] as number), 0)))));
  };
  /** Kinds that are on the map together in free play. */
  const TOGETHER = ['story', 'shop', 'house', 'race', 'fare'] as const;
  const closest = (colors: typeof MARK_COLORS, eye: number[][]): number => Math.min(...TOGETHER.flatMap((a, i) => TOGETHER.slice(i + 1).map((b) => {
    const p = seen(colors[a], eye), q = seen(colors[b], eye);
    return Math.hypot(...p.map((v, k) => v - (q[k] as number)));
  })));

  it('stay well apart, and further than the usual ones', () => {
    for (const eye of Object.values(EYES)) {
      expect(closest(SAFE_COLORS, eye)).toBeGreaterThan(20);
      expect(closest(SAFE_COLORS, eye)).toBeGreaterThan(closest(MARK_COLORS, eye));
    }
  });
});
