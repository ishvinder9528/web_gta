import type { Action } from '../core/Bindings';
import type { Input } from '../core/Input';

/** Page pixels from the middle of the stick to its edge. */
const REACH = 52;
/** Pushed this far past the edge, she runs. */
const RUN = 1.3;
/** A thumb has to slide this far off the Hit button before it aims. */
const AIM_FROM = 16;

/** What there is to do at the moment, for the buttons to say. */
export interface TouchState {
  /** Playing by touch, with nothing else open. */
  on: boolean;
  driving: boolean;
  /** What getting in or out would do, or null. */
  door: string | null;
  /** What there is to use or say here, or null. */
  deed: string | null;
  /** The tool in her hand, and what is left in it. */
  tool: string;
  gun: boolean;
}

interface Key {
  root: HTMLButtonElement;
  action: Action;
}

/** Thumb controls: a stick that appears wherever the left thumb lands, and buttons under the right one. */
export class TouchPad {
  private readonly root = document.createElement('div');
  private readonly zone = document.createElement('div');
  private readonly ring = document.createElement('div');
  private readonly knob = document.createElement('i');
  private readonly deeds = document.createElement('div');
  private readonly keys: Key[] = [];
  private readonly door: HTMLButtonElement;
  private readonly deed: HTMLButtonElement;
  private readonly tool: HTMLButtonElement;
  private readonly reload: HTMLButtonElement;
  private thumb: { id: number; x: number; y: number } | null = null;
  /** Fingers on buttons, and which button each is on now. */
  private readonly fingers = new Map<number, { key: Key | null; x: number; y: number }>();
  private mode = '';

  constructor(parent: HTMLElement, private readonly input: Input, map: HTMLElement) {
    this.root.className = 'touch';
    this.root.hidden = true;
    this.zone.className = 'zone';
    this.ring.className = 'ring';
    this.ring.append(this.knob);
    this.zone.append(this.ring);
    this.deeds.className = 'deeds';
    this.root.append(this.zone, this.deeds);
    this.key('accelerate', 'Go', 'wheel main');
    this.key('brake', 'Brake', 'wheel second');
    this.key('handbrake', 'Drift', 'wheel third');
    this.key('horn', 'Horn', 'wheel fourth');
    this.key('radio', 'Radio', 'wheel top');
    this.key('attack', 'Hit', 'foot main');
    this.key('roll', 'Roll', 'foot second');
    this.tool = this.key('nextTool', 'Tool', 'foot third');
    this.reload = this.key('reload', 'Reload', 'foot fourth');
    this.key('pause', 'Pause', 'pause');
    this.door = this.key('enter', '', 'deed', this.deeds);
    this.deed = this.key('interact', '', 'deed', this.deeds);
    this.listen(map);
    parent.append(this.root);
  }

  update(s: TouchState): void {
    this.root.hidden = !s.on;
    if (!s.on) {
      this.letGo();
      return;
    }
    const mode = s.driving ? 'wheel' : 'foot';
    if (mode !== this.mode) {
      // A thumb on Go must not go on hitting people once she is out of the car.
      this.letGo();
      this.mode = this.root.dataset['mode'] = mode;
    }
    label(this.door, s.door);
    label(this.deed, s.deed);
    label(this.tool, s.tool);
    this.reload.hidden = !s.gun;
  }

  /** Every finger counts as lifted. */
  private letGo(): void {
    if (!this.thumb && this.fingers.size === 0) return;
    this.thumb = null;
    this.fingers.clear();
    for (const { root } of this.keys) root.classList.remove('down');
    this.ring.classList.remove('on');
    this.input.touch.clear();
  }

  private key(action: Action, text: string, place: string, into: HTMLElement = this.root): HTMLButtonElement {
    const root = document.createElement('button');
    root.type = 'button';
    root.className = place;
    root.textContent = text;
    root.tabIndex = -1;
    this.keys.push({ root, action });
    into.append(root);
    return root;
  }

  private listen(map: HTMLElement): void {
    const { zone, root, input: { touch } } = this;
    // Without this the browser follows every touch with a pretend mouse, which would click on the street.
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    zone.addEventListener('pointerdown', (e) => {
      if (this.thumb) return;
      zone.setPointerCapture(e.pointerId);
      const box = zone.getBoundingClientRect();
      this.thumb = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.ring.style.transform = `translate(${e.clientX - box.left}px, ${e.clientY - box.top}px)`;
      this.ring.classList.add('on');
      this.knob.style.transform = '';
    });
    zone.addEventListener('pointermove', (e) => {
      const { thumb } = this;
      if (thumb?.id !== e.pointerId) return;
      const dx = (e.clientX - thumb.x) / REACH, dy = (e.clientY - thumb.y) / REACH, size = Math.hypot(dx, dy), k = 1 / Math.max(1, size);
      touch.stick = { x: dx * k, y: -dy * k };
      touch.hold('sprint', size > RUN);
      this.ring.classList.toggle('far', size > RUN && this.mode === 'foot');
      this.knob.style.transform = `translate(${dx * k * REACH}px, ${dy * k * REACH}px)`;
    });
    const lift = (e: PointerEvent): void => {
      if (this.thumb?.id !== e.pointerId) return;
      this.thumb = null;
      touch.stick = { x: 0, y: 0 };
      touch.hold('sprint', false);
      this.ring.classList.remove('on', 'far');
    };
    for (const type of ['pointerup', 'pointercancel'] as const) zone.addEventListener(type, lift);

    root.addEventListener('pointerdown', (e) => {
      const key = this.keyAt(e.target);
      if (!key) return;
      root.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, { key, x: e.clientX, y: e.clientY });
      this.press(key, true);
    });
    root.addEventListener('pointermove', (e) => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger?.key) return;
      if (finger.key.action === 'attack') {
        const dx = e.clientX - finger.x, dy = e.clientY - finger.y, size = Math.hypot(dx, dy);
        if (size > AIM_FROM) this.input.aim({ x: dx / size, y: -dy / size });
        return;
      }
      // A thumb slides from one pedal to the other without coming up.
      const other = this.keyAt(document.elementFromPoint(e.clientX, e.clientY));
      if (!other || other === finger.key || other.action === 'pause' || finger.key.action === 'pause') return;
      this.press(finger.key, false);
      finger.key = other;
      this.press(other, true);
    });
    const up = (e: PointerEvent): void => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger) return;
      this.fingers.delete(e.pointerId);
      if (finger.key) this.press(finger.key, false);
      if (finger.key?.action === 'attack') this.input.aim(null);
    };
    for (const type of ['pointerup', 'pointercancel'] as const) root.addEventListener(type, up);
    map.addEventListener('pointerup', () => { if (this.input.device === 'touch') touch.press('map'); });
  }

  private keyAt(target: EventTarget | null): Key | undefined {
    return this.keys.find((k) => k.root === target);
  }

  private press({ root, action }: Key, down: boolean): void {
    root.classList.toggle('down', down);
    if (down) this.input.touch.press(action);
    this.input.touch.hold(action, down && [...this.fingers.values()].some((f) => f.key?.action === action));
  }
}

function label(button: HTMLButtonElement, text: string | null): void {
  button.hidden = text === null || text === '';
  if (text && button.textContent !== text) button.textContent = text;
}
