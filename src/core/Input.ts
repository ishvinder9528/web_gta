import { ALL_ACTIONS, keyName, padName, standardBindings, type Action, type Binding, type Bindings, type Press } from './Bindings';
import { Touch } from './Touch';

const DEAD_ZONE = 0.22;
/** How far the stick has to go to count as a step through a menu, and to come back before the next one. */
const STEP = 0.6, REST = 0.35;
/** Browsers follow a tap with a pretend mouse, up to this many milliseconds later. */
const ECHO = 1200;

/** What the buttons on the screen say. */
const TOUCH_NAMES: Partial<Record<Action, string>> = {
  accelerate: 'Go', brake: 'Brake', handbrake: 'Drift', horn: 'Horn', radio: 'Radio', attack: 'Hit', roll: 'Roll', nextTool: 'Tools', reload: 'Reload', pause: 'Pause', enter: 'Exit', map: 'the small map',
};

/** Keyboard, gamepad and touch mapped to named actions. Bindings are plain data, so they can be rebound and saved. */
export class Input {
  bindings: Bindings = standardBindings();
  /** What was touched last, which decides how keys are named on screen. */
  device: 'keys' | 'pad' | 'touch' = 'keys';
  /** Set while the next press is wanted as itself and not for what it does. */
  private capture: ((press: Press | null) => void) | null = null;
  private stepped = false;
  private readonly heldKeys = new Set<string>();
  private readonly pressed = new Set<Action>();
  readonly touch = new Touch(this.pressed);
  /** Direction a thumb is aiming in. */
  private touchLook: { x: number; y: number } | null = null;
  private padButtons: boolean[] = [];
  private padValues: number[] = [];
  private stick = { x: 0, y: 0 };
  /** Second stick, for aiming. Null while it is at rest. */
  look: { x: number; y: number } | null = null;
  /** Where the mouse is on the page. Null until it first moves over the game. */
  pointer: { x: number; y: number } | null = null;
  private scrolled = 0;

  /** Mouse buttons count as keys, but only over the game itself and not over a panel. */
  private attachMouse(target: Window, over: Element): void {
    let touched = -Infinity;
    const echo = (): boolean => performance.now() - touched < ECHO;
    for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) target.addEventListener(type, () => { touched = performance.now(); }, { capture: true, passive: true });
    // Taps on the street itself are not clicks on it.
    over.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    target.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !echo()) this.pointer = { x: e.clientX, y: e.clientY }; });
    target.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') {
        if (this.device === 'touch' && !echo()) this.device = 'keys';
        return;
      }
      this.device = 'touch';
      this.pointer = null;
    }, { capture: true });
    target.addEventListener('mousedown', (e) => {
      if (echo()) return;
      if (this.taken({ key: `Mouse${e.button}` })) {
        e.preventDefault();
        // The click that follows is part of the same press, not a choice from the menu.
        if (e.button === 0) target.addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true });
        return;
      }
      if (e.target !== over) return;
      this.device = 'keys';
      this.pointer = { x: e.clientX, y: e.clientY };
      this.heldKeys.add(`Mouse${e.button}`);
      for (const action of this.actionsForKey(`Mouse${e.button}`)) this.pressed.add(action);
    });
    target.addEventListener('mouseup', (e) => this.heldKeys.delete(`Mouse${e.button}`));
    target.addEventListener('wheel', (e) => { if (e.target === over && !e.ctrlKey) this.scrolled = Math.sign(e.deltaY); }, { passive: true });
    over.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Notches of the wheel since the last call: -1, 0 or 1. */
  scroll(): number {
    const by = this.scrolled;
    this.scrolled = 0;
    return by;
  }

  attach(target: Window, over: Element): void {
    this.attachMouse(target, over);
    target.addEventListener('keydown', (e) => {
      if (!e.repeat && !e.metaKey && this.taken(e.code === 'Escape' ? null : { key: e.code })) {
        e.preventDefault();
        return;
      }
      const actions = this.actionsForKey(e.code);
      if (actions.length > 0 && !e.metaKey && !e.ctrlKey) e.preventDefault();
      if (e.repeat || e.metaKey || e.ctrlKey) return;
      // Volume and back buttons on a phone arrive as keys too, and mean nothing here.
      if (this.device !== 'touch' || actions.length > 0) this.device = 'keys';
      this.heldKeys.add(e.code);
      for (const action of actions) this.pressed.add(action);
    });
    target.addEventListener('keyup', (e) => this.heldKeys.delete(e.code));
    target.addEventListener('blur', () => this.releaseAll());
  }

  releaseAll(): void {
    this.heldKeys.clear();
    this.pressed.clear();
    this.touch.clear();
    this.aim(null);
  }

  rebind(action: Action, binding: Partial<Binding>): void {
    this.bindings[action] = { ...this.bindings[action], ...binding };
  }

  /** Hands the next key, mouse button or gamepad button to `then`. Escape and the Menu button give null. */
  listen(then: (press: Press | null) => void): void {
    this.capture = then;
    this.releaseAll();
  }

  /** Aims with a thumb, or stops. */
  aim(at: { x: number; y: number } | null): void {
    this.look = this.touchLook = at;
  }

  get listening(): boolean {
    return this.capture !== null;
  }

  private taken(press: Press | null): boolean {
    const then = this.capture;
    if (!then) return false;
    this.capture = null;
    then(press);
    return true;
  }

  /** What to press for an action, on whichever device is in use. */
  label(action: Action): string {
    if (this.device === 'touch') return TOUCH_NAMES[action] ?? 'button';
    const { keys, pad } = this.bindings[action], button = pad[0], key = keys[0];
    if (this.device === 'pad' && button !== undefined) return padName(button);
    return key === undefined ? (button === undefined ? 'Not set' : padName(button)) : keyName(key);
  }

  /** Fills in a sentence: names in braces are actions, or `move` and `steer` for all the directions at once. */
  fill(text: string): string {
    return text.replace(/\{(\w+)\}/g, (_, name: string) => {
      const all = name === 'move' ? (['moveUp', 'moveLeft', 'moveDown', 'moveRight'] as const) : name === 'steer' ? (['steerLeft', 'steerRight'] as const) : null;
      if (!all) return this.label(name as Action);
      if (this.device !== 'keys') return this.device === 'pad' ? 'Left stick' : 'Left thumb';
      return all.map((a) => this.label(a)).join(' ');
    });
  }

  /** Call once per rendered frame, before simulation. */
  pollGamepad(pads: readonly (Gamepad | null)[]): void {
    const pad = pads.find((p) => p?.connected);
    if (!pad) {
      this.padButtons = [];
      this.padValues = [];
      this.stick = { x: 0, y: 0 };
      this.look = this.touchLook;
      return;
    }
    const now = pad.buttons.map((b) => b.pressed);
    const fresh = now.findIndex((down, i) => down && !this.padButtons[i]);
    if (fresh >= 0) this.device = 'pad';
    if (fresh >= 0 && this.taken(fresh === 9 ? null : { button: fresh })) {
      this.padButtons = now;
      return;
    }
    for (const action of ALL_ACTIONS) {
      if (this.bindings[action].pad.some((i) => now[i] && !this.padButtons[i])) this.pressed.add(action);
    }
    this.padButtons = now;
    this.padValues = pad.buttons.map((b) => b.value);
    const x = pad.axes[0] ?? 0;
    const y = -(pad.axes[1] ?? 0);
    const size = Math.hypot(x, y);
    const scale = size < DEAD_ZONE ? 0 : Math.min(1, (size - DEAD_ZONE) / (1 - DEAD_ZONE)) / size;
    this.stick = { x: x * scale, y: y * scale };
    if (scale > 0) this.device = 'pad';
    if (size < REST) this.stepped = false;
    else if (size > STEP && !this.stepped) {
      this.stepped = true;
      this.pressed.add(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'menuRight' : 'menuLeft') : y > 0 ? 'menuUp' : 'menuDown');
    }
    const lx = pad.axes[2] ?? 0, ly = -(pad.axes[3] ?? 0);
    this.look = Math.hypot(lx, ly) > 0.35 ? { x: lx, y: ly } : null;
  }

  held(action: Action): boolean {
    const b = this.bindings[action];
    return this.touch.held.has(action) || b.keys.some((k) => this.heldKeys.has(k)) || b.pad.some((i) => this.padButtons[i] === true);
  }

  /** True once per press. Reading it consumes the press, so a fixed step never sees it twice. */
  consume(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** Drops presses nobody has read, so Space in a car does not become a roll on getting out. */
  clearPresses(): void {
    this.pressed.clear();
  }

  /** 0..1: fully on for a key, or how far a trigger is pulled. */
  value(action: Action): number {
    const b = this.bindings[action];
    if (this.touch.held.has(action) || b.keys.some((k) => this.heldKeys.has(k))) return 1;
    return Math.min(1, Math.max(0, ...b.pad.map((i) => this.padValues[i] ?? 0)));
  }

  /** -1 full left to 1 full right. */
  steer(): number {
    return Math.max(-1, Math.min(1, this.stick.x + this.touch.stick.x + this.axis('steerLeft', 'steerRight')));
  }

  /** Screen-space move vector: +x right, +y up, length at most 1. */
  move(): { x: number; y: number } {
    let x = this.stick.x + this.touch.stick.x + this.axis('moveLeft', 'moveRight');
    let y = this.stick.y + this.touch.stick.y + this.axis('moveDown', 'moveUp');
    const size = Math.hypot(x, y);
    if (size > 1) {
      x /= size;
      y /= size;
    }
    return { x, y };
  }

  /** Opposite directions. While both keys or both buttons on the screen are down the newest wins, so changing direction never passes through a stop. */
  private axis(minus: Action, plus: Action): number {
    const newest = (action: Action): number => {
      const keys = [...this.heldKeys];
      return Math.max(...this.bindings[action].keys.map((k) => keys.indexOf(k)));
    };
    const thumbs = [...this.touch.held].filter((action) => action === minus || action === plus);
    if (thumbs.length > 0) return thumbs.at(-1) === plus ? 1 : -1;
    const a = newest(minus), b = newest(plus);
    if (a >= 0 && b >= 0) return b > a ? 1 : -1;
    return this.value(plus) - this.value(minus);
  }

  private actionsForKey(code: string): Action[] {
    return ALL_ACTIONS.filter((a) => this.bindings[a].keys.includes(code));
  }
}
