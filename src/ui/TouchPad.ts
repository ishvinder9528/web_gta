import type { Action } from '../core/Bindings';
import type { Input } from '../core/Input';
import { ToolWheel, type WheelItem } from './ToolWheel';

/** Page pixels a thumb moves for the whole of the stick, and how far the knob is drawn to go. */
const REACH = 52, TRAVEL = 40;
/** Pushed this far past the edge, she runs. */
const RUN = 1.3;
/** A thumb has to slide this far off the Hit button before it aims. */
const AIM_FROM = 14;
/** Sliding this far throws as far as she can. */
const AIM_FULL = 90;
/** With nobody to shoot at, a gun waits this many milliseconds to see whether the thumb is going to aim. */
const PATIENCE = 130;
/** A finger that moves less than this on the tool button has only tapped it. */
const SLID = 14;

/** What there is to do at the moment, for the buttons to say. */
export interface TouchState {
  /** Playing by touch, with nothing else open. */
  on: boolean;
  driving: boolean;
  /** The vehicle she could get into, or null. */
  door: string | null;
  /** The vehicle she is in is on fire. */
  urgent: boolean;
  /** What there is to use or say here, or null. */
  deed: string | null;
  /** What is on the belt, and which of it is in her hand, with -1 for bare hands. */
  belt: readonly WheelItem[];
  current: number;
  /** What the main button does with it. */
  verb: string;
  gun: boolean;
  /** She has someone to aim at already. */
  locked: boolean;
}

interface Key {
  root: HTMLButtonElement;
  action: Action;
}

/** Thumb controls: on foot a stick that appears wherever the left thumb lands, at the wheel an arrow each way, and buttons under the right thumb. */
export class TouchPad {
  private readonly root = document.createElement('div');
  private readonly zone = document.createElement('div');
  private readonly ring = document.createElement('div');
  private readonly knob = document.createElement('i');
  private readonly deeds = document.createElement('div');
  private readonly keys: Key[] = [];
  private readonly door: HTMLButtonElement;
  private readonly deed: HTMLButtonElement;
  private readonly out: HTMLButtonElement;
  private readonly hit: HTMLButtonElement;
  private readonly tool: HTMLButtonElement;
  private readonly toolPicture = document.createElement('img');
  private readonly toolCount = document.createElement('span');
  private readonly wheel = new ToolWheel();
  private pictures: readonly { name: string; picture: string }[] = [];
  private current = -1;
  private readonly reload: HTMLButtonElement;
  private thumb: { id: number; x: number; y: number } | null = null;
  /** Fingers on buttons, and which button each is on now. */
  private readonly fingers = new Map<number, { key: Key; x: number; y: number }>();
  private mode = '';
  private verb = '';
  private locked = false;
  /** When a finger went down on the trigger with nothing fired yet. */
  private patient: number | null = null;
  /** The aim is to go once the last press has been read. */
  private aimEnds = false;

  constructor(parent: HTMLElement, private readonly input: Input, map: HTMLElement) {
    this.root.className = 'touch';
    this.root.hidden = true;
    this.zone.className = 'zone';
    this.ring.className = 'ring';
    this.ring.append(this.knob);
    this.zone.append(this.ring);
    this.deeds.className = 'deeds';
    this.root.append(this.zone, this.deeds);
    sign(this.key('steerLeft', '', 'wheel steer left'), 'Steer left', 'M20 12H5M11 5l-7 7 7 7');
    sign(this.key('steerRight', '', 'wheel steer right'), 'Steer right', 'M4 12h15M13 5l7 7-7 7');
    this.key('accelerate', 'Go', 'wheel main');
    this.key('brake', 'Brake', 'wheel second');
    this.key('handbrake', 'Drift', 'wheel third');
    sign(this.key('horn', '', 'wheel fourth'), 'Horn', 'M3 9v6h4l6 5V4L7 9zM16 8q4 4 0 8M18.5 5.5q7 6.5 0 13');
    sign(this.key('radio', '', 'wheel top'), 'Radio', 'M9 18V5l11-2v13M9 18a3 2.5 0 1 1-6 0a3 2.5 0 1 1 6 0M20 16a3 2.5 0 1 1-6 0a3 2.5 0 1 1 6 0');
    this.out = this.key('enter', 'Exit', 'wheel fifth');
    this.hit = this.key('attack', 'Hit', 'foot main');
    this.key('roll', 'Roll', 'foot second');
    this.tool = this.key('nextTool', '', 'foot third tools');
    this.tool.append(this.toolPicture, this.toolCount);
    this.reload = this.key('reload', 'Reload', 'foot fourth');
    sign(this.key('pause', '', 'pause'), 'Pause', 'M8 5v14M16 5v14');
    this.door = this.key('enter', '', 'deed', this.deeds);
    this.deed = this.key('interact', '', 'deed', this.deeds);
    this.root.append(this.wheel.root);
    this.listen(map);
    parent.append(this.root);
  }

  /** Puts the pictures of the tools on the wheel. */
  hang(tools: readonly { name: string; picture: string }[]): void {
    this.pictures = tools;
    this.wheel.hang(tools);
  }

  /** The tool wheel is open, and the town ought to give her a moment. */
  get choosing(): boolean {
    return this.wheel.open;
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
    if (s.verb !== this.verb && this.patient !== null) this.patient = null;
    this.verb = s.verb;
    this.locked = s.locked;
    label(this.hit, s.verb);
    if (this.patient !== null && s.verb === 'Fire' && performance.now() - this.patient > PATIENCE) this.fire();
    if (this.aimEnds && !this.input.touch.waiting('attack')) {
      this.aimEnds = false;
      this.input.aim(null);
    }
    label(this.out, s.urgent ? 'Jump!' : 'Exit');
    this.out.classList.toggle('urgent', s.urgent);
    this.current = s.current;
    const held = this.pictures[s.current], text = held ? (s.belt[s.current]?.count ?? '') : 'Fists';
    this.toolPicture.hidden = !held;
    if (held && this.toolPicture.alt !== held.name) Object.assign(this.toolPicture, { src: held.picture, alt: held.name });
    if (this.toolCount.textContent !== text) this.toolCount.textContent = text;
    if (this.wheel.open) this.wheel.update(s.belt, s.current);
    this.reload.hidden = !s.gun;
  }

  /** Every finger counts as lifted. */
  private letGo(): void {
    this.wheel.hide();
    if (!this.thumb && this.fingers.size === 0) return;
    this.thumb = null;
    this.fingers.clear();
    for (const { root } of this.keys) root.classList.remove('down');
    this.ring.classList.remove('on');
    this.hit.style.transform = '';
    this.patient = null;
    this.aimEnds = false;
    this.input.touch.clear();
    this.input.aim(null);
  }

  /** Sends off what the trigger was holding back. */
  private fire(): void {
    this.patient = null;
    this.input.touch.press('attack');
    this.input.touch.hold('attack', [...this.fingers.values()].some((f) => f.key.root === this.hit));
  }

  private pull(): void {
    this.hit.classList.add('down');
    this.input.aim(null);
    this.aimEnds = false;
    this.patient = performance.now();
    // Fists need no aim, and neither does a gun with someone in its sights. A canister goes when the thumb comes up.
    if (this.verb === 'Hit' || (this.verb === 'Fire' && this.locked)) this.fire();
  }

  private slide(dx: number, dy: number): void {
    const size = Math.hypot(dx, dy), far = Math.min(1, size / AIM_FULL), k = Math.min(1, 14 / Math.max(1, size));
    this.hit.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    if (size < AIM_FROM && !this.input.look) return;
    const length = this.verb === 'Throw' ? far : 1;
    this.input.aim({ x: (dx / Math.max(1, size)) * length, y: (-dy / Math.max(1, size)) * length });
    if (this.patient !== null && this.verb === 'Fire') this.fire();
  }

  private release(cancelled: boolean): void {
    this.hit.classList.remove('down');
    this.hit.style.transform = '';
    if (this.patient !== null && !cancelled) this.fire();
    this.patient = null;
    this.input.touch.hold('attack', false);
    // The aim has to last until the game has seen the press.
    this.aimEnds = true;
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

  /** Takes what is lit up on the wheel, if anything, and puts the wheel away. */
  private choose(): void {
    const { choice } = this.wheel;
    this.wheel.hide();
    if (choice === null || choice === this.current) return;
    // Picking what is in her hand puts it away, which leaves bare hands.
    this.input.touch.press(`tool${(choice < 0 ? this.current : choice) + 1}` as Action);
  }

  private listenToWheel(): void {
    const { wheel } = this;
    let finger: number | null = null;
    wheel.root.addEventListener('pointerdown', (e) => {
      finger = e.pointerId;
      wheel.root.setPointerCapture(e.pointerId);
      wheel.over(e.clientX, e.clientY);
    });
    wheel.root.addEventListener('pointermove', (e) => { if (e.pointerId === finger) wheel.over(e.clientX, e.clientY); });
    wheel.root.addEventListener('pointerup', (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      this.choose();
    });
    wheel.root.addEventListener('pointercancel', () => { finger = null; });
    // A touch anywhere else means she has changed her mind. The stick goes on working.
    addEventListener('pointerdown', ({ target }) => {
      if (wheel.open && target instanceof Node && ![wheel.root, this.tool, this.zone].some((e) => e.contains(target))) wheel.hide();
    }, { capture: true });
  }

  private listen(map: HTMLElement): void {
    this.listenToWheel();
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
      this.knob.style.transform = `translate(${dx * k * TRAVEL}px, ${dy * k * TRAVEL}px)`;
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
      if (key.root === this.tool) {
        if (this.wheel.open) this.wheel.hide();
        else this.wheel.show();
        return;
      }
      if (key.root === this.hit) {
        this.pull();
        return;
      }
      this.press(key, true);
    });
    root.addEventListener('pointermove', (e) => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger) return;
      if (finger.key.root === this.tool) {
        if (this.wheel.open && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > SLID) this.wheel.over(e.clientX, e.clientY);
        return;
      }
      if (finger.key.action === 'attack') {
        this.slide(e.clientX - finger.x, e.clientY - finger.y);
        return;
      }
      // A thumb slides from one pedal or arrow to the other without coming up.
      const other = this.keyAt(document.elementFromPoint(e.clientX, e.clientY));
      if (!other || other === finger.key || other.action === 'pause' || other.root === this.tool || other.root === this.hit || finger.key.action === 'pause') return;
      this.press(finger.key, false);
      finger.key = other;
      this.press(other, true);
    });
    const up = (e: PointerEvent): void => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger) return;
      this.fingers.delete(e.pointerId);
      if (finger.key.root === this.tool) {
        // Only tapped: the wheel stays, for the next tap to choose from.
        if (this.wheel.open && this.wheel.choice !== null) this.choose();
        return;
      }
      if (finger.key.root === this.hit) {
        this.release(e.type === 'pointercancel');
        return;
      }
      this.press(finger.key, false);
    };
    for (const type of ['pointerup', 'pointercancel'] as const) root.addEventListener(type, up);
    map.addEventListener('pointerup', () => { if (this.input.device === 'touch') touch.press('map'); });
  }

  private keyAt(target: EventTarget | null): Key | undefined {
    return target instanceof Node ? this.keys.find((k) => k.root.contains(target)) : undefined;
  }

  private press({ root, action }: Key, down: boolean): void {
    root.classList.toggle('down', down);
    if (down) this.input.touch.press(action);
    this.input.touch.hold(action, down && [...this.fingers.values()].some((f) => f.key.action === action));
  }
}

/** A drawing in place of a word, for the buttons too small to hold one. */
function sign(button: HTMLButtonElement, name: string, path: string): void {
  button.setAttribute('aria-label', name);
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
}

function label(button: HTMLButtonElement, text: string | null): void {
  button.hidden = text === null || text === '';
  if (text && button.textContent !== text) button.textContent = text;
}
