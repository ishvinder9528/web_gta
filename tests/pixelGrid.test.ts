import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/Rng';
import { dot, fitWindow, PPM, RIGHT, snapToSubject, snapToWorld, UP, VIEW } from '../src/render/PixelGrid';

const randomPoint = (rng: Rng) => ({ x: rng.range(-900, 900), y: rng.range(-3, 12), z: rng.range(-900, 900) });

describe('pixel grid', () => {
  it('has an orthonormal camera basis', () => {
    for (const v of [RIGHT, UP, VIEW]) expect(dot(v, v)).toBeCloseTo(1, 9);
    expect(dot(RIGHT, UP)).toBeCloseTo(0, 9);
    expect(dot(RIGHT, VIEW)).toBeCloseTo(0, 9);
    expect(dot(UP, VIEW)).toBeCloseTo(0, 9);
  });

  it('always puts the camera at the same fraction of a texel', () => {
    const rng = new Rng(1);
    const fraction = (v: number): number => v - Math.floor(v);
    for (let i = 0; i < 500; i++) {
      const view = snapToWorld(randomPoint(rng));
      expect(fraction(dot(view.position, RIGHT) * PPM)).toBeCloseTo(0.0137, 6);
      expect(fraction(dot(view.position, UP) * PPM)).toBeCloseTo(0.0211, 6);
    }
  });

  it('returns exactly the offset that snapping removed', () => {
    const rng = new Rng(2);
    for (let i = 0; i < 500; i++) {
      const focus = randomPoint(rng);
      const view = snapToWorld(focus);
      expect(view.texelX + view.remainderX).toBeCloseTo(dot(focus, RIGHT) * PPM, 6);
      expect(view.texelY + view.remainderY).toBeCloseTo(dot(focus, UP) * PPM, 6);
      expect(Math.abs(view.remainderX)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(view.remainderY)).toBeLessThanOrEqual(0.5);
    }
  });

  it('keeps the subject on whole texels, yet shows it at its true sub-texel position', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 500; i++) {
      const focus = randomPoint(rng);
      const subject = { x: focus.x + rng.range(-5, 5), y: focus.y, z: focus.z + rng.range(-5, 5) };
      const view = snapToSubject(focus, subject);
      const inLayer = (dot(subject, RIGHT) - dot(view.position, RIGHT)) * PPM;
      expect(inLayer).toBeCloseTo(Math.round(inLayer), 5);
      const onScreen = inLayer - view.remainderX;
      expect(onScreen).toBeCloseTo((dot(subject, RIGHT) - dot(focus, RIGHT)) * PPM, 5);
    }
  });

  it('shares one depth scale between the world and subject layers', () => {
    const focus = { x: 12.34, y: 1, z: -56.78 };
    const a = snapToWorld(focus), b = snapToSubject(focus, { x: 11, y: 0, z: -55 });
    expect(dot(a.position, VIEW)).toBeCloseTo(dot(b.position, VIEW), 9);
  });

  it('fits 480x270 exactly at 16:9 and never shows more than that', () => {
    expect(fitWindow(1920, 1080)).toEqual({ scale: 4, viewWidth: 480, viewHeight: 270 });
    for (const [w, h] of [[2560, 1080], [1024, 768], [800, 1200]] as const) {
      const fit = fitWindow(w, h);
      expect(fit.viewWidth).toBeLessThanOrEqual(480 + 1e-9);
      expect(fit.viewHeight).toBeLessThanOrEqual(270 + 1e-9);
    }
  });
});
