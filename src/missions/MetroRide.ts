import { METRO, type Station } from '../world/town/Metro';
import type { Menu, MenuItem } from './Menu';
import { wayBetween, type Trip } from './MetroMap';
import type { Mark, Stage } from './Stage';

const REACH = 2.6;

/** Trains to everywhere. They cost a little, take a little time, and will not wait for anyone with police behind them. */
export class MetroRide {
  readonly stations: readonly Station[];

  constructor(private readonly stage: Stage) {
    this.stations = stage.world.life?.streets.stations ?? [];
  }

  get here(): Station | null {
    const { stage } = this;
    return stage.ride ? null : this.stations.find((s) => stage.away(...s.at) < REACH) ?? null;
  }

  get marks(): Mark[] {
    return this.stations.map((s) => this.stage.mark(...s.at, 'metro', `${s.name} Metro`, 1.4, false));
  }

  fare(from: Station, to: Station): number {
    return METRO.fare + Math.round((Math.hypot(from.at[0] - to.at[0], from.at[1] - to.at[1]) / 1000) * METRO.perKm);
  }

  /** How long it takes, in minutes. */
  private minutes(from: Station, to: Station): number {
    return METRO.fare + (Math.hypot(from.at[0] - to.at[0], from.at[1] - to.at[1]) / 2400) * 60;
  }

  private trip(from: Station, name: string): Trip | null {
    const to = this.stations.find((s) => s.name === name);
    return !to || to === from ? null : { fare: this.fare(from, to), minutes: Math.round(this.minutes(from, to)), legs: wayBetween(from.name, name) };
  }

  /** `busy` says that a ride would spoil the job in hand. */
  open(from: Station, busy: boolean): Menu {
    const wanted = this.stage.world.life.police.heat.tier > 0, leave: MenuItem = { label: 'Leave', pick: () => null };
    const why = wanted ? 'The guards have your picture by the scanner. It is not a bad likeness.' : busy ? 'Finish the job in hand first. The platform will still be here.' : null;
    const title = `${from.name} Metro`, board = { from: from.name, to: null, trip: (to: string) => this.trip(from, to) };
    if (why) return { title, text: why, board, items: [leave], back: () => null };
    const menu: Menu = { title, board, text: 'Mind the gap. Please do not sit on the floor.', back: () => null, items: [] };
    menu.items = [...this.choices(from, menu), leave];
    return menu;
  }

  private choices(from: Station, all: Menu): MenuItem[] {
    return this.stations.filter((s) => s !== from).map((to) => ({ label: to.name, pick: () => this.ticket(from, to, all) }));
  }

  private ticket(from: Station, to: Station, all: Menu): Menu {
    const { zoya } = this.stage.world, price = this.fare(from, to), poor = zoya.cash < price;
    return {
      title: all.title, text: poor ? 'Not enough cash for a token.' : 'Please have your token ready at the gate.', back: () => all,
      board: { from: from.name, to: to.name, trip: (name) => this.trip(from, name) },
      items: [...this.choices(from, all), { label: 'Buy token', price, off: poor, pick: () => { this.ride(from, to); return null; } }, { label: 'Back', pick: () => all }],
    };
  }

  ride(from: Station, to: Station): boolean {
    const { stage } = this, { zoya, player, physics, life, events, sky } = stage.world, price = this.fare(from, to);
    if (zoya.cash < price) return false;
    zoya.cash -= price;
    events.emit('cash:spent', { amount: price, what: 'Metro' });
    sky.forward(this.minutes(from, to) / 60);
    const at = { x: to.at[0], y: 0.2, z: to.at[1] };
    physics.focus(at.x, at.z);
    physics.step();
    player.teleport(at);
    player.heading = 0;
    life.restart(at);
    events.emit('player:moved', {});
    events.emit('place:noise', { name: 'train', x: at.x, z: at.z });
    stage.news(`${to.name}. Doors will open on the left. Or the right.`);
    return true;
  }
}
