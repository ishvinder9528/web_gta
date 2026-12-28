import { describe, expect, it } from 'vitest';
import { Stamina } from '../src/characters/Stamina';
import { EventBus } from '../src/core/EventBus';
import { FixedLoop } from '../src/core/FixedLoop';
import { Input } from '../src/core/Input';
import { damp, hexToRgb, wrapAngle } from '../src/core/math';
import { Rng } from '../src/core/Rng';
import { CameraRig } from '../src/render/CameraRig';
import { Wetness } from '../src/world/Wetness';

describe('FixedLoop', () => {
  it('runs the same number of steps whatever the frame rate', () => {
    for (const fps of [30, 60, 75, 144, 240]) {
      const loop = new FixedLoop(60);
      let steps = 0;
      for (let i = 0; i < fps * 10; i++) loop.advance(1 / fps, () => steps++);
      expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
    }
  });

  it('caps catch-up after a stall and keeps alpha in range', () => {
    const loop = new FixedLoop(60, 5);
    let steps = 0;
    const alpha = loop.advance(4, () => steps++);
    expect(steps).toBe(5);
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
  });
});

describe('Rng', () => {
  it('repeats for a seed and stays in range', () => {
    const a = new Rng(5), b = new Rng(5);
    for (let i = 0; i < 1000; i++) {
      const v = a.next();
      expect(v).toBe(b.next());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('EventBus', () => {
  it('delivers until unsubscribed', () => {
    const bus = new EventBus<{ ping: number }>();
    const got: number[] = [];
    const off = bus.on('ping', (n) => got.push(n));
    bus.emit('ping', 1);
    off();
    bus.emit('ping', 2);
    expect(got).toEqual([1]);
  });
});

describe('math', () => {
  it('damps the same distance in one step or many', () => {
    let v = 0;
    for (let i = 0; i < 10; i++) v = damp(v, 10, 5, 0.01);
    expect(v).toBeCloseTo(damp(0, 10, 5, 0.1), 9);
  });
  it('wraps angles and parses colours', () => {
    expect(wrapAngle(Math.PI * 3.5)).toBeCloseTo(-Math.PI / 2, 9);
    expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0]);
    expect(() => hexToRgb('red')).toThrow();
  });
});

describe('Stamina', () => {
  const tuning = { max: 100, sprintDrain: 50, regen: 20, regenDelay: 0.5, recoverAt: 25 };
  it('locks out after emptying, until it recovers', () => {
    const s = new Stamina(tuning);
    for (let i = 0; i < 21; i++) s.drain(0.1);
    expect(s.exhausted).toBe(true);
    expect(s.canSprint()).toBe(false);
    expect(s.spend(1)).toBe(false);
    for (let i = 0; i < 40; i++) s.recover(0.05);
    expect(s.canSprint()).toBe(true);
  });
  it('refuses a cost it cannot pay without charging for it', () => {
    const s = new Stamina(tuning);
    s.spend(90);
    expect(s.spend(18)).toBe(false);
    expect(s.value).toBe(10);
  });
});

describe('Input', () => {
  const pad = (axes: number[], down: number[] = []): Gamepad =>
    ({ connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i) })) }) as unknown as Gamepad;

  it('applies a radial dead zone and full range on the stick', () => {
    const input = new Input();
    input.pollGamepad([pad([0.15, 0.1])]);
    expect(input.move()).toEqual({ x: 0, y: 0 });
    input.pollGamepad([pad([0, -1])]);
    expect(input.move().y).toBeCloseTo(1, 6);
  });
  it('reports one press per button press, and follows a rebind', () => {
    const input = new Input();
    input.pollGamepad([pad([0, 0], [0])]);
    input.pollGamepad([pad([0, 0], [0])]);
    expect(input.consume('roll')).toBe(true);
    expect(input.consume('roll')).toBe(false);
    input.rebind('roll', { pad: [3] });
    input.pollGamepad([pad([0, 0], [3])]);
    expect(input.consume('roll')).toBe(true);
  });
});

describe('changing direction with both keys down', () => {
  it('follows the newest key, for walking and for steering', () => {
    const input = new Input(), target = new EventTarget();
    input.attach(target as unknown as Window, new EventTarget() as unknown as Element);
    const key = (type: string, code: string): void => {
      target.dispatchEvent(Object.assign(new Event(type), { code, repeat: false, metaKey: false, ctrlKey: false }));
    };
    key('keydown', 'KeyD');
    expect([input.move().x, input.steer()]).toEqual([1, 1]);
    key('keydown', 'KeyA');
    expect([input.move().x, input.steer()]).toEqual([-1, -1]);
    key('keyup', 'KeyA');
    expect([input.move().x, input.steer()]).toEqual([1, 1]);
    key('keyup', 'KeyD');
    expect([input.move().x, input.steer()]).toEqual([0, 0]);
  });

  it('follows the newest arrow on the screen', () => {
    const input = new Input(), { touch } = input;
    touch.hold('steerRight', true);
    expect(input.steer()).toBe(1);
    touch.hold('steerLeft', true);
    expect(input.steer()).toBe(-1);
    touch.hold('steerLeft', false);
    expect(input.steer()).toBe(1);
    touch.hold('steerRight', false);
    expect(input.steer()).toBe(0);
  });
});

describe('the mouse', () => {
  it('fires only over the game, and turns the wheel into single notches', () => {
    const input = new Input(), target = new EventTarget(), view = new EventTarget();
    input.attach(target as unknown as Window, view as unknown as Element);
    const send = (type: string, over: unknown, more: object = {}): void => {
      const e = new Event(type);
      Object.defineProperty(e, 'target', { value: over });
      target.dispatchEvent(Object.assign(e, { button: 0, clientX: 40, clientY: 30, ctrlKey: false, ...more }));
    };
    send('mousedown', 'a panel');
    expect([input.held('attack'), input.consume('attack')]).toEqual([false, false]);
    send('mousedown', view);
    expect([input.held('attack'), input.consume('attack'), input.consume('attack')]).toEqual([true, true, false]);
    expect(input.pointer).toEqual({ x: 40, y: 30 });
    send('mouseup', 'a panel');
    expect(input.held('attack')).toBe(false);
    send('wheel', view, { deltaY: 240 });
    expect([input.scroll(), input.scroll()]).toEqual([1, 0]);
  });
});

describe('CameraRig', () => {
  const run = (vx: number, seconds: number, fps: number): CameraRig => {
    const rig = new CameraRig({ x: 0, y: 0, z: 0 });
    for (let i = 1; i <= seconds * fps; i++) rig.update({ x: (vx * i) / fps, y: 0, z: 0 }, { x: vx, y: 0, z: 0 }, 1 / fps, null, true);
    return rig;
  };
  it('leads a fast subject and zooms out by exactly a quarter at most', () => {
    const rig = run(26, 6, 60);
    expect(rig.focus.x).toBeGreaterThan(26 * 6 + 2);
    expect(rig.zoom).toBeGreaterThan(1.24);
    expect(rig.zoom).toBeLessThanOrEqual(1.25);
  });
  it('does not zoom at walking pace', () => {
    expect(run(3.3, 4, 60).zoom).toBe(1);
  });
});

describe('Wetness', () => {
  it('has sensible puddle cover that grows with rain, and none when dry', () => {
    const w = new Wetness(7204);
    const cover = (level: number): number => {
      w.level = level;
      let n = 0;
      for (let i = 0; i < 96; i++) for (let j = 0; j < 96; j++) if (w.isPuddle(i / 2, j / 2)) n++;
      return n / (96 * 96);
    };
    expect(cover(0)).toBe(0);
    expect(cover(1)).toBeGreaterThan(cover(0.5));
    expect(cover(1)).toBeGreaterThan(0.06);
    expect(cover(1)).toBeLessThan(0.3);
  });
  it('tiles without a seam', () => {
    const w = new Wetness(3);
    expect(w.isPuddle(1.5, -3)).toBe(w.isPuddle(1.5 + w.span, -3 - w.span));
  });
});
