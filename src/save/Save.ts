import { CITY } from '../data/city';
import { COATS } from '../data/wardrobe';
import { TOOLS } from '../combat/Arsenal';
import { FLEET, MISSIONS } from '../missions/MissionData';
import type { Checkpoint } from '../missions/Missions';
import { RACES } from '../missions/Races';
import { LANTERNS } from '../missions/Lanterns';
import { LESSONS } from '../missions/Lessons';
import { RELIC_IDS } from '../missions/Relics';
import { SHOPS, type Kept } from '../missions/Shops';
import { vehicleSpec } from '../vehicles/VehicleData';
import { WEATHERS, type WeatherId } from '../world/Sky';

export const VERSION = 3;
/** One saved game for each city. The first one keeps the name it always had. */
const KEY = CITY.id === 'kesar' ? 'monsoon-mile.save' : `monsoon-mile.save.${CITY.id}`;

/** Everything worth keeping between visits. */
export interface SaveData {
  version: typeof VERSION;
  cash: number;
  coat: string;
  coats: string[];
  at: [number, number, number];
  hour: number;
  weather: WeatherId;
  tools: Record<string, [loaded: number, spare: number]>;
  missions: string[];
  /** The mission under way, and where to pick it up. */
  checkpoint: Checkpoint | null;
  lanterns: number[];
  houses: string[];
  kept: Record<string, Kept>;
  upgrades: Record<string, Record<string, number>>;
  races: Record<string, { place: number; seconds: number }>;
  fares: number;
  /** A place she marked on the map. */
  pin: [number, number] | null;
  /** Lessons she has had. */
  taught: string[];
  /** Days gone by, which decides the festivals. */
  day: number;
  /** Keepsakes found, sights photographed and holy places visited, by name, and lunches delivered. */
  relics: string[];
  photos: string[];
  visited: string[];
  lunches: number;
}

export type Raw = Record<string, unknown>;

/** Each entry turns a save of that version into one of the next. Raise VERSION and add an entry whenever the shape changes. */
export type Migrations = Record<number, (old: Raw) => Raw>;
const MIGRATIONS: Migrations = {
  // Whoever played before there were lessons does not need them.
  1: (old) => ({ ...old, pin: null, taught: LESSONS.map((l) => l.id) }),
  2: (old) => ({ ...old, day: 0, relics: [], photos: [], visited: [], lunches: 0 }),
};

/** Brings an older save up to date, one version at a time. */
export function upgrade(raw: unknown, to: number, migrations: Migrations): Raw {
  let save = object(raw);
  if (!save) throw new Error('Not a saved game');
  const from = Number(save['version']);
  if (!Number.isInteger(from) || from < 1 || from > to) throw new Error(`Cannot read a save of version ${String(save['version'])}`);
  for (let v = from; v < to; v++) {
    const change = migrations[v];
    if (!change) throw new Error(`No way on from version ${v}`);
    save = { ...change(save), version: v + 1 };
  }
  return save;
}

/** Where the text is kept. The browser's localStorage, or a stand-in for tests. */
export interface Shelf {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Reads and writes the one saved game. A save it cannot read is set aside, never destroyed. */
export class Saves {
  private closed = false;

  constructor(private readonly shelf: Shelf) {}

  /** Nothing more is written, so an erased save stays erased while the page goes away. */
  close(): void {
    this.closed = true;
  }

  load(): SaveData | null {
    let text: string | null = null;
    try {
      text = this.shelf.getItem(KEY);
      return text === null ? null : read(JSON.parse(text));
    } catch {
      if (text !== null) this.setAside(text);
      return null;
    }
  }

  /** False when the browser will not store anything. */
  store(data: SaveData): boolean {
    if (this.closed) return false;
    try {
      this.shelf.setItem(KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  erase(): void {
    try {
      this.shelf.removeItem(KEY);
    } catch {
      // A browser that refuses to store anything has nothing to erase.
    }
  }

  private setAside(text: string): void {
    try {
      this.shelf.setItem(`${KEY}.unreadable`, text);
    } catch {
      // Full or forbidden. The original is still under its own name until the next save.
    }
  }
}

/** Checks every part of a save, whatever its version. Throws if it is not a save at all. */
export function read(raw: unknown): SaveData {
  const s = upgrade(raw, VERSION, MIGRATIONS), coat = (id: unknown): id is string => COATS.some((c) => c.id === id), coats = list(s['coats']).filter(coat), at = numbers(s['at'], 3);
  if (!at) throw new Error('A save without a place');
  return {
    version: VERSION,
    cash: Math.max(0, Math.round(number(s['cash'], 0))),
    coat: coat(s['coat']) ? s['coat'] : 'mustard',
    coats: coats.length > 0 ? coats : ['mustard'],
    at: at as [number, number, number],
    hour: Math.min(23.99, Math.max(0, number(s['hour'], 7))),
    weather: WEATHERS.find((w) => w === s['weather']) ?? 'drizzle',
    tools: entries(s['tools'], (id, v) => TOOLS.some((t) => t.id === id) && (numbers(v, 2) as [number, number] | null)),
    missions: list(s['missions']).filter((id): id is string => MISSIONS.some((m) => m.id === id)),
    checkpoint: checkpoint(s['checkpoint']),
    lanterns: list(s['lanterns']).filter((n): n is number => typeof n === 'number' && LANTERNS[n] !== undefined),
    houses: list(s['houses']).filter((id): id is string => SHOPS.some((h) => h.kind === 'house' && h.id === id)),
    kept: entries(s['kept'], (id, v) => SHOPS.some((h) => h.id === id && h.bay) && kept(v)),
    upgrades: entries(s['upgrades'], (id, v) => known(id) && entries(v, (_, n) => typeof n === 'number' && n > 0 && Math.min(3, Math.floor(n)))),
    races: entries(s['races'], (id, v) => {
      const r = object(v);
      return RACES.some((x) => x.id === id) && r !== null && { place: number(r['place'], 4), seconds: number(r['seconds'], 999) };
    }),
    fares: Math.max(0, number(s['fares'], 0)),
    pin: numbers(s['pin'], 2) as [number, number] | null,
    taught: list(s['taught']).filter((id): id is string => LESSONS.some((l) => l.id === id)),
    day: Math.max(0, Math.floor(number(s['day'], 0))),
    relics: list(s['relics']).filter((id): id is string => RELIC_IDS.some((r) => r === id)),
    photos: names(s['photos']),
    visited: names(s['visited']),
    lunches: Math.max(0, number(s['lunches'], 0)),
  };
}

function checkpoint(raw: unknown): Checkpoint | null {
  const c = object(raw), spec = MISSIONS.find((m) => m.id === c?.['mission']), at = numbers(c?.['at'], 3), step = c?.['step'];
  if (!c || !spec || !at || typeof step !== 'number' || !spec.steps[step]) return null;
  const clock = object(c['clock']), ours = (id: unknown): id is string => FLEET.some((f) => f.id === id);
  return {
    mission: spec.id, step, at: at as [number, number, number], heading: number(c['heading'], 0), ride: ours(c['ride']) ? c['ride'] : null,
    clock: clock && typeof clock['name'] === 'string' ? { name: clock['name'], left: number(clock['left'], 60) } : null, cargo: number(c['cargo'], 100),
    fleet: list(c['fleet']).flatMap((f) => {
      const o = object(f), place = numbers(o?.['at'], 2);
      return o && place && ours(o['id']) ? [{ id: o['id'], at: place as [number, number], heading: number(o['heading'], 0) }] : [];
    }),
  };
}

/** Names of places. One that is no longer there does no harm. */
const names = (v: unknown): string[] => [...new Set(list(v).filter((n): n is string => typeof n === 'string' && n.length < 80))];
const known = (model: string): boolean => {
  try {
    return vehicleSpec(model) !== undefined;
  } catch {
    return false;
  }
};
const kept = (v: unknown): Kept | false => {
  const o = object(v), model = o?.['model'], color = o?.['color'];
  return typeof model === 'string' && known(model) && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) && { model, color };
};
const object = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const number = (v: unknown, otherwise: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : otherwise);
const numbers = (v: unknown, count: number): number[] | null => (Array.isArray(v) && v.length === count && v.every((n) => Number.isFinite(n)) ? (v as number[]) : null);
/** Keeps the entries that pass, in their checked form. */
const entries = <T>(v: unknown, check: (key: string, value: unknown) => T | false | null): Record<string, T> =>
  Object.fromEntries(Object.entries(object(v) ?? {}).flatMap(([k, x]) => {
    const good = check(k, x);
    return good === false || good === null ? [] : [[k, good]];
  }));
