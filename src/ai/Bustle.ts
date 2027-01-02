import { outfitNamed } from '../characters/PeopleArt';
import type { EventBus } from '../core/EventBus';
import type { Vec3 } from '../core/math';
import type { Rng } from '../core/Rng';
import { CITY } from '../data/city';
import cfg from '../data/delhi/bustle.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Vehicle } from '../vehicles/Vehicle';
import type { Streets } from '../world/Area';
import { celebrating, festivalNews, type Festival, type FestivalChoice } from '../world/Festivals';
import { Animals } from './Animals';
import { actor, Column, Cricket, keep, type Actor, type Carried, type Member } from './Gatherings';
import { spot, type Lane, type LaneGraph } from './LaneGraph';
import { addPerson, type Disc } from './Obstacles';
import { Path } from './Path';
import type { PavementGraph } from './PavementGraph';
import type { Traffic } from './Traffic';

/** What the streets need to know to keep busy. */
export interface Moment {
  here: Vec3;
  eye: Vec3;
  onFoot: boolean;
  near: readonly Vehicle[];
  rain: number;
  hour: number;
  day: number;
}

const WEDDING = cfg.wedding, PARADE = cfg.parade;
const within = (a: { x: number; z: number }, x: number, z: number, reach: number): boolean => Math.abs(a.x - x) < reach && Math.abs(a.z - z) < reach;

/** Everything in the streets of Delhi that is neither traffic nor somebody on their way somewhere. */
export class Bustle {
  readonly animals: Animals;
  /** Everyone with a part to play at the moment. */
  readonly actors: Actor[] = [];
  readonly games: Cricket[] = [];
  wedding: Column | null = null;
  parade: Column | null = null;
  festival: Festival | null = null;
  choice: FestivalChoice = 'auto';
  /** What was celebrated when anybody last said so. */
  private told: Festival | null = null;
  private weddingIn: number;
  private readonly queues: { lane: Lane; s: number; x: number; z: number; waiting: Actor[]; back: number }[] = [];
  private noiseIn = 0;
  private readonly wear: Record<'boys' | 'queue' | 'dancers' | 'band' | 'groom' | 'guard', number[]>;

  constructor(private readonly streets: Streets, physics: PhysicsWorld, private readonly lanes: LaneGraph, private readonly pavements: PavementGraph, private readonly traffic: Traffic, private readonly events: EventBus, private readonly rng: Rng, private readonly board: (at: { x: number; y: number; z: number; heading: number; outfit: number }) => void) {
    this.animals = new Animals(pavements, physics, events, rng, streets.styleAt ?? (() => ''));
    const names = (...list: string[]): number[] => list.map(outfitNamed).filter((n) => n >= 0);
    this.wear = {
      boys: names('Student', 'Kurta', 'Delivery rider', 'College girl', 'Salwar'), queue: names('Office', 'Saree', 'Uncle', 'Student', 'Salwar', 'Kurta'),
      dancers: names('Saree red', 'Kurta', 'Saree peacock', 'Nehru jacket', 'Salwar pink', 'Sardar ji', 'Saree purple', 'Uncle'), band: names('Band'), groom: names('Groom'), guard: names('Guard'),
    };
    this.weddingIn = rng.range(25, 60);
    for (const { x, z, edge, forward, wait } of streets.busStops ?? []) {
      const lane = lanes.lanes.find((l) => l.edge === edge && l.junction.id === (forward ? edge.data.to : edge.data.from));
      if (!lane) continue;
      const s = lane.path.nearest(x, z);
      traffic.callAt(lane, s);
      const facesRoad = Math.atan2(x - wait[0], z - wait[1]);
      this.queues.push({ lane, s, x, z, back: 0, waiting: Array.from({ length: cfg.bus.queue }, (_, i) => actor(rng.pick(this.wear.queue), wait[0] + Math.cos(facesRoad) * (i - 1) * 0.9, wait[1] - Math.sin(facesRoad) * (i - 1) * 0.9, facesRoad, 0.16)) });
    }
    events.on('bus:stopped', ({ x, z }) => this.boarding(x, z));
    for (const bad of ['shot:fired', 'vehicle:exploded', 'crime:committed'] as const) events.on(bad, ({ x, z }) => this.scatter(x, z));
  }

  addTo(discs: Disc[]): void {
    this.animals.addTo(discs);
    for (const a of this.actors) if (!a.hollow) addPerson(discs, a, a, 0, 0, a.holds === 'horse' ? 0.6 : 0.3);
  }

  clear(): void {
    this.animals.clear();
    this.endWedding();
    this.weddingIn = this.rng.range(20, 50);
    this.games.length = this.actors.length = 0;
  }

  step(dt: number, now: Moment): void {
    const { here, eye, onFoot, near, hour, day } = now;
    this.festival = celebrating(day, hour, this.choice);
    if (this.festival !== this.told) {
      this.told = this.festival;
      if (this.festival) this.events.emit('news', { text: festivalNews(this.festival) });
    }
    this.animals.step(dt, here, eye, onFoot, near);
    this.playCricket(dt, now);
    this.march(dt, now);
    this.marry(dt, now);
    const { actors } = this;
    actors.length = 0;
    for (const g of this.games) actors.push(...g.players);
    for (const c of [this.wedding, this.parade]) if (c) for (const m of c.members) actors.push(m.actor);
    for (const q of this.queues) if (q.back <= 0) {
      if (!within(q, here.x, here.z, 60)) continue;
      for (const a of q.waiting) {
        keep(a);
        a.beat += dt * 0.5;
      }
      actors.push(...q.waiting);
    } else q.back -= dt;
  }

  // Buses

  /** Whoever was waiting gets on, and two people get off. */
  private boarding(x: number, z: number): void {
    const q = this.queues.find((o) => Math.hypot(o.x - x, o.z - z) < 9), first = q?.waiting[0];
    if (!q || !first || q.back > 0) return;
    q.back = cfg.bus.again;
    for (const a of q.waiting) a.outfit = this.rng.pick(this.wear.queue);
    for (const k of [0, 1]) this.board({ x: first.x + k, y: first.y, z: first.z, heading: 0, outfit: this.rng.pick(this.wear.queue) });
  }

  // Cricket

  private playCricket(dt: number, { here, rain, hour }: Moment): void {
    const c = cfg.cricket, fine = rain < c.rainMost && hour > c.from && hour < c.to;
    for (const g of this.streets.grounds ?? []) {
      const i = this.games.findIndex((p) => p.ground === g), near = within({ x: g.at[0], z: g.at[1] }, here.x, here.z, c.near);
      if (i >= 0 && (!near || !fine)) this.games.splice(i, 1);
      else if (i < 0 && near && fine) this.games.push(new Cricket(g, this.wear.boys, this.rng, (name, x, z) => this.events.emit('place:noise', { name, x, z })));
    }
    for (const g of this.games) g.step(dt);
  }

  // Weddings

  private marry(dt: number, { here, eye, hour }: Moment): void {
    if (this.wedding) {
      this.wedding.step(dt);
      const lead = this.wedding.members[0]?.actor;
      if (this.wedding.done || !lead || !within(lead, here.x, here.z, 95)) this.endWedding();
      return;
    }
    this.weddingIn -= dt;
    if (this.weddingIn > 0 || hour < WEDDING.from || hour > WEDDING.to) return;
    this.weddingIn = 8;
    const roads = this.lanes.lanes.filter((l) => {
      if (l.edge.kind.pavement < 2.4 || l.path.length < 85 || l.edge.data.bridge) return false;
      const a = l.path.at(6, this.at);
      return within(a, here.x, here.z, WEDDING.near) && Math.hypot(a.x - eye.x, a.z - eye.z) > cfg.unseen + 4;
    });
    if (roads.length === 0) return;
    const lane = this.rng.pick(roads), out = lane.edge.kind.width * (0.5 - lane.rule.offset) + lane.edge.kind.pavement * 0.56;
    this.wedding = new Column(this.party(out), lane.path, WEDDING.pace, false, (x, z) => this.pavements.heightAt(x, z, 0), 16);
    this.weddingIn = this.rng.range(...(WEDDING.every as [number, number]));
  }

  private readonly at = spot();

  /** Lamps, a brass band, the dancing relatives, and at last the groom, who is not enjoying the horse. */
  private party(out: number): Member[] {
    const list: Member[] = [], add = (outfit: number, clip: Actor['clip'], back: number, left: number, does: Member['does'], holds: Carried | null = null): Actor => {
      const a = actor(outfit, 0, 0);
      Object.assign(a, { clip, holds });
      list.push({ actor: a, back, left: out + left, does });
      return a;
    };
    const band = this.wear.band[0] ?? 0, side = 0.52;
    for (const [i, holds] of (['trumpet', 'dhol', 'trumpet', 'dhol'] as const).entries()) add(band, 'walk', Math.floor(i / 2) * 1.5, i % 2 ? side : -side, 'walk', holds);
    for (let i = 0; i < 6; i++) add(this.rng.pick(this.wear.dancers), 'dance', 3.6 + Math.floor(i / 2) * 1.3, i % 2 ? side : -side, 'dance');
    for (const [back, left] of [[3, 0.9], [7, -0.75], [11, 0.9]] as const) add(this.rng.pick(this.wear.queue), 'walk', back, left, 'walk', 'lampPole');
    add(this.wear.groom[0] ?? 0, 'ride', 9.2, 0, 'ride', 'horse').up = 0.72;
    for (let i = 0; i < 4; i++) add(this.rng.pick(this.wear.dancers), 'walk', 12 + Math.floor(i / 2) * 1.2, i % 2 ? side : -side, 'walk');
    return list;
  }

  private endWedding(): void {
    this.wedding = null;
  }

  /** The party is over where there is trouble. Everyone in it runs like anybody else. */
  private scatter(x: number, z: number): void {
    const lead = this.wedding?.members[0]?.actor;
    if (!this.wedding || !lead || Math.hypot(lead.x - x, lead.z - z) > 34) return;
    for (const { actor: a } of this.wedding.members) this.board(a);
    this.endWedding();
  }

  // The parade

  private march(dt: number, { here }: Moment): void {
    const [ax, az] = PARADE.from as [number, number], [bx] = PARADE.to as [number, number], on = this.festival === 'republic';
    const edges = this.lanes.lanes.filter((l) => l.edge.data.name === 'Kartavya Path' && CITY.look).map((l) => l.edge);
    for (const e of edges) if (on) this.lanes.closed.add(e);
    else this.lanes.closed.delete(e);
    const near = on && here.x > bx - 70 && here.x < ax + 110 && Math.abs(here.z - az) < 80;
    if (!near) {
      this.parade = null;
      return;
    }
    if (!this.parade) {
      // Out along one side and back along the other, for as long as anyone is watching.
      const line: Vec3[] = [], r = PARADE.apart, put = (x: number, z: number): void => { line.push({ x, y: 0, z }); };
      put(ax, az - r);
      put(bx, az - r);
      for (let i = 1; i < 8; i++) put(bx - Math.sin((i / 8) * Math.PI) * r, az - Math.cos((i / 8) * Math.PI) * r);
      put(bx, az + r);
      put(ax, az + r);
      for (let i = 1; i <= 8; i++) put(ax + Math.sin((i / 8) * Math.PI) * r, az + Math.cos((i / 8) * Math.PI) * r);
      for (const car of this.traffic.cars) {
        const p = car.vehicle.current.position;
        if (car.state !== 'free' && !car.kept && !car.stored && p.x > bx - 4 && p.x < ax + 4 && Math.abs(p.z - az) < 5) this.traffic.takeAway(car.vehicle);
      }
      this.parade = new Column(this.regiments(), new Path(line, 0.5), PARADE.pace, true, () => 0.03);
    }
    this.parade.step(dt);
    this.noiseIn -= dt;
    if (this.noiseIn > 0) return;
    this.noiseIn = 0.63 * 4;
    const lead = this.parade.members[0]?.actor;
    if (lead) this.events.emit('place:noise', { name: 'march', x: lead.x, z: lead.z });
  }

  private regiments(): Member[] {
    const list: Member[] = [], guard = this.wear.guard[0] ?? 0;
    for (let block = 0; block < 4; block++) {
      const from = block * 46;
      for (let row = 0; row < 5; row++) for (const left of [-0.8, 0, 0.8]) {
        const a = actor(guard, 0, 0);
        a.clip = 'walk';
        a.holds = row === 0 && left === 0 ? 'flag' : 'rifle';
        list.push({ actor: a, back: from + row * 1.35, left, does: 'march' });
      }
      if (block === 3) continue;
      const float = actor(0, 0, 0);
      float.hollow = true;
      float.holds = (['float0', 'float1', 'float2'] as const)[block] ?? 'float0';
      list.push({ actor: float, back: from + 24, left: 0, does: 'roll' });
    }
    return list;
  }
}
