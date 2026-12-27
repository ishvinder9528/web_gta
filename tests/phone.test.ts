import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/render/CameraRig';
import { dot, RIGHT, UP } from '../src/render/PixelGrid';
import { sector } from '../src/ui/ToolWheel';

describe('the view on a phone', () => {
  /** How far from the middle of the picture a car at full speed ends up, in metres of picture. */
  const drift = (heading: number, room: CameraRig['room']): { x: number; y: number } => {
    const rig = new CameraRig({ x: 0, y: 0, z: 0 }), at = { x: 0, y: 0, z: 0 }, v = { x: Math.sin(heading) * 28, y: 0, z: Math.cos(heading) * 28 };
    rig.room = room;
    for (let i = 0; i < 300; i++) {
      at.x += v.x / 60;
      at.z += v.z / 60;
      rig.update(at, v, 1 / 60, null, true);
    }
    const d = { x: at.x - rig.focus.x, y: 0, z: at.z - rig.focus.z };
    return { x: Math.abs(dot(d, RIGHT)), y: Math.abs(dot(d, UP)) };
  };
  const headings = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

  it('keeps the car in the clear part of the picture whichever way it goes', () => {
    for (const h of headings) {
      const { x, y } = drift(h, { x: 7, y: 3 });
      expect(x).toBeLessThan(7.6);
      expect(y).toBeLessThan(3.5);
    }
  });

  it('leads as far as ever on a computer', () => {
    expect(Math.max(...headings.map((h) => drift(h, null).x))).toBeGreaterThan(12);
  });
});

describe('the tool wheel', () => {
  it('has bare hands at the top and the belt clockwise after it', () => {
    for (let i = 0; i < 7; i++) {
      const turn = (i / 7) * Math.PI * 2;
      expect(sector(Math.sin(turn) * 84, -Math.cos(turn) * 84, 7)).toBe(i);
    }
    expect(sector(-5, -84, 7)).toBe(0);
  });

  it('points at nothing in the middle and far outside', () => {
    expect(sector(10, 10, 7)).toBeNull();
    expect(sector(0, 200, 7)).toBeNull();
  });
});
