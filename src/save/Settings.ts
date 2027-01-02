import { readBindings, standardBindings, type Bindings } from '../core/Bindings';
import { TONGUES, type Tongue } from '../core/Tongue';
import { FESTIVAL_CHOICES, type FestivalChoice } from '../world/Festivals';
import { upgrade, type Migrations, type Shelf } from './Save';

export const SETTINGS_VERSION = 2;
const KEY = 'monsoon-mile.settings';

/** Every sound belongs to one of these, and each has its own slider. */
export const CHANNELS = { vehicles: 'Engines and tyres', weather: 'Rain and thunder', effects: 'Effects', sirens: 'Sirens', radio: 'Radio', voices: 'Voices', places: 'Streets and holy places' } as const;
export type Channel = keyof typeof CHANNELS;
export const TEXT_SIZES = { normal: 1, large: 1.2, largest: 1.4 } as const;
export type TextSize = keyof typeof TEXT_SIZES;
export const GRAPHICS = ['auto', 'full', 'light'] as const;
export type Graphics = (typeof GRAPHICS)[number];

export interface SettingsData {
  version: typeof SETTINGS_VERSION;
  /** 0 to 1 each. */
  master: number;
  volume: Record<Channel, number>;
  shake: boolean;
  flashes: boolean;
  subtitles: boolean;
  text: TextSize;
  language: Tongue;
  /** What Delhi celebrates: whatever the calendar says, or the same every day. */
  festivals: FestivalChoice;
  /** Marks and gauges in colours that stay apart for colour-blind eyes. */
  safeColors: boolean;
  aimAssist: boolean;
  /** The list of keys in the corner. */
  hints: boolean;
  /** Light leaves out reflections and half the shadow detail. Auto turns to it when frames come too slowly. */
  graphics: Graphics;
  /** What auto has settled on, so that a slow computer starts light the next time. */
  slow: boolean;
  /** Which station is tuned in. 0 is off. */
  station: number;
  bindings: Bindings;
}

export const standardSettings = (): SettingsData => ({
  version: SETTINGS_VERSION, master: 0.8, volume: { vehicles: 0.7, weather: 0.7, effects: 0.8, sirens: 0.6, radio: 0.6, voices: 0.7, places: 0.7 },
  shake: true, flashes: true, subtitles: true, text: 'normal', language: 'en', festivals: 'auto', safeColors: false, aimAssist: false, hints: true, graphics: 'auto', slow: false, station: 1, bindings: standardBindings(),
});

const MIGRATIONS: Migrations = {
  1: ({ light, ...rest }) => ({ ...rest, graphics: light === true ? 'light' : 'auto' }),
};

/** Checks a stored file entry by entry. Whatever cannot be used goes back to its standard value. */
export function readSettings(raw: unknown): SettingsData {
  const s = upgrade(raw, SETTINGS_VERSION, MIGRATIONS), base = standardSettings(), volume = (typeof s['volume'] === 'object' && s['volume'] !== null ? s['volume'] : {}) as Record<string, unknown>;
  const share = (v: unknown, otherwise: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : otherwise);
  const yes = (key: 'shake' | 'flashes' | 'subtitles' | 'safeColors' | 'aimAssist' | 'hints' | 'slow'): boolean => (typeof s[key] === 'boolean' ? s[key] : base[key]);
  return {
    version: SETTINGS_VERSION, master: share(s['master'], base.master),
    volume: Object.fromEntries((Object.keys(CHANNELS) as Channel[]).map((c) => [c, share(volume[c], base.volume[c])])) as Record<Channel, number>,
    shake: yes('shake'), flashes: yes('flashes'), subtitles: yes('subtitles'), safeColors: yes('safeColors'), aimAssist: yes('aimAssist'), hints: yes('hints'), slow: yes('slow'),
    graphics: GRAPHICS.find((g) => g === s['graphics']) ?? base.graphics,
    text: typeof s['text'] === 'string' && Object.hasOwn(TEXT_SIZES, s['text']) ? (s['text'] as TextSize) : base.text,
    language: typeof s['language'] === 'string' && Object.hasOwn(TONGUES, s['language']) ? (s['language'] as Tongue) : base.language,
    festivals: FESTIVAL_CHOICES.find((f) => f === s['festivals']) ?? base.festivals,
    station: Number.isInteger(s['station']) && (s['station'] as number) >= 0 && (s['station'] as number) < 16 ? (s['station'] as number) : base.station,
    bindings: readBindings(s['bindings']),
  };
}

/** The player's preferences. Kept apart from the saved game, so starting over does not lose them. */
export class Settings {
  readonly data: SettingsData;
  private readonly listeners: ((data: SettingsData) => void)[] = [];

  constructor(private readonly shelf: Shelf | null) {
    let data = standardSettings();
    try {
      const text = shelf?.getItem(KEY);
      if (text) data = readSettings(JSON.parse(text));
    } catch {
      // Unreadable preferences are worth less than a game that starts.
    }
    this.data = data;
  }

  /** Calls back now, and after every change. */
  watch(listener: (data: SettingsData) => void): void {
    this.listeners.push(listener);
    listener(this.data);
  }

  change(edit: (data: SettingsData) => void): void {
    edit(this.data);
    for (const listener of this.listeners) listener(this.data);
    try {
      this.shelf?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // Full or forbidden: the change still holds until the page closes.
    }
  }
}
