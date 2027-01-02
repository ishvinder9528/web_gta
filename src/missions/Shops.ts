import { TOOLS, type ToolId } from '../combat/Arsenal';
import { COATS } from '../data/wardrobe';
import { CITY } from '../data/city';
import data from '../data/shops.json';
import { AS_BUILT, type Fittings, type Vehicle } from '../vehicles/Vehicle';
import { vehicleSpec } from '../vehicles/VehicleData';
import type { Pair } from '../world/Kit';
import type { Menu, MenuItem } from './Menu';
import type { Mark, Stage } from './Stage';

export interface Shop {
  id: string;
  kind: 'garage' | 'tailor' | 'chandler' | 'house' | 'showroom';
  name: string;
  at: Pair;
  /** Houses only: what it costs, and where a vehicle can be kept. */
  price?: number;
  bay?: { at: Pair; heading: number };
}

export const SHOPS = CITY.shops as Shop[];
type Part = keyof Fittings;
const G = data.garage;
const BAY = 4.5;

/** A vehicle kept outside one of her houses. */
export interface Kept {
  model: string;
  color: string;
}

/** Everywhere money can be spent, and what it has bought so far. */
export class Shops {
  readonly coats = new Set<string>(['mustard']);
  readonly houses = new Set<string>();
  /** Level of each part, by model. She fits her own parts to whatever she drives. */
  readonly upgrades: Record<string, Partial<Record<Part, number>>> = {};
  /** What stands in the bay of each house. */
  readonly bays = new Map<string, Vehicle>();

  constructor(private readonly stage: Stage, private readonly colorOf: (v: Vehicle) => string, private readonly repaint: (v: Vehicle, color: string) => void) {
    const { events, vehicles, zoya } = stage.world, byId = (id: number): Vehicle | undefined => vehicles.find((v) => v.id === id);
    events.on('vehicle:entered', ({ id }) => {
      const v = byId(id);
      if (!v) return;
      v.fittings = this.fittingsFor(v.spec.id);
      for (const [house, kept] of this.bays) if (kept === v) this.empty(house);
    });
    events.on('vehicle:left', ({ id }) => {
      const v = byId(id);
      if (!v) return;
      v.fittings = AS_BUILT;
      this.park(v);
    });
    events.on('player:coat', ({ coat }) => this.coats.add(COATS[coat]?.id ?? 'mustard'));
    this.coats.add(COATS[zoya.coat]?.id ?? 'mustard');
  }

  fittingsFor(model: string): Fittings {
    const levels = this.upgrades[model] ?? {}, of = (id: Part): number => G.upgrades.find((u) => u.id === id)?.levels[(levels[id] ?? 0) - 1] ?? 0;
    return { engine: of('engine'), brakes: of('brakes'), tyres: of('tyres'), frame: of('frame') };
  }

  /** The one she is at. Garages are for vehicles, the rest for people. */
  get here(): Shop | null {
    const { stage } = this, { ride } = stage;
    if (ride && ride.speed > 3) return null;
    return SHOPS.find((s) => (s.kind === 'garage' ? ride?.spec.wheels != null && stage.away(...s.at) < data.driveReach : !ride && stage.away(...s.at) < data.reach)) ?? null;
  }

  prompt(s: Shop): string {
    return s.kind === 'house' && !this.houses.has(s.id) ? `Look at ${s.name}, Rs ${s.price}` : s.name;
  }

  get marks(): Mark[] {
    return SHOPS.map((s) => this.stage.mark(...s.at, s.kind === 'house' ? 'house' : 'shop', s.name, s.kind === 'garage' ? 3 : 1.4, false));
  }

  open(s: Shop): Menu | null {
    switch (s.kind) {
      case 'garage': return this.garage(s);
      case 'tailor': return this.tailor(s);
      case 'chandler': return this.chandler(s);
      case 'house': return this.house(s);
      case 'showroom': return this.showroom(s);
    }
  }

  private get cash(): number {
    return this.stage.world.zoya.cash;
  }

  /** An item that costs money, and shows the same menu again once paid. */
  private sale(label: string, price: number, what: () => void, again: () => Menu | null, note?: string): MenuItem {
    return {
      label, price, off: this.cash < price, ...(note ? { note } : {}),
      pick: () => {
        if (this.cash < price) return again();
        this.stage.world.zoya.cash -= price;
        what();
        this.stage.world.events.emit('cash:spent', { amount: price, what: label });
        return again();
      },
    };
  }

  // Garage

  private garage(s: Shop): Menu | null {
    const v = this.stage.ride, { damage } = this.stage.world, again = (): Menu | null => this.garage(s);
    if (!v) return null;
    const missing = 100 - damage.of(v).health, items: MenuItem[] = [];
    if (missing > 0.5) items.push(this.sale('Repair', Math.max(5, Math.ceil(missing * G.perPoint)), () => damage.mend(v), again, `Condition ${Math.round(100 - missing)}%`));
    else items.push({ label: 'Repair', note: 'Nothing wrong with it', off: true, pick: again });
    items.push({ label: 'Respray', note: 'The police will have to start their notes again', pick: () => this.paints(s, v) });
    items.push({ label: 'Upgrades', note: `Parts for every ${v.spec.name} you drive`, pick: () => this.parts(s, v) });
    return { title: s.name, text: `${v.spec.name}. We ask no questions, and answer none.`, items: [...items, LEAVE], back: () => null };
  }

  private paints(s: Shop, v: Vehicle): Menu {
    const again = (): Menu => this.paints(s, v), now = this.colorOf(v), { police } = this.stage.world.life;
    const items = G.colors.map(({ name, color }): MenuItem => (color === now ? { label: name, note: 'What it is now', off: true, pick: again } : this.sale(name, G.respray, () => {
      this.repaint(v, color);
      if (!police.spotted) police.heat.repainted();
    }, again)));
    return this.under(s, 'Respray', 'Dry in a minute. Wet in two.', items);
  }

  private parts(s: Shop, v: Vehicle): Menu {
    const again = (): Menu => this.parts(s, v), have = (this.upgrades[v.spec.id] ??= {});
    const items = G.upgrades.map(({ id, name, note, prices }): MenuItem => {
      const part = id as Part, level = have[part] ?? 0, price = prices[level];
      if (price === undefined) return { label: `${name} ${level}`, note: 'As good as it gets', off: true, pick: again };
      return this.sale(`${name} ${level + 1}`, price, () => {
        have[part] = level + 1;
        v.fittings = this.fittingsFor(v.spec.id);
      }, again, note);
    });
    return this.under(s, 'Upgrades', `For the ${v.spec.name}. You fit them, we hold the lamp.`, items);
  }

  private under(s: Shop, title: string, text: string, items: MenuItem[]): Menu {
    const back = (): Menu | null => this.open(s);
    return { title, text, items: [...items, { label: 'Back', pick: back }], back };
  }

  // On foot

  private wear(coat: string, again: () => Menu | null): MenuItem {
    const { zoya, events } = this.stage.world, i = COATS.findIndex((c) => c.id === coat), on = zoya.coat === i;
    return {
      label: COATS[i]?.label ?? '', note: on ? 'You are wearing it' : 'Yours', off: on,
      pick: () => {
        zoya.coat = i;
        events.emit('player:coat', { coat: i });
        return again();
      },
    };
  }

  private tailor(s: Shop): Menu {
    const again = (): Menu => this.tailor(s);
    const items = COATS.flatMap(({ id, label, price, how }): MenuItem[] => {
      if (this.coats.has(id)) return [this.wear(id, again)];
      return price === null ? [{ label, note: how, off: true, pick: again }] : [this.sale(label, price, () => {
        this.coats.add(id);
        this.wear(id, again).pick();
      }, again)];
    });
    return { title: s.name, text: 'A new coat, and nobody saw you come in.', items: [...items, LEAVE], back: () => null };
  }

  private chandler(s: Shop): Menu {
    const { arsenal } = this.stage.world.life.combat, again = (): Menu => this.chandler(s);
    const items = data.chandler.map(({ tool, rounds, price, first }): MenuItem => {
      const id = tool as ToolId, spec = TOOLS.find((t) => t.id === id), owned = arsenal.has(id), most = spec?.gun?.most ?? spec?.thrown?.most ?? 0, have = arsenal.loaded(id) + arsenal.spare(id);
      if (owned && have >= most) return { label: `${spec?.name} rounds`, note: 'You cannot carry any more', off: true, pick: again };
      if (!owned && first) return this.sale(spec?.name ?? id, first, () => arsenal.add(id, rounds), again, `With ${rounds} rounds`);
      return this.sale(`${rounds} for the ${spec?.name.toLowerCase()}`, price, () => arsenal.add(id, rounds), again, `You have ${have} of ${most}`);
    });
    return { title: s.name, text: 'Rope, lamp oil, and things for gulls. Very determined gulls.', items: [...items, LEAVE], back: () => null };
  }

  /** Something of her own to drive. It is delivered to a house of hers, so she needs one with room outside. */
  private showroom(s: Shop): Menu {
    const again = (): Menu => this.showroom(s), { life } = this.stage.world, home = SHOPS.find((h) => h.bay && this.houses.has(h.id) && !this.bays.has(h.id));
    const items = data.showroom.map(({ model, price, note }): MenuItem => {
      const { name } = vehicleSpec(model);
      if (!home?.bay) return { label: name, note: this.houses.size > 0 ? 'Every space outside your houses is taken' : 'Buy a house first. We deliver, but not to puddles', off: true, pick: again };
      const { bay } = home;
      return this.sale(name, price, () => {
        this.stage.clear(bay.at[0], bay.at[1], 2);
        const v = life.traffic.hire(model, bay.at, bay.heading);
        if (!v) {
          this.stage.pay(price, 'Refund: sold to a cousin');
          return;
        }
        this.bays.set(home.id, v);
        this.stage.news(`Delivered to ${home.name}`);
      }, again, `${note} Delivered to ${home.name}`);
    });
    return { title: s.name, text: 'One careful owner. Several careless ones before that.', items: [...items, LEAVE], back: () => null };
  }

  private house(s: Shop): Menu {
    const again = (): Menu => this.house(s), { life, sky, zoya } = this.stage.world;
    if (!this.houses.has(s.id)) {
      return {
        title: s.name, text: 'A bed, a wardrobe, and a place to keep one vehicle. The roof mostly works.',
        items: [this.sale('Buy it', s.price ?? 0, () => this.houses.add(s.id), again), LEAVE], back: () => null,
      };
    }
    const wanted = life.police.spotted;
    const rest: MenuItem = {
      label: `Sleep for ${data.rest.hours} hours`, note: wanted ? 'Not while they are watching the door' : 'Heals, saves, and lets the police lose interest', off: wanted,
      pick: () => {
        sky.pass(data.rest.hours);
        zoya.freshen();
        life.restart(this.stage.here);
        this.stage.news(`Slept until ${sky.clock}`);
        this.stage.world.events.emit('player:moved', {});
        return null;
      },
    };
    return { title: s.name, text: 'Home. It smells of rope and rain.', items: [rest, { label: 'Wardrobe', pick: () => this.wardrobe(s) }, LEAVE], back: () => null };
  }

  private wardrobe(s: Shop): Menu {
    return this.under(s, 'Wardrobe', 'Everything you own is a raincoat.', COATS.filter((c) => this.coats.has(c.id)).map((c) => this.wear(c.id, () => this.wardrobe(s))));
  }

  // The bays

  /** Left outside a house of hers, a vehicle stays there. */
  private park(v: Vehicle): void {
    const { stage } = this, { life } = stage.world, p = v.current.position;
    const house = SHOPS.find((s) => s.bay && this.houses.has(s.id) && Math.hypot(s.bay.at[0] - p.x, s.bay.at[1] - p.z) < BAY);
    if (!house || v.wrecked || !v.spec.wheels) return;
    if (stage.fleet.of(v) || life.police.units.some((u) => u.vehicle === v)) {
      stage.news('Its owner will want this one back');
      return;
    }
    this.empty(house.id);
    this.bays.set(house.id, v);
    const car = life.traffic.carOf(v);
    if (car) car.stored = true;
    stage.news(`Parked at ${house.name}`);
  }

  private empty(house: string): void {
    const v = this.bays.get(house), car = v && this.stage.world.life.traffic.carOf(v);
    if (car) car.stored = false;
    this.bays.delete(house);
  }

  /** For saving. */
  get kept(): Record<string, Kept> {
    return Object.fromEntries([...this.bays].filter(([, v]) => !v.wrecked).map(([house, v]) => [house, { model: v.spec.id, color: this.colorOf(v) }]));
  }
}

const LEAVE: MenuItem = { label: 'Leave', pick: () => null };
