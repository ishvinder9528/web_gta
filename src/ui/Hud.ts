import type { Stamina } from '../characters/Stamina';
import type { Fate } from '../characters/Zoya';
import type { Action } from '../core/Bindings';
import { label, speaking, tr, write } from '../core/Tongue';
import data from '../data/police.json';
import type { LapTimer } from '../world/LapTimer';

/** Each line names what to press, whatever that is at the moment. */
type Hint = [actions: Action[], what: string];
const ON_FOOT: Hint[] = [
  [['moveUp', 'moveLeft', 'moveDown', 'moveRight'], 'Move'], [['sprint'], 'Sprint'], [['roll'], 'Roll, or vault a low wall'], [['enter'], 'Get in a vehicle'], [['attack'], 'Hit or fire'],
  [['nextTool'], 'Next tool'], [['reload'], 'Reload'], [['interact'], 'Talk, use, skip a line'], [['map'], 'Map'], [['pause'], 'Pause and settings'],
];
const DRIVING: Hint[] = [
  [['accelerate'], 'Accelerate'], [['brake'], 'Brake, then reverse'], [['steerLeft', 'steerRight'], 'Steer'], [['handbrake'], 'Handbrake'], [['horn'], 'Horn'], [['radio'], 'Radio'],
  [['enter'], 'Get out'], [['interact'], 'Use, take fares, race'], [['map'], 'Map'], [['pause'], 'Pause and settings'],
];

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  if (text) label(e, text);
  return e;
};

const row = (tag: 'dt' | 'dd', text: string): HTMLElement => {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
};

export const lapText = (seconds: number | null): string => {
  if (seconds === null) return '-:--.-';
  const tenths = Math.floor(seconds * 10 + 1e-6);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
};

export interface HudState {
  stamina: Stamina;
  /** Speed in km/h while driving, otherwise null. */
  speed: number | null;
  /** Damage to the vehicle being driven. */
  condition: { health: number; stage: string } | null;
  prompt: string;
  laps: LapTimer | null;
  /** District the player is in. */
  place: string | null;
  /** 0 to 1. */
  health: number;
  cash: number;
  /** How badly she is wanted, or null where there are no police. */
  heat: { value: number; tier: number; status: string } | null;
  /** 0 to 1, how close she is to being arrested or pulled out. */
  hold: number;
  clock: { time: string; weather: string } | null;
  fate: Fate | null;
  /** What is on the tool belt, or null where there is no fighting. */
  belt: { slots: { owned: boolean; count: string }[]; current: number; reloading: number } | null;
  /** Where to draw the aiming mark on the page. */
  mark: { x: number; y: number; /** On someone, and not only near them. */ locked: boolean } | null;
}

const ENDS: Record<Fate, [string, string]> = {
  arrested: ['Arrested', 'The town keeps your fine. You keep the raincoat.'],
  down: ['Knocked out', 'The clinic has a bed with your name on it. Again.'],
};

/** Heat, health, cash, stamina, speed, lap times, the district name, the control list and the action prompt. */
export class Hud {
  private readonly stamina = element('div', 'stamina');
  private readonly fill = element('i');
  private readonly speed = element('div', 'speed');
  private readonly speedValue = element('b');
  private readonly condition = element('div', 'condition');
  private readonly conditionFill = element('i');
  private readonly laps = element('dl', 'laps');
  private readonly lapValues = ['Lap', 'Last', 'Best'].map((name) => {
    const value = element('dd');
    this.laps.append(element('dt', '', name), value);
    return value;
  });
  private readonly place = element('p', 'place');
  private placeName: string | null = null;
  private readonly prompt = element('p', 'prompt');
  private readonly controls = element('dl', 'controls');
  private readonly health = element('div', 'health');
  private readonly healthFill = element('i');
  private readonly cash = element('p', 'cash');
  private readonly earned = element('p', 'earned');
  private readonly clock = element('p', 'clock');
  private readonly heat = element('div', 'heat');
  private readonly water = element('i');
  private readonly heatTier = element('b');
  private readonly heatStatus = element('span');
  private readonly hold = element('div', 'hold');
  private readonly holdFill = element('i');
  private readonly free = element('span');
  private readonly notice = element('p', 'notice');
  private readonly end = element('div', 'end');
  private readonly endTitle = element('h1');
  private readonly endLine = element('p');
  private readonly belt = element('ol', 'belt');
  private readonly slots: { root: HTMLElement; count: HTMLElement }[] = [];
  private readonly mark = element('div', 'mark');
  private listed = '';
  /** The left corner stacks upwards, and so does the right one, so larger text pushes and never overlaps. */
  private readonly vitals = element('div', 'vitals');
  private readonly corner = element('div', 'corner');
  private readonly purse = element('div', 'purse');
  /** Whether to list the keys at all. */
  hints = true;
  textScale = 1;

  /** `label` names what to press for an action, and `stick` is true while a gamepad is in use. */
  constructor(root: HTMLElement, private readonly label: (action: Action) => string, private readonly stick: () => boolean) {
    const track = element('div');
    track.append(this.fill);
    this.stamina.append(element('span', '', 'Stamina'), track);
    const gauge = element('div');
    gauge.append(this.conditionFill);
    this.condition.append(element('span', '', 'Condition'), gauge);
    this.speed.append(this.speedValue, element('span', '', 'km/h'));
    const body = element('div'), glass = element('div'), text = element('p'), grip = element('div');
    body.append(this.healthFill);
    this.health.append(element('span', '', 'Health'), body);
    // A river gauge: the water climbs past five marks, one for each tier.
    glass.append(this.water, ...data.heat.tiers.map((from) => {
      const mark = element('em');
      mark.style.bottom = `${from}%`;
      return mark;
    }));
    text.append(this.heatTier, this.heatStatus);
    this.heat.append(text, glass);
    grip.append(this.holdFill);
    this.hold.append(this.free, grip);
    this.end.append(this.endTitle, this.endLine);
    this.notice.setAttribute('role', 'status');
    this.mark.append(element('i'), element('i'), element('i'), element('i'));
    this.vitals.append(this.speed, this.health, this.stamina, this.condition);
    this.corner.append(this.controls);
    this.purse.append(this.cash, this.clock);
    root.append(this.mark, this.belt, this.end, this.purse, this.earned, this.heat, this.hold, this.notice, this.vitals, this.laps, this.place, this.prompt, this.corner);
  }

  /** Puts the small map in its corner, under the keys. */
  mount(map: HTMLElement): void {
    this.corner.append(map);
  }

  /** Hangs the tools on the belt, each with its picture. */
  hang(tools: { name: string; picture: string }[]): void {
    for (const [i, { name, picture }] of tools.entries()) {
      const root = element('li'), image = element('img'), count = element('span', 'count');
      image.src = picture;
      image.alt = name;
      root.append(element('span', 'key', String(i + 1)), image, count);
      this.belt.append(root);
      this.slots.push({ root, count });
    }
  }

  /** The aiming mark jumps when something is hit. */
  hit(out: boolean): void {
    this.mark.animate([{ scale: out ? 2 : 1.5, color: out ? '#ff8a6a' : '#ffd05a' }, { scale: 1 }], { duration: out ? 280 : 160 });
  }

  /** A line of news that fades by itself. */
  say(text: string): void {
    write(this.notice, text);
    this.notice.getAnimations().forEach((a) => a.cancel());
    this.notice.animate([{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 4200 });
  }

  /** Money coming in, or going out. */
  earn(amount: number, what: string): void {
    write(this.earned, `${amount < 0 ? '−' : '+'}${Math.abs(amount)}  ${what}`);
    this.earned.classList.toggle('spent', amount < 0);
    this.earned.getAnimations().forEach((a) => a.cancel());
    this.earned.animate([{ opacity: 0, translate: 'calc(92px * var(--text)) 10px' }, { opacity: 1, translate: 'calc(92px * var(--text)) 0', offset: 0.1 }, { opacity: 1, translate: 'calc(92px * var(--text)) 0', offset: 0.8 }, { opacity: 0, translate: 'calc(92px * var(--text)) -6px' }], { duration: 2600 });
  }

  update(s: HudState): void {
    const driving = s.speed !== null;
    this.healthFill.style.transform = `scaleX(${s.health.toFixed(2)})`;
    this.health.classList.toggle('bad', s.health < 0.35);
    write(this.cash, `Rs ${s.cash}`);
    this.clock.hidden = s.clock === null;
    if (s.clock) write(this.clock, `${s.clock.time}  ${s.clock.weather}`);
    this.heat.hidden = s.heat === null;
    this.heat.classList.toggle('calm', s.heat?.value === 0);
    if (s.heat) {
      this.water.style.transform = `scaleY(${(s.heat.value / 100).toFixed(3)})`;
      this.heat.dataset['tier'] = String(s.heat.tier);
      write(this.heatTier, s.heat.tier > 0 ? `Heat ${s.heat.tier}` : 'Heat');
      write(this.heatStatus, s.heat.status);
    }
    this.belt.hidden = s.belt === null || driving;
    if (s.belt) for (const [i, { root, count }] of this.slots.entries()) {
      const slot = s.belt.slots[i], mine = i === s.belt.current;
      root.classList.toggle('held', mine);
      root.classList.toggle('missing', !slot?.owned);
      root.style.setProperty('--reload', mine ? s.belt.reloading.toFixed(2) : '0');
      write(count, slot?.count ?? '');
    }
    this.mark.hidden = s.mark === null || s.fate !== null;
    this.mark.classList.toggle('locked', s.mark?.locked === true);
    if (s.mark) this.mark.style.transform = `translate(${s.mark.x}px, ${s.mark.y}px)`;
    this.hold.hidden = s.hold < 0.02 || s.fate !== null;
    write(this.free, `${this.label('roll')}  Break free`);
    this.holdFill.style.transform = `scaleX(${Math.min(1, s.hold).toFixed(2)})`;
    this.end.classList.toggle('shown', s.fate !== null);
    if (s.fate) {
      write(this.endTitle, ENDS[s.fate][0]);
      write(this.endLine, ENDS[s.fate][1]);
    }
    this.stamina.hidden = driving;
    this.stamina.classList.toggle('spent', s.stamina.exhausted);
    this.fill.style.transform = `scaleX(${s.stamina.fraction.toFixed(2)})`;
    this.speed.hidden = !driving;
    write(this.speedValue, String(Math.round(s.speed ?? 0)));
    this.condition.hidden = !s.condition;
    if (s.condition) {
      this.conditionFill.style.transform = `scaleX(${(s.condition.health / 100).toFixed(2)})`;
      this.condition.classList.toggle('bad', s.condition.stage === 'smoking' || s.condition.stage === 'burning');
    }
    this.laps.hidden = !driving || s.laps === null;
    if (s.laps) {
      const times = [s.laps.running ? s.laps.time : null, s.laps.last, s.laps.best];
      this.lapValues.forEach((e, i) => write(e, lapText(times[i] ?? null)));
    }
    if (s.place !== this.placeName) {
      this.placeName = s.place;
      write(this.place, s.place ?? '');
      // Restart the fade each time a new district is entered.
      this.place.getAnimations().forEach((a) => a.cancel());
      if (s.place) this.place.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 3600 });
    }
    this.prompt.hidden = s.prompt === '';
    write(this.prompt, s.prompt);

    if (!this.hints) {
      this.controls.hidden = true;
      this.listed = '';
      return;
    }
    const lines = (driving ? DRIVING : ON_FOOT).map(([actions, what]) => {
      // On a gamepad the sticks move, steer and aim, so there is no need to name every direction.
      if (actions.length > 1 && this.stick()) return ['Left stick', what] as const;
      const keys = actions.map(this.label);
      return [keys.join(keys.every((k) => k.length === 1) && keys.length > 2 ? '' : ' '), what] as const;
    }), listed = `${innerWidth} ${innerHeight} ${this.textScale} ${speaking()} ${lines.join('|')}`;
    if (listed === this.listed) return;
    this.listed = listed;
    this.controls.replaceChildren(...lines.flatMap(([key, what]) => [row('dt', key), row('dd', tr(what))]));
    // Large text in a small window leaves no room for it. The pause menu has the same list.
    this.controls.hidden = false;
    this.controls.hidden = this.controls.getBoundingClientRect().top < this.heat.getBoundingClientRect().bottom + 8;
  }
}
