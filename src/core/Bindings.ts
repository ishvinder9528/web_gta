import defaults from '../data/bindings.json';

export type Action = keyof typeof defaults;
export interface Binding {
  keys: string[];
  pad: number[];
}
export type Bindings = Record<Action, Binding>;

/** What a key or a button can be asked to do, by where it counts. The rest, which work the menus, stay as they are. */
export const ACTIONS: Record<'foot' | 'wheel' | 'both', Partial<Record<Action, string>>> = {
  foot: {
    moveUp: 'Move up', moveDown: 'Move down', moveLeft: 'Move left', moveRight: 'Move right', sprint: 'Sprint', roll: 'Roll or vault',
    attack: 'Hit or fire', reload: 'Reload', nextTool: 'Next tool', tool1: 'Tool 1', tool2: 'Tool 2', tool3: 'Tool 3', tool4: 'Tool 4', tool5: 'Tool 5', tool6: 'Tool 6',
  },
  wheel: { accelerate: 'Accelerate', brake: 'Brake and reverse', steerLeft: 'Steer left', steerRight: 'Steer right', handbrake: 'Handbrake', horn: 'Horn', radio: 'Next radio station' },
  both: { enter: 'Get in or out', interact: 'Talk, use, skip', map: 'Map' },
};
/** Always ways out of a menu, so they cannot be given away. */
const RESERVED = { keys: ['Escape', 'Backquote', 'F2'], pad: [9] };

export const REBINDABLE = Object.values(ACTIONS).flatMap((group) => Object.keys(group)) as Action[];
export const ALL_ACTIONS = Object.keys(defaults) as Action[];
export const standardBindings = (): Bindings => structuredClone(defaults) as Bindings;

const placeOf = (action: Action): 'foot' | 'wheel' | 'both' => (action in ACTIONS.foot ? 'foot' : action in ACTIONS.wheel ? 'wheel' : 'both');
/** One key may roll on foot and pull the handbrake at the wheel, but not roll and reload. */
export const clash = (a: Action, b: Action): boolean => a !== b && (placeOf(a) === placeOf(b) || placeOf(a) === 'both' || placeOf(b) === 'both');

/** A press of something, on either device. */
export type Press = { key: string } | { button: number };

/**
 * Gives an action a new key or button in place of its first one. Whatever had it before takes the old
 * one in exchange. Refused, with null, if that would leave something without any way to do it. Returns what it was swapped with.
 */
export function assign(bindings: Bindings, action: Action, press: Press): Action[] | null {
  const swap = <T>(slot: 'keys' | 'pad', fresh: T): Action[] | null => {
    if ((RESERVED[slot] as unknown[]).includes(fresh)) return null;
    const mine = bindings[action][slot] as T[], old = mine[0], swapped: Action[] = [];
    if (old === fresh) return [];
    const holders = REBINDABLE.filter((other) => clash(action, other) && (bindings[other][slot] as T[]).includes(fresh));
    if (old === undefined && holders.some((other) => bindings[other][slot].length === 1)) return null;
    for (const other of holders) {
      const theirs = bindings[other][slot] as T[], at = theirs.indexOf(fresh);
      if (old !== undefined && !theirs.includes(old)) theirs[at] = old;
      else theirs.splice(at, 1);
      swapped.push(other);
    }
    const spare = mine.indexOf(fresh);
    if (spare > 0) mine.splice(spare, 1);
    mine[0] = fresh;
    return swapped;
  };
  return 'key' in press ? swap('keys', press.key) : swap('pad', press.button);
}

const KEY_NAMES: Record<string, string> = {
  ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', Escape: 'Esc', Backquote: '`',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Mouse0: 'Click', Mouse1: 'Middle click', Mouse2: 'Right click',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backslash: '\\', Comma: ',', Period: '.', Slash: '/',
};
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick', 'Right stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home'];

export const keyName = (code: string): string => KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
export const padName = (button: number): string => PAD_NAMES[button] ?? `Button ${button}`;

/** Bindings from a saved file, with anything unusable replaced by the standard ones. */
export function readBindings(raw: unknown): Bindings {
  const all = standardBindings();
  if (typeof raw !== 'object' || raw === null) return all;
  for (const action of REBINDABLE) {
    const { keys, pad } = ((raw as Record<string, unknown>)[action] ?? {}) as { keys?: unknown; pad?: unknown };
    const good = <T>(list: unknown, ok: (v: unknown) => boolean): T[] | null => (Array.isArray(list) && list.length <= 4 && list.every(ok) ? [...list] as T[] : null);
    all[action] = {
      keys: good<string>(keys, (k) => typeof k === 'string' && /^[A-Za-z0-9]{1,24}$/.test(k) && !RESERVED.keys.includes(k)) ?? all[action].keys,
      pad: good<number>(pad, (b) => Number.isInteger(b) && (b as number) >= 0 && (b as number) < 32 && !RESERVED.pad.includes(b as number)) ?? all[action].pad,
    };
  }
  return all;
}
