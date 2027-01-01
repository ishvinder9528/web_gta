import { CITY } from '../data/city';
import type { Vec3 } from '../core/math';
import { CIVILIANS } from '../characters/PeopleArt';
import type { Pair } from '../world/Kit';
import type { Extra } from './Cast';
import type { Mark, Meter, Stage } from './Stage';

const F = CITY.sides.fares;
export const FARE_PLACES = F.places as { name: string; at: Pair }[];

interface Fare {
  from: Vec3;
  to: { name: string; at: Pair };
  outfit: number;
  /** Aboard, or still waiting at the side of the road. */
  aboard: boolean;
  left: number;
  allowed: number;
  pay: number;
  greeting: string;
  /** Hard knocks on the way. */
  bumps: number;
}

/** Rickshaw work: pick someone up, get them there in time, and be paid by the distance. */
export class Fares {
  onDuty = false;
  /** How many she has carried. */
  carried = 0;
  fare: Fare | null = null;
  private restIn = 0;

  constructor(private readonly stage: Stage) {
    stage.world.events.on('vehicle:impact', ({ id, force }) => {
      if (this.fare?.aboard && id === stage.ride?.id && force > 4) this.fare.bumps += force;
    });
  }

  get able(): boolean {
    const { ride } = this.stage;
    return ride?.spec.id === F.model && !ride.wrecked;
  }

  prompt(): string {
    if (!this.able) return '';
    return this.onDuty ? (this.fare?.aboard ? '' : 'Stop taking fares') : (this.stage.ride?.speed ?? 0) < 4 ? 'Take fares' : '';
  }

  toggle(): void {
    this.onDuty = !this.onDuty;
    this.fare = null;
    this.restIn = 0;
    this.stage.news(this.onDuty ? 'For hire. Someone will be waiting nearby' : 'Off duty');
  }

  stop(): void {
    this.onDuty = false;
    this.fare = null;
  }

  step(dt: number): void {
    if (!this.onDuty) return;
    if (!this.able) return this.stop();
    const { fare, stage } = this, speed = stage.ride?.speed ?? 0;
    if (!fare) {
      this.restIn -= dt;
      if (this.restIn <= 0) this.call();
      return;
    }
    fare.left -= dt;
    if (!fare.aboard) {
      if (stage.away(fare.from.x, fare.from.z) < F.stopWithin && speed < 1) {
        fare.aboard = true;
        fare.left = fare.allowed;
        stage.news(fare.greeting);
      } else if (fare.left <= 0) this.next(4);
      return;
    }
    if (fare.left <= 0) {
      stage.news(F.late);
      return this.next(3);
    }
    if (stage.away(...fare.to.at) > F.stopWithin + 1.5 || speed > 1) return;
    const tip = fare.pay * F.tip * (fare.left / fare.allowed) * (fare.bumps > F.bumpLimit ? 0 : 1), pay = Math.round(fare.pay + tip);
    this.carried++;
    stage.pay(pay, 'Fare');
    stage.news(fare.bumps > F.bumpLimit ? `Rs ${pay}. No tip for the bruises.` : `Rs ${pay}. ${stage.world.rng.pick(F.thanks)}`);
    this.next(3);
  }

  objective(): { title: string; text: string; note: string } | null {
    if (!this.onDuty) return null;
    const { fare } = this;
    return { title: 'Rickshaw fares', text: !fare ? 'Waiting for a fare' : fare.aboard ? `Take your fare to ${fare.to.name}` : 'Pull up beside your fare', note: `${this.carried} carried` };
  }

  marks(): Mark[] {
    const { fare } = this;
    if (!fare) return [];
    return [fare.aboard ? this.stage.mark(...fare.to.at, 'fare', fare.to.name, 5) : this.stage.mark(fare.from.x, fare.from.z, 'fare', 'Fare', 5)];
  }

  clock(): { name: string; left: number; share: number } | null {
    return this.fare?.aboard ? { name: 'Patience', left: this.fare.left, share: this.fare.left / this.fare.allowed } : null;
  }

  meters(): Meter[] {
    return [];
  }

  /** Whoever is waiting at the kerb. */
  get waiting(): Extra[] {
    const { fare } = this, { here } = this.stage;
    return fare && !fare.aboard ? [{ id: 'fare', ...fare.from, heading: Math.atan2(here.x - fare.from.x, here.z - fare.from.z), outfit: fare.outfit, clip: 'talk' }] : [];
  }

  private next(rest: number): void {
    this.fare = null;
    this.restIn = rest;
  }

  private call(): void {
    const { stage, stage: { here, world: { rng, life } } } = this;
    this.restIn = 1;
    const spots = life.lanes.spotsNear(here.x, here.z, F.find[1] as number).filter((s) => !s.lane.rule.narrow && Math.hypot(s.x - here.x, s.z - here.z) > (F.find[0] as number));
    const stop = spots.length > 0 ? life.pavements.nearest(...this.spot(rng.pick(spots))) : null;
    if (!stop || stop.y > 0.5) return;
    const places = FARE_PLACES.filter(({ at: [x, z] }) => { const d = Math.hypot(x - stop.x, z - stop.z); return d > (F.trip[0] as number) && d < (F.trip[1] as number); });
    if (places.length === 0) return;
    const to = rng.pick(places), far = Math.hypot(to.at[0] - stop.x, to.at[1] - stop.z), allowed = (far * 1.3) / F.speed + F.spare;
    this.fare = {
      from: { x: stop.x, y: stop.y, z: stop.z }, to, outfit: rng.int(0, CIVILIANS - 1), aboard: false, left: F.waitSeconds, allowed,
      pay: F.base + (far / 100) * F.perHundred, greeting: capital(rng.pick(F.greetings).replace('%s', to.name)), bumps: 0,
    };
    stage.news('A fare is waving at you');
  }

  private spot({ x, z }: { x: number; z: number }): Pair {
    return [x, z];
  }
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
