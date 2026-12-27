import type { Action } from './Bindings';

/** What fingers on the screen are doing, for `Input` to read along with keys and gamepads. */
export class Touch {
  /** +x right, +y up, length at most 1. */
  stick = { x: 0, y: 0 };
  readonly held = new Set<Action>();

  constructor(private readonly pressed: Set<Action>) {}

  press(action: Action): void {
    this.pressed.add(action);
  }

  /** Pressed, and not read by the game yet. */
  waiting(action: Action): boolean {
    return this.pressed.has(action);
  }

  hold(action: Action, down: boolean): void {
    if (down) this.held.add(action);
    else this.held.delete(action);
  }

  clear(): void {
    this.held.clear();
    this.stick = { x: 0, y: 0 };
  }
}
