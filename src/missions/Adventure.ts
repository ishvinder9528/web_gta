import type { Guests } from '../ai/StreetLife';
import { addPerson, type Disc } from '../ai/Obstacles';
import type { Vec3 } from '../core/math';
import { COATS } from '../data/wardrobe';
import type { SaveData } from '../save/Save';
import { VERSION } from '../save/Save';
import type { Vehicle, VehicleControls } from '../vehicles/Vehicle';
import type { Pair } from '../world/Kit';
import type { GroundMap } from '../world/town/GroundMap';
import { Cast, type Extra } from './Cast';
import { Fares } from './Fares';
import { Fleet } from './Fleet';
import { Guide } from './Guide';
import { Lanterns } from './Lanterns';
import type { Menu } from './Menu';
import { Lessons } from './Lessons';
import { castMember, type ItemKind } from './MissionData';
import { Missions } from './Missions';
import { RACES, Races } from './Races';
import { Shops } from './Shops';
import { Stage, type Mark, type Meter, type Setting } from './Stage';
import { Devotions } from './Devotions';
import { MetroRide } from './MetroRide';
import { Cinema } from './Cinema';
import { Photos } from './Photos';
import { Relics } from './Relics';
import { Talk } from './Talk';
import { Tiffins } from './Tiffins';
import { Tapris } from './Tapris';

const TALK_REACH = 2.8;
/** Close enough to a place she marked herself. */
const ARRIVED = 12;
/** Seconds between saves when nothing else calls for one. */
const SAVE_EVERY = 20;

/** Paint is the renderer's business. */
export interface Painter {
  colorOf(v: Vehicle): string;
  repaint(v: Vehicle, color: string): void;
}

/** Everything there is to do in town: the story, the side jobs and the shops. Works without anything being drawn. */
export class Adventure implements Guests {
  readonly talk: Talk;
  readonly fleet: Fleet;
  readonly missions: Missions;
  readonly fares: Fares;
  readonly races: Races;
  readonly lanterns: Lanterns;
  readonly shops: Shops;
  readonly tapris: Tapris;
  readonly metro: MetroRide;
  readonly cinema: Cinema;
  readonly devotions: Devotions;
  readonly relics: Relics;
  readonly photos: Photos;
  readonly tiffins: Tiffins;
  readonly lessons: Lessons;
  /** Open over the game, which stands still meanwhile. */
  menu: Menu | null = null;
  /** A place she marked on the map herself. */
  pin: Pair | null = null;
  readonly guide: Guide;
  /** Where the line on the maps leads, looked up a few times a second. */
  private aim: Pair | null = null;
  private lookIn = 0;
  private readonly stage: Stage;
  private readonly cast: Cast;
  /** Where she last had solid ground under her, which is where a saved game puts her back. */
  private dry: Vec3;
  /** Set by anything worth keeping. */
  private saveIn = SAVE_EVERY;

  constructor(private readonly world: Setting, pool: readonly Vehicle[], map: GroundMap, painter: Painter, private readonly save: (data: SaveData) => void = () => undefined) {
    const { events, life, physics, damage, waterAt, zoya } = world;
    this.dry = { ...zoya.here };
    this.talk = new Talk(events);
    this.fleet = new Fleet(pool, life.lanes, map, physics, events, damage, waterAt);
    this.stage = new Stage(world, this.fleet, this.talk);
    this.guide = new Guide(life.lanes);
    this.cast = new Cast(physics, (x, z) => life.heightAt(x, z));
    life.guests = this;
    this.missions = new Missions(this.stage);
    this.fares = new Fares(this.stage);
    this.races = new Races(this.stage);
    this.shops = new Shops(this.stage, (v) => painter.colorOf(v), (v, color) => painter.repaint(v, color));
    this.tapris = new Tapris(this.stage);
    this.lanterns = new Lanterns(this.stage, (id) => this.shops.coats.add(id));
    this.metro = new MetroRide(this.stage);
    this.cinema = new Cinema(this.stage);
    this.devotions = new Devotions(this.stage);
    this.relics = new Relics(this.stage, life.streets?.map, (id) => this.shops.coats.add(id));
    this.photos = new Photos(this.stage);
    this.tiffins = new Tiffins(this.stage);
    events.on('player:released', () => this.tiffins.stop());
    this.lessons = new Lessons(this.stage);
    events.on('mission:failed', () => { this.menu = null; });
    for (const worth of ['mission:passed', 'mission:step', 'cash:earned', 'cash:spent', 'player:coat', 'player:released'] as const) events.on(worth, () => { this.saveIn = Math.min(this.saveIn, 0.2); });
    zoya.coat = Math.max(0, zoya.coat);
  }

  // Guests of the street

  get people(): Extra[] {
    return [...this.cast.people, ...this.fares.waiting];
  }

  controlsFor(vehicle: Vehicle): VehicleControls | null {
    return this.fleet.controlsFor(vehicle);
  }

  driverOf(vehicle: Vehicle): number | null {
    return this.fleet.driverOf(vehicle);
  }

  addTo(discs: Disc[]): void {
    for (const p of this.people) addPerson(discs, p, p, 0, 0);
  }

  step(dt: number, here: Vec3, eye: Vec3, near: readonly Vehicle[], driven: Vehicle | null, discs: readonly Disc[]): void {
    const { missions, fares, races, world: { zoya } } = this;
    this.talk.step(dt);
    const wet = this.stage.travels('boat') || this.world.player.state === 'swim';
    if (!wet) this.dry = { x: here.x, y: here.y, z: here.z };
    this.cast.speak(this.talk.current?.who ?? null);
    this.fleet.step(dt, here, eye, near, driven, discs);
    missions.step(dt);
    if (missions.running || races.running || fares.onDuty) this.tiffins.stop();
    if (missions.running || races.running) fares.stop();
    fares.step(dt);
    races.step(dt);
    this.lanterns.step();
    this.tapris.step(dt);
    this.devotions.step(dt);
    this.relics.step();
    this.photos.step(dt);
    this.tiffins.step(dt);
    if (this.pin && this.stage.away(...this.pin) < ARRIVED) {
      this.pin = null;
      this.stage.news('Here you are');
    }
    this.lessons.step(dt, missions.running !== null || races.running !== null || fares.fare !== null, this.pin !== null);
    this.lead(dt);
    // Not before she has come round, or the choice would hide what happened to her.
    if (missions.failed && !zoya.fate && !this.menu) this.menu = this.afterFailure();
    this.saveIn -= dt;
    if (this.saveIn <= 0 && !zoya.fate) {
      this.saveIn = SAVE_EVERY;
      this.save(this.snapshot());
    }
  }

  /** Marks a place to go to, or none. */
  setPin(at: Pair | null): void {
    this.pin = at;
    this.lead(0);
  }

  /** Her own mark comes before the job, as she has just asked for it. Boats find their own way. */
  private lead(dt: number): void {
    const { stage, stage: { here, ride } } = this;
    this.lookIn -= dt;
    if (this.lookIn <= 0 || dt === 0) {
      this.lookIn = 0.25;
      const main = stage.travels('boat') ? undefined : this.marks.find((m) => m.main && (m.kind === 'pin' || m.kind === 'goal' || m.kind === 'item' || m.kind === 'fare'));
      this.aim = main ? [main.x, main.z] : null;
    }
    this.guide.step(dt, here.x, here.z, ride?.heading ?? null, this.aim);
  }

  // What the interact button does

  /** The most fitting thing to do here, or null. */
  private get deed(): { text: string; act(): void } | null {
    const { missions, races, fares, shops, stage, talk } = this;
    if (this.world.zoya.fate) return null;
    const { task } = missions.running ?? {}, prompt = task?.prompt?.();
    if (prompt) return { text: prompt, act: () => task?.act?.() };
    const giver = stage.ride || races.running ? null : this.cast.people.find((p) => stage.away(p.x, p.z) < TALK_REACH), offer = giver && missions.offerFrom(giver.id);
    if (giver && offer) return { text: `${castMember(giver.id).name}: ${offer.name}`, act: () => missions.start(offer.id) };
    if (talk.current && missions.running && !missions.running.task) return { text: 'Skip', act: () => { talk.skip(); } };
    const race = missions.running ? null : races.here;
    if (race) return { text: `Race the ${race.name}, Rs ${race.fee}`, act: () => { races.start(race); } };
    const shop = races.running ? null : shops.here;
    if (shop) return { text: shops.prompt(shop), act: () => { this.menu = shops.open(shop); } };
    const fare = missions.running || races.running ? '' : fares.prompt();
    if (fare) return { text: fare, act: () => fares.toggle() };
    if (!races.running) {
      const { metro, devotions, photos, tiffins } = this, busy = missions.running !== null, station = metro.here;
      if (station) return { text: `${station.name} Metro`, act: () => { this.menu = metro.open(station, tiffins.running); } };
      const theatre = busy || tiffins.running ? null : this.cinema.here;
      if (theatre) return { text: theatre.name, act: () => { this.menu = this.cinema.open(theatre); } };
      const kitchen = busy ? null : tiffins.here;
      if (kitchen) return { text: 'Carry a round of lunches', act: () => { tiffins.start(kitchen); } };
      const devotion = devotions.here;
      if (devotion) return { text: devotions.prompt(devotion), act: () => devotions.take(devotion) };
      const sight = busy ? null : photos.here;
      if (sight) return { text: `Photograph ${sight.name}`, act: () => photos.take(sight) };
    }
    const treat = races.running ? null : this.tapris.here;
    if (treat) return { text: this.tapris.prompt(treat), act: () => this.tapris.take(treat) };
    return talk.current ? { text: '', act: () => { talk.skip(); } } : null;
  }

  prompt(): string {
    return this.deed?.text ?? '';
  }

  /** False when there was nothing to do, so the button is free for something else. */
  act(): boolean {
    const { deed } = this;
    deed?.act();
    return deed !== null;
  }

  /** Everyone waits for the flag. */
  get held(): boolean {
    return this.races.held;
  }

  // What to show

  get objective(): { title: string; text: string; note: string } | null {
    return this.missions.objective ?? this.races.objective() ?? this.fares.objective() ?? this.tiffins.objective();
  }

  get marks(): Mark[] {
    const { missions, races, fares, stage } = this, job = [...missions.marks, ...races.marks(), ...fares.marks(), ...this.tiffins.marks()];
    if (this.pin) job.unshift(stage.mark(...this.pin, 'pin', 'Your mark', 4));
    if (missions.running || races.running) return [...job, ...this.metro.marks];
    const open = missions.open, givers = this.cast.people.filter((p) => open.some((m) => m.giver === p.id));
    return [
      ...job, ...givers.map((p, i) => stage.mark(p.x, p.z, 'story', castMember(p.id).name, 1.5, i === 0 && job.length === 0)),
      ...this.shops.marks, ...this.metro.marks, ...this.cinema.marks, ...(this.tiffins.running ? [] : this.tiffins.kitchens), ...RACES.map((r) => stage.mark(...r.start, 'race', r.name, 4, false)),
    ];
  }

  get meters(): Meter[] {
    return this.missions.meters;
  }

  get clock(): { name: string; left: number; share: number } | null {
    return this.missions.clock ?? this.fares.clock() ?? this.tiffins.clock();
  }

  get items(): { kind: ItemKind; x: number; z: number }[] {
    return this.missions.running?.task?.items?.() ?? [];
  }

  get events(): Setting['events'] {
    return this.world.events;
  }

  get here(): Vec3 {
    return this.world.zoya.here;
  }

  heightAt(x: number, z: number): number {
    return this.stage.heightAt(x, z);
  }

  private afterFailure(): Menu | null {
    const { missions } = this, { failed } = missions;
    if (!failed) return null;
    const { spec, reason, checkpoint } = failed, leave = (): null => {
      missions.abandon();
      return null;
    };
    const go = (fromStart: boolean) => (): null => {
      missions.retry(fromStart);
      return null;
    };
    return {
      title: spec.name, text: reason,
      items: [
        ...(checkpoint.step > 0 ? [{ label: 'Try again from here', note: spec.steps[checkpoint.step]?.text ?? '', pick: go(false) }] : []),
        { label: 'Start again', pick: go(true) }, { label: 'Leave it for now', pick: leave },
      ],
      back: leave,
    };
  }

  // Saving

  snapshot(): SaveData {
    const { world: { zoya, sky, life }, missions, shops } = this;
    // Out of a vehicle she needs room to stand, so to the nearest pavement.
    const at = (this.stage.ride && life.pavements.nearest(this.dry.x, this.dry.z)) || this.dry;
    return {
      version: VERSION, cash: zoya.cash, coat: COATS[zoya.coat]?.id ?? 'mustard', coats: [...shops.coats], at: [at.x, at.y, at.z], hour: sky.hour, weather: sky.weather,
      tools: life.combat.arsenal.contents, missions: [...missions.done], checkpoint: missions.running?.checkpoint ?? missions.failed?.checkpoint ?? null,
      lanterns: [...this.lanterns.found], houses: [...shops.houses], kept: shops.kept, upgrades: structuredClone(shops.upgrades) as Record<string, Record<string, number>>,
      races: structuredClone(this.races.best), fares: this.fares.carried, pin: this.pin, taught: [...this.lessons.taught],
      day: sky.day, relics: [...this.relics.found], photos: [...this.photos.taken], visited: [...this.devotions.visited], lunches: this.tiffins.delivered,
    };
  }

  /** Puts a saved game back. `keep` stands the vehicles she had parked outside her houses. */
  restore(data: SaveData, keep: (house: string) => Vehicle | null = () => null): void {
    const { world: { zoya, sky, life }, missions, shops, stage } = this, [x, y, z] = data.at;
    zoya.cash = data.cash;
    zoya.coat = Math.max(0, COATS.findIndex((c) => c.id === data.coat));
    for (const c of data.coats) shops.coats.add(c);
    sky.hour = data.hour;
    sky.day = data.day;
    for (const r of data.relics) this.relics.found.add(r);
    for (const p of data.photos) this.photos.taken.add(p);
    for (const v of data.visited) this.devotions.visited.add(v);
    this.tiffins.delivered = data.lunches;
    sky.turn(data.weather, true);
    life.combat.arsenal.contents = data.tools;
    for (const m of data.missions) missions.done.add(m);
    for (const i of data.lanterns) this.lanterns.found.add(i);
    for (const h of data.houses) shops.houses.add(h);
    for (const h of Object.keys(data.kept)) {
      const v = keep(h);
      if (v && shops.houses.has(h)) shops.bays.set(h, v);
    }
    Object.assign(shops.upgrades, structuredClone(data.upgrades));
    Object.assign(this.races.best, structuredClone(data.races));
    this.fares.carried = data.fares;
    this.pin = data.pin;
    for (const l of data.taught) this.lessons.taught.add(l);
    stage.arrive({ x, y: y + 0.03, z }, 0, null);
    if (!data.checkpoint) return;
    const { checkpoint } = data;
    const leave = (): null => null;
    this.menu = {
      title: 'Welcome back', text: 'You were in the middle of something.', back: leave,
      items: [{ label: 'Carry on', note: missions.nameOf(checkpoint), pick: () => { missions.resume(checkpoint); return null; } }, { label: 'Leave it for now', pick: leave }],
    };
  }
}
