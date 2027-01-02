import { ACTIONS, assign, keyName, padName, standardBindings, type Action, type Bindings } from '../core/Bindings';
import { TONGUES, type Tongue } from '../core/Tongue';
import { CITY, OTHER } from '../data/city';
import type { Input } from '../core/Input';
import type { Menu, MenuItem } from '../missions/Menu';
import { FESTIVAL_CHOICES, festivalName, type FestivalChoice } from '../world/Festivals';
import { CHANNELS, GRAPHICS, TEXT_SIZES, type Channel, type Graphics, type Settings, type SettingsData, type TextSize } from '../save/Settings';

/** What the menus can ask of the game. */
export interface Controls {
  /** Whether there is a saved game to go on with. */
  saved: boolean;
  /** The job under way, or null. */
  job(): string | null;
  leaveJob(): void;
  /** Whether the lessons are being given. Null where there are none. */
  lessons(): boolean | null;
  teach(on: boolean): void;
  openMap(): void;
  startOver(): void;
  toTitle(): void;
  /** Saves, and loads the other city. */
  travel(): void;
  /** Puts the game among the apps of this device. Null when it is there already, or cannot be. `ask` is null where only the browser's own menu can do it. */
  install(): { ask: (() => void) | null } | null;
  /** Plays a sound on a channel, so that a slider can be heard. */
  sample(channel: Channel): void;
}

const STEPS = 20;
const GROUPS = { foot: 'on foot', wheel: 'at the wheel', both: 'anywhere' } as const;
const NAMES: Partial<Record<Action, string>> = { ...ACTIONS.foot, ...ACTIONS.wheel, ...ACTIONS.both };
const SIZES = Object.keys(TEXT_SIZES) as TextSize[];
const SIZE_NAMES: Record<TextSize, string> = { normal: 'Normal', large: 'Large', largest: 'Largest' };
const GRAPHICS_NAMES: Record<Graphics, string> = { auto: 'Automatic', full: 'Full', light: 'Light' };
const SPOKEN = Object.keys(TONGUES) as Tongue[];
const festival = (f: FestivalChoice): string => (f === 'auto' ? 'By the calendar' : f === 'none' ? 'None' : festivalName(f));
type Toggle = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];

/** The title, the pause menu and the settings, as plain lists. `MenuView` draws them. */
export class Screens {
  constructor(private readonly settings: Settings, private readonly input: Input, private readonly game: Controls) {}

  title(): Menu {
    const { saved } = this.game, menu: Menu = {
      title: 'Monsoon Mile', text: CITY.about,
      items: [
        { label: saved ? 'Carry on' : 'Start', note: CITY.name, pick: () => null },
        { label: `Go to ${OTHER.name}`, note: 'Another city, with its own jobs and its own saved game.', pick: () => { this.game.travel(); return menu; } },
        ...(saved ? [{ label: 'New game', pick: () => this.sure('New game', `This wipes the saved game in ${CITY.name}: cash, coats, jobs done and all.`, menu) }] : []),
        { label: 'Settings', pick: () => this.options(menu) },
        this.language(() => menu),
        ...this.installing(() => menu),
      ],
    };
    return menu;
  }

  /** In the title as well as the settings, because whoever needs it cannot read the way to it. */
  private language(back: () => Menu): MenuItem {
    const { settings } = this, turn = (by: number): void => settings.change((d) => { d.language = SPOKEN[(SPOKEN.indexOf(d.language) + by + SPOKEN.length) % SPOKEN.length] ?? 'en'; });
    return { label: 'Language', value: () => TONGUES[settings.data.language], step: turn, pick: () => { turn(1); return back(); } };
  }

  private installing(back: () => Menu): MenuItem[] {
    const way = this.game.install();
    if (!way) return [];
    return [{ label: 'Put the game on this device', note: way.ask ? 'Opens like any app, and plays without the internet.' : 'Tap Share, then "Add to Home Screen". After that it plays without the internet.', pick: () => { way.ask?.(); return back(); } }];
  }

  pause(): Menu {
    const job = this.game.job(), lessons = this.game.lessons(), menu: Menu = {
      title: 'Paused', text: 'The rain waits for nobody. It is waiting for you.', back: () => null,
      items: [
        { label: 'Carry on', pick: () => null },
        { label: 'Map', pick: () => { this.game.openMap(); return null; } },
        { label: 'Settings', pick: () => this.options(menu) },
        ...(job ? [{ label: `Leave this job: ${job}`, note: 'Go back to whoever gave it to you to start again.', pick: () => { this.game.leaveJob(); return null; } }] : []),
        ...(lessons === null ? [] : [{ label: lessons ? 'Skip the lessons' : 'Teach me the basics', pick: () => { this.game.teach(!lessons); return null; } }]),
        { label: 'New game', pick: () => this.sure('New game', `This wipes the saved game in ${CITY.name}: cash, coats, jobs done and all.`, menu) },
        { label: `Travel to ${OTHER.name}`, note: `${CITY.name} is saved, and waits for you.`, pick: () => { this.game.travel(); return menu; } },
        { label: 'Save and go to the title', pick: () => { this.game.toTitle(); return menu; } },
      ],
    };
    return menu;
  }

  private sure(title: string, text: string, from: Menu): Menu {
    const menu: Menu = { title: `${title}?`, text, back: () => from, items: [{ label: 'No, go back', pick: () => from }, { label: 'Yes, wipe it', pick: () => { this.game.startOver(); return menu; } }] };
    return menu;
  }

  private options(from: Menu): Menu {
    const menu: Menu = {
      title: 'Settings', text: 'Kept in this browser, apart from the saved game.', back: () => from,
      items: [
        { label: 'Sound', pick: () => this.sound(menu) },
        { label: 'Comfort and display', pick: () => this.comfort(menu) },
        { label: 'Keys and gamepad', pick: () => this.controls(menu) },
        { label: 'Back', pick: () => from },
      ],
    };
    return menu;
  }

  private sound(from: Menu): Menu {
    const { settings, game } = this;
    const slider = (label: string, get: () => number, set: (data: SettingsData, v: number) => void, sample: Channel): MenuItem => {
      const slide = (to: number): void => {
        const v = Math.round(to * STEPS) / STEPS;
        if (v === get()) return;
        settings.change((d) => set(d, v));
        game.sample(sample);
      };
      return { label, bar: get, value: () => String(Math.round(get() * 100)), slide, step: (by) => slide(Math.min(1, Math.max(0, get() + by / STEPS))), pick: () => menu };
    };
    const menu: Menu = {
      title: 'Sound', text: 'Left and right change a volume.', back: () => from,
      items: [
        slider('Everything', () => settings.data.master, (d, v) => { d.master = v; }, 'effects'),
        ...(Object.keys(CHANNELS) as Channel[]).map((c) => slider(CHANNELS[c], () => settings.data.volume[c], (d, v) => { d.volume[c] = v; }, c)),
        { label: 'Back', pick: () => from },
      ],
    };
    return menu;
  }

  private comfort(from: Menu): Menu {
    const { settings } = this;
    const toggle = (key: Toggle, label: string, note: string): MenuItem => {
      const flip = (): void => settings.change((d) => { d[key] = !d[key]; });
      return { label, note, value: () => (settings.data[key] ? 'On' : 'Off'), step: flip, pick: () => { flip(); return menu; } };
    };
    const size = (by: number): void => settings.change((d) => { d.text = SIZES[(SIZES.indexOf(d.text) + by + SIZES.length) % SIZES.length] ?? 'normal'; });
    const festivals = (by: number): void => settings.change((d) => { d.festivals = FESTIVAL_CHOICES[(FESTIVAL_CHOICES.indexOf(d.festivals) + by + FESTIVAL_CHOICES.length) % FESTIVAL_CHOICES.length] ?? 'auto'; });
    const graphics = (by: number): void => settings.change((d) => { d.graphics = GRAPHICS[(GRAPHICS.indexOf(d.graphics) + by + GRAPHICS.length) % GRAPHICS.length] ?? 'auto'; });
    const menu: Menu = {
      title: 'Comfort and display', text: 'Changes show at once.', back: () => from,
      items: [
        this.language(() => menu),
        ...(CITY.look ? [{ label: 'Festivals', note: 'What Delhi is celebrating. The calendar changes with the days of the game.', value: () => festival(settings.data.festivals), step: festivals, pick: () => { festivals(1); return menu; } }] : []),
        { label: 'Text size', value: () => SIZE_NAMES[settings.data.text], step: size, pick: () => { size(1); return menu; } },
        toggle('subtitles', 'Subtitles', 'What people say, in writing.'),
        toggle('shake', 'Screen shake', 'The view jolts with crashes and blasts.'),
        toggle('flashes', 'Flashes', 'Lightning, muzzle flashes and blinking police lamps.'),
        toggle('safeColors', 'Colour-blind markers', 'Marks and gauges in colours that stay apart. Shapes differ either way.'),
        toggle('aimAssist', 'Aim assist', 'Aims at whoever is after you, if you point close enough.'),
        toggle('hints', 'Key list', 'The reminder in the corner.'),
        {
          label: 'Graphics', note: 'Light has no reflections and softer shadows. Automatic turns to it when the picture gets slow.',
          value: () => `${GRAPHICS_NAMES[settings.data.graphics]}${settings.data.graphics === 'auto' ? (settings.data.slow ? ', now light' : ', now full') : ''}`,
          step: graphics, pick: () => { graphics(1); return menu; },
        },
        { label: 'Back', pick: () => from },
      ],
    };
    return menu;
  }

  private controls(from: Menu): Menu {
    const { settings, input } = this;
    let asking: Action | null = null;
    const names = (action: Action): string => {
      if (asking === action) return 'Press something';
      const { keys, pad } = settings.data.bindings[action];
      return `${[...new Set(keys.map(keyName))].join(' or ') || 'no key'}  /  ${[...new Set(pad.map(padName))].join(' or ') || 'no button'}`;
    };
    const ask = (action: Action): void => {
      asking = action;
      menu.text = `Press a key, a mouse button or a gamepad button for "${NAMES[action]}". Escape leaves it as it was.`;
      input.listen((press) => {
        asking = null;
        menu.text = STANDARD;
        if (!press) return;
        settings.change((d) => {
          const name = 'key' in press ? keyName(press.key) : padName(press.button), swapped = assign(d.bindings, action, press);
          menu.text = swapped === null ? `${name} cannot be used for that.`
            : swapped.length > 0 ? `${name} now does "${NAMES[action]}". "${swapped.map((a) => NAMES[a]).join('", "')}" took the old one.` : `${name} now does "${NAMES[action]}".`;
        });
      });
    };
    const STANDARD = 'Pick a line, then press what you would like instead. Arrow keys and Enter always work the menus.';
    const menu: Menu = {
      title: 'Keys and gamepad', text: STANDARD, dense: true, back: () => from,
      items: [
        ...(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).flatMap((group) => (Object.keys(ACTIONS[group]) as Action[]).map((action): MenuItem => ({
          label: `${NAMES[action]}, ${GROUPS[group]}`, value: () => names(action), pick: () => { ask(action); return menu; },
        }))),
        { label: 'Put everything back as it was', pick: () => { settings.change((d) => { d.bindings = standardBindings() satisfies Bindings; }); menu.text = 'All keys and buttons are back to standard.'; return menu; } },
        { label: 'Back', pick: () => from },
      ],
    };
    return menu;
  }
}
