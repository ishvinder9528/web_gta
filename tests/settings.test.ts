import { describe, expect, it } from 'vitest';
import { assign, clash, keyName, readBindings, REBINDABLE, standardBindings } from '../src/core/Bindings';
import { Input } from '../src/core/Input';
import { Pace, type Verdict } from '../src/core/Pace';
import type { Shelf } from '../src/save/Save';
import { readSettings, Settings, standardSettings } from '../src/save/Settings';

const shelf = (start: Record<string, string> = {}): Shelf & { kept: Record<string, string> } => {
  const kept = { ...start };
  return { kept, getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
};
const KEY = 'monsoon-mile.settings';

describe('Settings', () => {
  it('come back as they were left', () => {
    const s = shelf(), first = new Settings(s);
    first.change((d) => { d.volume.radio = 0.25; d.text = 'largest'; d.shake = false; d.safeColors = true; d.station = 3; assign(d.bindings, 'enter', { key: 'KeyG' }); });
    const second = new Settings(s).data;
    expect(second).toEqual(first.data);
    expect(second.bindings.enter.keys[0]).toBe('KeyG');
  });
  it('replace only what cannot be used', () => {
    const base = standardSettings();
    const read = readSettings({ version: 1, master: 7, volume: { radio: 0.1, sirens: 'loud' }, shake: 'no', flashes: false, text: 'constructor', station: -2, bindings: { roll: { keys: ['Escape'], pad: [99] }, enter: { keys: ['KeyG'], pad: [3] } } });
    expect(read.master).toBe(base.master);
    expect(read.volume).toEqual({ ...base.volume, radio: 0.1 });
    expect([read.shake, read.flashes, read.text, read.station]).toEqual([true, false, 'normal', base.station]);
    expect(read.bindings.roll).toEqual(base.bindings.roll);
    expect(read.bindings.enter.keys).toEqual(['KeyG']);
  });
  it('start standard when the file is broken, or storage is refused', () => {
    expect(new Settings(shelf({ [KEY]: '{oops' })).data).toEqual(standardSettings());
    const refuses = (): never => { throw new Error('denied'); };
    const s = new Settings({ getItem: refuses, setItem: refuses, removeItem: refuses });
    s.change((d) => { d.shake = false; });
    expect(s.data.shake).toBe(false);
  });
  it('tell whoever is watching, at once and on every change', () => {
    const s = new Settings(null), heard: number[] = [];
    s.watch((d) => heard.push(d.master));
    s.change((d) => { d.master = 0.5; });
    expect(heard).toEqual([standardSettings().master, 0.5]);
  });
});

describe('Settings of the first version', () => {
  it('keep a light picture that was asked for, and leave the rest to the game', () => {
    expect(readSettings({ version: 1, light: true, shake: false })).toMatchObject({ version: 2, graphics: 'light', shake: false });
    expect(readSettings({ version: 1, light: false }).graphics).toBe('auto');
    expect(readSettings({ version: 2, graphics: 'splendid' }).graphics).toBe('auto');
  });
});

describe('Turning the graphics down by itself', () => {
  const play = (pace: Pace, seconds: number, frame: number): Verdict[] => Array.from({ length: Math.round(seconds / frame) }, () => pace.frame(frame)).filter((v) => v !== null);

  it('leaves a computer alone that keeps up, hiccups and all', () => {
    const pace = new Pace();
    expect(play(pace, 30, 1 / 60)).toEqual([]);
    expect([pace.frame(3), pace.frame(0.2), ...play(pace, 10, 1 / 60)].filter((v) => v !== null)).toEqual([]);
  });
  it('turns them down once when frames come slowly, and keeps that if it helps', () => {
    const pace = new Pace();
    expect(play(pace, 8, 1 / 30)).toEqual(['light']);
    expect(play(pace, 60, 1 / 45)).toEqual([]);
  });
  it('gives the picture back when it was not the graphics', () => {
    const pace = new Pace();
    expect([...play(pace, 8, 1 / 30), ...play(pace, 30, 1 / 30)]).toEqual(['light', 'full']);
  });
});

describe('Bindings', () => {
  it('start with no two things on one key that could be wanted at once', () => {
    const b = standardBindings();
    for (const x of REBINDABLE) for (const y of REBINDABLE) if (clash(x, y)) {
      expect(b[x].keys.filter((k) => b[y].keys.includes(k)), `${x} and ${y}`).toEqual([]);
      expect(b[x].pad.filter((k) => b[y].pad.includes(k)), `${x} and ${y}`).toEqual([]);
    }
  });
  it('swap when a key is taken, and share between walking and driving', () => {
    const b = standardBindings();
    expect(assign(b, 'reload', { key: 'KeyF' })).toEqual(['interact']);
    expect([b.reload.keys, b.interact.keys]).toEqual([['KeyF'], ['KeyR']]);
    expect(assign(b, 'horn', { key: 'Digit1' })).toEqual([]);
    expect(b.tool1.keys).toEqual(['Digit1']);
    // Getting in and out counts in both places, so it takes the horn's key and the tool's alike.
    expect(assign(b, 'enter', { key: 'Digit1' })?.sort()).toEqual(['horn', 'tool1']);
    expect([b.horn.keys, b.tool1.keys]).toEqual([['KeyE'], ['KeyE']]);
  });
  it('never leave anything without a key, whatever is pressed', () => {
    const b = standardBindings(), keys = ['KeyW', 'KeyF', 'Space', 'ShiftLeft', 'KeyX', 'KeyM', 'Digit3', 'Mouse0', 'ArrowUp'];
    REBINDABLE.forEach((action, i) => {
      assign(b, action, { key: keys[(i * 5) % keys.length] as string });
      assign(b, action, { button: (i * 7) % 9 });
    });
    const had = standardBindings();
    for (const action of REBINDABLE) {
      expect(b[action].keys.length, action).toBeGreaterThan(0);
      if (had[action].pad.length > 0) expect(b[action].pad.length, action).toBeGreaterThan(0);
    }
    expect(readBindings(JSON.parse(JSON.stringify(b)))).toEqual({ ...had, ...b });
  });
  it('refuse the ways out, and a swap that would give nothing back', () => {
    const b = standardBindings(), before = structuredClone(b);
    expect(assign(b, 'roll', { key: 'Escape' })).toBeNull();
    expect(assign(b, 'roll', { button: 9 })).toBeNull();
    expect(assign(b, 'tool1', { button: 2 })).toBeNull();
    expect(b).toEqual(before);
  });
  it('are named the way a keyboard and a gamepad name them', () => {
    expect(['KeyQ', 'Digit4', 'ShiftLeft', 'Mouse0', 'Numpad7', 'F5'].map(keyName)).toEqual(['Q', '4', 'Shift', 'Click', 'Num 7', 'F5']);
  });
});

describe('Asking for a key', () => {
  const setUp = () => {
    const input = new Input(), target = new EventTarget(), view = new EventTarget();
    input.attach(target as unknown as Window, view as unknown as Element);
    const send = (type: string, more: object): void => { target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { repeat: false, metaKey: false, ctrlKey: false, ...more })); };
    return { input, send };
  };
  const pad = (down: number[], axes = [0, 0]): Gamepad => ({ connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) }) as unknown as Gamepad;

  it('hands over the press and does nothing else with it', () => {
    const { input, send } = setUp(), got: unknown[] = [];
    input.listen((p) => got.push(p));
    send('keydown', { code: 'Space' });
    expect(got).toEqual([{ key: 'Space' }]);
    expect([input.consume('roll'), input.held('roll'), input.listening]).toEqual([false, false, false]);
    input.listen((p) => got.push(p));
    send('keydown', { code: 'Escape' });
    expect([got[1], input.consume('pause')]).toEqual([null, false]);
  });
  it('takes a gamepad button, but not one already held down', () => {
    const { input } = setUp(), got: unknown[] = [];
    input.pollGamepad([pad([0])]);
    input.listen((p) => got.push(p));
    input.pollGamepad([pad([0])]);
    expect(got).toEqual([]);
    input.pollGamepad([pad([0, 5])]);
    expect(got).toEqual([{ button: 5 }]);
  });
  it('names keys for the device in use', () => {
    const { input, send } = setUp();
    expect(input.label('enter')).toBe('E');
    input.pollGamepad([pad([3])]);
    expect(input.label('enter')).toBe('Y');
    send('keydown', { code: 'KeyW' });
    expect(input.label('enter')).toBe('E');
  });
  it('steps through a menu once for each push of the stick', () => {
    const { input } = setUp();
    input.pollGamepad([pad([], [0, 0.9])]);
    input.pollGamepad([pad([], [0, 1])]);
    expect([input.consume('menuDown'), input.consume('menuDown')]).toEqual([true, false]);
    input.pollGamepad([pad([], [0, 0.5])]);
    input.pollGamepad([pad([], [0, 1])]);
    expect(input.consume('menuDown')).toBe(false);
    input.pollGamepad([pad([])]);
    input.pollGamepad([pad([], [0, -1])]);
    expect(input.consume('menuUp')).toBe(true);
  });
});
